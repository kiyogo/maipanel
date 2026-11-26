use axum::{
    body::{Body, Bytes},
    extract::{Path, Query},
    http::{header, HeaderMap, Response, StatusCode},
    Json,
};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::{Path as FsPath, PathBuf},
    process::Command,
    sync::{Mutex, OnceLock},
};

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
pub struct FilesQuery {
    #[serde(alias = "parentId")]
    pub parent_id: Option<String>,
    #[serde(alias = "includeHidden")]
    pub include_hidden: Option<String>,
    pub scope: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct FileNode {
    key: String,
    id: String,
    parent_id: Option<String>,
    employee_id: Option<String>,
    name: String,
    #[serde(rename = "type")]
    node_type: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    mime: Option<String>,
    size_bytes: u64,
    owner: String,
    group: String,
    permission: String,
    modified: String,
    origin_module: String,
    is_hidden: bool,
    is_system: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ShareRecord {
    id: String,
    file_id: String,
    token: String,
    is_active: bool,
    url: String,
    created_at: String,
    updated_at: String,
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct FileStoreData {
    nodes: Vec<FileNode>,
    shares: HashMap<String, ShareRecord>,
}

struct FileStore {
    root: PathBuf,
    fs_root: PathBuf,
    index_path: PathBuf,
    data: FileStoreData,
}

static STORE: OnceLock<Mutex<FileStore>> = OnceLock::new();

fn store() -> &'static Mutex<FileStore> {
    STORE.get_or_init(|| {
        let root_str = std::env::var("KPANEL_FILES_ROOT")
            .unwrap_or_else(|_| "/tmp/kpanel_files_root".to_string());
        let root = PathBuf::from(root_str);
        let fs_root = root.join("fs");
        let index_path = root.join(".kpanel_index.json");
        let _ = fs::create_dir_all(&fs_root);

        let mut data: FileStoreData = fs::read_to_string(&index_path)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();

        if data.nodes.is_empty() {
            seed_default_files(&fs_root, &mut data);
            if let Ok(json_str) = serde_json::to_string_pretty(&data) {
                let _ = fs::write(&index_path, json_str);
            }
        }

        Mutex::new(FileStore {
            root,
            fs_root,
            index_path,
            data,
        })
    })
}

fn seed_default_files(fs_root: &FsPath, data: &mut FileStoreData) {
    let now = Utc::now().to_rfc3339();
    let _ = fs::create_dir_all(fs_root.join("www"));
    let _ = fs::create_dir_all(fs_root.join("backup"));
    let nginx_content = "server {\n    listen 80;\n    server_name localhost;\n    root /var/www;\n}\n";
    let _ = fs::write(fs_root.join("nginx.conf"), nginx_content);
    let index_html = "<!DOCTYPE html>\n<html><head><title>Kpanel</title></head><body><h1>Kpanel Ready</h1></body></html>\n";
    let _ = fs::write(fs_root.join("www").join("index.html"), index_html);

    data.nodes = vec![
        FileNode {
            key: "dir-1".into(),
            id: "dir-1".into(),
            parent_id: None,
            employee_id: None,
            name: "www".into(),
            node_type: "dir".into(),
            mime: None,
            size_bytes: 4096,
            owner: "root".into(),
            group: "root".into(),
            permission: "755".into(),
            modified: now.clone(),
            origin_module: "files".into(),
            is_hidden: false,
            is_system: true,
        },
        FileNode {
            key: "dir-2".into(),
            id: "dir-2".into(),
            parent_id: None,
            employee_id: None,
            name: "backup".into(),
            node_type: "dir".into(),
            mime: None,
            size_bytes: 4096,
            owner: "kpanel".into(),
            group: "kpanel".into(),
            permission: "755".into(),
            modified: now.clone(),
            origin_module: "files".into(),
            is_hidden: false,
            is_system: false,
        },
        FileNode {
            key: "file-1".into(),
            id: "file-1".into(),
            parent_id: None,
            employee_id: None,
            name: "nginx.conf".into(),
            node_type: "file".into(),
            mime: Some("text/plain".into()),
            size_bytes: nginx_content.len() as u64,
            owner: "root".into(),
            group: "root".into(),
            permission: "644".into(),
            modified: now.clone(),
            origin_module: "files".into(),
            is_hidden: false,
            is_system: true,
        },
        FileNode {
            key: "file-2".into(),
            id: "file-2".into(),
            parent_id: Some("dir-1".into()),
            employee_id: None,
            name: "index.html".into(),
            node_type: "file".into(),
            mime: Some("text/html".into()),
            size_bytes: index_html.len() as u64,
            owner: "www-data".into(),
            group: "www-data".into(),
            permission: "644".into(),
            modified: now,
            origin_module: "files".into(),
            is_hidden: false,
            is_system: false,
        },
    ];
}

impl FileStore {
    fn persist(&self) {
        let _ = fs::create_dir_all(&self.root);
        if let Ok(s) = serde_json::to_string_pretty(&self.data) {
            let _ = fs::write(&self.index_path, s);
        }
    }

    fn disk_path_for_parent(&self, parent_id: Option<&str>) -> Option<PathBuf> {
        let mut parts = Vec::new();
        let mut cur = parent_id.filter(|s| !s.is_empty());
        let mut seen = HashSet::new();
        while let Some(pid) = cur {
            if !seen.insert(pid.to_string()) {
                return None;
            }
            let node = self.data.nodes.iter().find(|n| n.id == pid)?;
            if node.node_type != "dir" {
                return None;
            }
            parts.push(node.name.clone());
            cur = node.parent_id.as_deref();
        }
        parts.reverse();
        let mut path = self.fs_root.clone();
        for p in parts {
            path.push(p);
        }
        Some(path)
    }

    fn disk_path_for_node(&self, id: &str) -> Option<PathBuf> {
        let node = self.data.nodes.iter().find(|n| n.id == id)?;
        let parent = self.disk_path_for_parent(node.parent_id.as_deref())?;
        Some(parent.join(&node.name))
    }

    fn unique_name(&self, parent_id: Option<&str>, desired: &str) -> String {
        let exists = |candidate: &str| {
            self.data
                .nodes
                .iter()
                .any(|n| n.parent_id.as_deref() == parent_id && n.name == candidate)
        };
        if !exists(desired) {
            return desired.to_string();
        }
        let (stem, ext) = match desired.rfind('.') {
            Some(idx) if idx > 0 => (&desired[..idx], &desired[idx..]),
            _ => (desired, ""),
        };
        for i in 1..1000 {
            let cand = format!("{}_copy{}{}", stem, i, ext);
            if !exists(&cand) {
                return cand;
            }
        }
        format!("{}_{}", desired, uuid::Uuid::new_v4())
    }

    fn collect_descendants(&self, root_id: &str) -> HashSet<String> {
        let mut ids = HashSet::new();
        let mut stack = vec![root_id.to_string()];
        while let Some(cur) = stack.pop() {
            if ids.insert(cur.clone()) {
                for n in &self.data.nodes {
                    if n.parent_id.as_deref() == Some(cur.as_str()) {
                        stack.push(n.id.clone());
                    }
                }
            }
        }
        ids
    }

    fn copy_node_recursive(&mut self, src_id: &str, target_parent_id: Option<String>) -> Option<FileNode> {
        let src = self.data.nodes.iter().find(|n| n.id == src_id)?.clone();
        let src_path = self.disk_path_for_node(src_id)?;
        let target_dir = self.disk_path_for_parent(target_parent_id.as_deref())?;
        let _ = fs::create_dir_all(&target_dir);

        let new_name = self.unique_name(target_parent_id.as_deref(), &src.name);
        let dst_path = target_dir.join(&new_name);
        let new_id = format!(
            "{}-{}",
            if src.node_type == "dir" { "dir" } else { "file" },
            uuid::Uuid::new_v4()
        );

        if src.node_type == "dir" {
            let _ = fs::create_dir_all(&dst_path);
        } else if src_path.exists() {
            let _ = fs::copy(&src_path, &dst_path);
        } else {
            let _ = fs::write(&dst_path, b"");
        }

        let new_node = FileNode {
            key: new_id.clone(),
            id: new_id.clone(),
            parent_id: target_parent_id,
            employee_id: src.employee_id,
            name: new_name,
            node_type: src.node_type.clone(),
            mime: src.mime,
            size_bytes: src.size_bytes,
            owner: src.owner,
            group: src.group,
            permission: src.permission,
            modified: Utc::now().to_rfc3339(),
            origin_module: src.origin_module,
            is_hidden: src.is_hidden,
            is_system: false,
        };
        self.data.nodes.push(new_node.clone());

        if src.node_type == "dir" {
            let child_ids: Vec<String> = self
                .data
                .nodes
                .iter()
                .filter(|n| n.parent_id.as_deref() == Some(src_id))
                .map(|n| n.id.clone())
                .collect();
            for cid in child_ids {
                self.copy_node_recursive(&cid, Some(new_id.clone()));
            }
        }

        Some(new_node)
    }

    fn register_disk_tree(&mut self, dir_path: &FsPath, parent_id: Option<String>, created: &mut Vec<FileNode>) {
        let Ok(entries) = fs::read_dir(dir_path) else {
            return;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            let Some(name) = entry.file_name().to_str().map(|s| s.to_string()) else {
                continue;
            };
            if name == ".kpanel_index.json" {
                continue;
            }
            let is_dir = path.is_dir();
            let existing = self
                .data
                .nodes
                .iter()
                .find(|n| n.parent_id == parent_id && n.name == name)
                .map(|n| n.id.clone());

            let node_id = if let Some(eid) = existing {
                eid
            } else {
                let id = format!(
                    "{}-{}",
                    if is_dir { "dir" } else { "file" },
                    uuid::Uuid::new_v4()
                );
                let size_bytes = fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
                let node = FileNode {
                    key: id.clone(),
                    id: id.clone(),
                    parent_id: parent_id.clone(),
                    employee_id: None,
                    name: name.clone(),
                    node_type: if is_dir { "dir".into() } else { "file".into() },
                    mime: if is_dir { None } else { Some(guess_mime(&name)) },
                    size_bytes: if is_dir { 4096 } else { size_bytes },
                    owner: "kpanel".into(),
                    group: "kpanel".into(),
                    permission: if is_dir { "755".into() } else { "644".into() },
                    modified: Utc::now().to_rfc3339(),
                    origin_module: "files".into(),
                    is_hidden: name.starts_with('.'),
                    is_system: false,
                };
                self.data.nodes.push(node.clone());
                created.push(node);
                id
            };

            if is_dir {
                self.register_disk_tree(&path, Some(node_id), created);
            }
        }
    }
}

fn sanitize_name(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed == "."
        || trimmed == ".."
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains('\0')
    {
        return Err("Invalid file or folder name".to_string());
    }
    Ok(trimmed.to_string())
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(val) = u8::from_str_radix(hex, 16) {
                    out.push(val);
                    i += 3;
                    continue;
                }
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

fn guess_mime(name: &str) -> String {
    let lower = name.to_lowercase();
    if lower.ends_with(".json") {
        "application/json".into()
    } else if lower.ends_with(".html") || lower.ends_with(".htm") {
        "text/html".into()
    } else if lower.ends_with(".css") {
        "text/css".into()
    } else if lower.ends_with(".js") || lower.ends_with(".mjs") {
        "application/javascript".into()
    } else if lower.ends_with(".ts") || lower.ends_with(".tsx") {
        "text/typescript".into()
    } else if lower.ends_with(".md") {
        "text/markdown".into()
    } else if lower.ends_with(".yml") || lower.ends_with(".yaml") {
        "text/yaml".into()
    } else if lower.ends_with(".gz") || lower.ends_with(".tgz") {
        "application/gzip".into()
    } else if lower.ends_with(".zip") {
        "application/zip".into()
    } else if lower.ends_with(".png") {
        "image/png".into()
    } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        "image/jpeg".into()
    } else {
        "text/plain".into()
    }
}

fn share_base_url() -> String {
    let port = std::env::var("PORT").unwrap_or_else(|_| "3008".to_string());
    format!("http://localhost:{}/api/v1/files/share", port)
}

pub async fn list_files(Query(query): Query<FilesQuery>) -> Json<serde_json::Value> {
    let parent_id = query.parent_id.filter(|s| !s.is_empty());
    let include_hidden = query
        .include_hidden
        .as_deref()
        .map(|v| v == "true" || v == "1")
        .unwrap_or(true);

    let guard = store().lock().unwrap();
    let mut items: Vec<FileNode> = guard
        .data
        .nodes
        .iter()
        .filter(|n| n.parent_id == parent_id)
        .filter(|n| include_hidden || !n.is_hidden)
        .cloned()
        .collect();

    // Sort directories first, then alphabetically
    items.sort_by(|a, b| {
        let dir_ord = (b.node_type == "dir").cmp(&(a.node_type == "dir"));
        dir_ord.then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });

    Json(json!({
        "data": items,
        "context": {
            "parentId": parent_id.unwrap_or_default(),
            "isVirtualEmployeeRoot": false,
            "rootLabel": "/var/kpanel",
            "canShowHidden": true
        }
    }))
}

pub async fn create_folder(
    Json(payload): Json<serde_json::Value>,
) -> (StatusCode, Json<serde_json::Value>) {
    let raw_name = payload
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or("New Folder");
    let name = match sanitize_name(raw_name) {
        Ok(n) => n,
        Err(msg) => return (StatusCode::BAD_REQUEST, Json(json!({ "error": msg }))),
    };
    let parent_id = payload
        .get("parentId")
        .or_else(|| payload.get("parent_id"))
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string());
    let origin_module = payload
        .get("originModule")
        .and_then(|v| v.as_str())
        .unwrap_or("files")
        .to_string();

    let mut guard = store().lock().unwrap();
    let Some(parent_path) = guard.disk_path_for_parent(parent_id.as_deref()) else {
        return (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "Parent directory not found" })),
        );
    };

    if guard
        .data
        .nodes
        .iter()
        .any(|n| n.parent_id == parent_id && n.name == name)
    {
        return (
            StatusCode::CONFLICT,
            Json(json!({ "error": format!("'{}' already exists", name) })),
        );
    }

    let dir_path = parent_path.join(&name);
    if let Err(e) = fs::create_dir_all(&dir_path) {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": format!("Failed to create folder: {}", e) })),
        );
    }

    let id = format!("dir-{}", uuid::Uuid::new_v4());
    let node = FileNode {
        key: id.clone(),
        id: id.clone(),
        parent_id,
        employee_id: None,
        name: name.clone(),
        node_type: "dir".into(),
        mime: None,
        size_bytes: 4096,
        owner: "kpanel".into(),
        group: "kpanel".into(),
        permission: "755".into(),
        modified: Utc::now().to_rfc3339(),
        origin_module,
        is_hidden: name.starts_with('.'),
        is_system: false,
    };

    guard.data.nodes.push(node.clone());
    guard.persist();

    (StatusCode::CREATED, Json(json!({ "file": node })))
}

pub async fn upload_file(
    headers: HeaderMap,
    body: Bytes,
) -> (StatusCode, Json<serde_json::Value>) {
    let raw_name = headers
        .get("x-file-name")
        .and_then(|v| v.to_str().ok())
        .map(percent_decode)
        .unwrap_or_else(|| "uploaded_file".to_string());

    let name = match sanitize_name(&raw_name) {
        Ok(n) => n,
        Err(msg) => return (StatusCode::BAD_REQUEST, Json(json!({ "error": msg }))),
    };

    let parent_id = headers
        .get("x-parent-id")
        .and_then(|v| v.to_str().ok())
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string());

    let origin_module = headers
        .get("x-origin-module")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("files")
        .to_string();

    let content_type = headers
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .filter(|s| !s.is_empty() && *s != "application/octet-stream")
        .map(|s| s.to_string())
        .unwrap_or_else(|| guess_mime(&name));

    let mut guard = store().lock().unwrap();
    let Some(parent_path) = guard.disk_path_for_parent(parent_id.as_deref()) else {
        return (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "Parent directory not found" })),
        );
    };
    let _ = fs::create_dir_all(&parent_path);

    let file_path = parent_path.join(&name);
    if let Err(e) = fs::write(&file_path, &body) {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": format!("Failed to write file: {}", e) })),
        );
    }

    // If a file with same name exists in same parent, overwrite its metadata
    if let Some(existing) = guard
        .data
        .nodes
        .iter_mut()
        .find(|n| n.parent_id == parent_id && n.name == name && n.node_type == "file")
    {
        existing.size_bytes = body.len() as u64;
        existing.mime = Some(content_type);
        existing.modified = Utc::now().to_rfc3339();
        let updated = existing.clone();
        guard.persist();
        return (StatusCode::CREATED, Json(json!({ "file": updated })));
    }

    let id = format!("file-{}", uuid::Uuid::new_v4());
    let node = FileNode {
        key: id.clone(),
        id: id.clone(),
        parent_id,
        employee_id: None,
        name: name.clone(),
        node_type: "file".into(),
        mime: Some(content_type),
        size_bytes: body.len() as u64,
        owner: "kpanel".into(),
        group: "kpanel".into(),
        permission: "644".into(),
        modified: Utc::now().to_rfc3339(),
        origin_module,
        is_hidden: name.starts_with('.'),
        is_system: false,
    };

    guard.data.nodes.push(node.clone());
    guard.persist();

    (StatusCode::CREATED, Json(json!({ "file": node })))
}

pub async fn update_file(
    Path(id): Path<String>,
    Json(payload): Json<serde_json::Value>,
) -> (StatusCode, Json<serde_json::Value>) {
    let mut guard = store().lock().unwrap();
    let action = payload.get("action").and_then(|v| v.as_str()).unwrap_or("");

    // Action: compress one or more items into a real .tar.gz archive
    if action == "compress" {
        let mut item_ids: Vec<String> = payload
            .get("itemIds")
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|x| x.as_str().map(|s| s.to_string()))
                    .collect()
            })
            .unwrap_or_default();
        if item_ids.is_empty() && id != "batch" {
            item_ids.push(id.clone());
        }
        if item_ids.is_empty() {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({ "error": "No items specified for compression" })),
            );
        }

        let first_node = match guard.data.nodes.iter().find(|n| n.id == item_ids[0]).cloned() {
            Some(n) => n,
            None => return (StatusCode::NOT_FOUND, Json(json!({ "error": "Item not found" }))),
        };
        let parent_id = payload
            .get("parentId")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string())
            .or_else(|| first_node.parent_id.clone());

        let Some(parent_path) = guard.disk_path_for_parent(parent_id.as_deref()) else {
            return (
                StatusCode::NOT_FOUND,
                Json(json!({ "error": "Parent directory not found" })),
            );
        };

        let names: Vec<String> = item_ids
            .iter()
            .filter_map(|iid| guard.data.nodes.iter().find(|n| n.id == *iid).map(|n| n.name.clone()))
            .collect();
        if names.is_empty() {
            return (StatusCode::NOT_FOUND, Json(json!({ "error": "Items not found" })));
        }

        let default_archive = if names.len() == 1 {
            format!("{}.tar.gz", names[0])
        } else {
            format!("archive_{}.tar.gz", Utc::now().format("%Y%m%d_%H%M%S"))
        };
        let raw_archive_name = payload
            .get("archiveName")
            .and_then(|v| v.as_str())
            .unwrap_or(&default_archive);
        let archive_name = match sanitize_name(raw_archive_name) {
            Ok(n) => guard.unique_name(parent_id.as_deref(), &n),
            Err(msg) => return (StatusCode::BAD_REQUEST, Json(json!({ "error": msg }))),
        };

        let archive_path = parent_path.join(&archive_name);
        let status = Command::new("tar")
            .arg("-czf")
            .arg(&archive_path)
            .arg("-C")
            .arg(&parent_path)
            .args(&names)
            .status();

        match status {
            Ok(s) if s.success() => {
                let size_bytes = fs::metadata(&archive_path).map(|m| m.len()).unwrap_or(0);
                let aid = format!("file-{}", uuid::Uuid::new_v4());
                let node = FileNode {
                    key: aid.clone(),
                    id: aid,
                    parent_id,
                    employee_id: None,
                    name: archive_name,
                    node_type: "file".into(),
                    mime: Some("application/gzip".into()),
                    size_bytes,
                    owner: "kpanel".into(),
                    group: "kpanel".into(),
                    permission: "644".into(),
                    modified: Utc::now().to_rfc3339(),
                    origin_module: "files".into(),
                    is_hidden: false,
                    is_system: false,
                };
                guard.data.nodes.push(node.clone());
                guard.persist();
                return (StatusCode::OK, Json(json!({ "file": node })));
            }
            _ => {
                return (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(json!({ "error": "Failed to create archive" })),
                );
            }
        }
    }

    // Action: extract .tar.gz / .tgz / .zip archive into current directory
    if action == "extract" {
        let Some(node) = guard.data.nodes.iter().find(|n| n.id == id).cloned() else {
            return (StatusCode::NOT_FOUND, Json(json!({ "error": "Archive not found" })));
        };
        let Some(archive_path) = guard.disk_path_for_node(&id) else {
            return (StatusCode::NOT_FOUND, Json(json!({ "error": "Archive path not found" })));
        };
        let Some(parent_path) = guard.disk_path_for_parent(node.parent_id.as_deref()) else {
            return (StatusCode::NOT_FOUND, Json(json!({ "error": "Parent directory not found" })));
        };

        // Extract into a subfolder named after the archive so existing files aren't clobbered
        let folder_base = node
            .name
            .trim_end_matches(".tar.gz")
            .trim_end_matches(".tgz")
            .trim_end_matches(".zip");
        let extract_dir_name = guard.unique_name(
            node.parent_id.as_deref(),
            if folder_base.is_empty() { "extracted" } else { folder_base },
        );
        let extract_dir = parent_path.join(&extract_dir_name);
        if let Err(e) = fs::create_dir_all(&extract_dir) {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "error": format!("Failed to prepare extract dir: {}", e) })),
            );
        }

        let ok = if node.name.ends_with(".zip") {
            Command::new("unzip")
                .arg("-o")
                .arg(&archive_path)
                .arg("-d")
                .arg(&extract_dir)
                .status()
                .map(|s| s.success())
                .unwrap_or(false)
        } else {
            Command::new("tar")
                .arg("-xzf")
                .arg(&archive_path)
                .arg("-C")
                .arg(&extract_dir)
                .status()
                .map(|s| s.success())
                .unwrap_or(false)
        };

        if !ok {
            let _ = fs::remove_dir_all(&extract_dir);
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({ "error": "Failed to extract archive" })),
            );
        }

        let dir_id = format!("dir-{}", uuid::Uuid::new_v4());
        let dir_node = FileNode {
            key: dir_id.clone(),
            id: dir_id.clone(),
            parent_id: node.parent_id.clone(),
            employee_id: None,
            name: extract_dir_name,
            node_type: "dir".into(),
            mime: None,
            size_bytes: 4096,
            owner: "kpanel".into(),
            group: "kpanel".into(),
            permission: "755".into(),
            modified: Utc::now().to_rfc3339(),
            origin_module: "files".into(),
            is_hidden: false,
            is_system: false,
        };
        guard.data.nodes.push(dir_node.clone());
        let mut created = vec![dir_node.clone()];
        guard.register_disk_tree(&extract_dir, Some(dir_id), &mut created);
        guard.persist();

        return (StatusCode::OK, Json(json!({ "file": dir_node, "files": created })));
    }

    // Action: copy node to targetParentId (defaults to same parent)
    if action == "copy" {
        let target_parent = payload
            .get("targetParentId")
            .and_then(|v| if v.is_null() { Some(None) } else { v.as_str().map(|s| if s.is_empty() { None } else { Some(s.to_string()) }) })
            .unwrap_or_else(|| {
                guard
                    .data
                    .nodes
                    .iter()
                    .find(|n| n.id == id)
                    .and_then(|n| n.parent_id.clone())
            });

        if let Some(copied) = guard.copy_node_recursive(&id, target_parent) {
            guard.persist();
            return (StatusCode::OK, Json(json!({ "file": copied })));
        }
        return (StatusCode::NOT_FOUND, Json(json!({ "error": "File not found" })));
    }

    // Standard PATCH: rename, move (parentId), chmod/chown (permission, owner, group)
    let Some(old_path) = guard.disk_path_for_node(&id) else {
        return (StatusCode::NOT_FOUND, Json(json!({ "error": "File not found" })));
    };
    let Some(existing) = guard.data.nodes.iter().find(|n| n.id == id).cloned() else {
        return (StatusCode::NOT_FOUND, Json(json!({ "error": "File not found" })));
    };

    let new_name = if let Some(raw) = payload.get("name").and_then(|v| v.as_str()) {
        match sanitize_name(raw) {
            Ok(n) => n,
            Err(msg) => return (StatusCode::BAD_REQUEST, Json(json!({ "error": msg }))),
        }
    } else {
        existing.name.clone()
    };

    let new_parent_id = if payload.get("parentId").is_some() {
        payload
            .get("parentId")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string())
    } else {
        existing.parent_id.clone()
    };

    // Prevent moving a folder into itself or one of its descendants
    if let Some(ref np) = new_parent_id {
        if guard.collect_descendants(&id).contains(np) {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({ "error": "Cannot move folder into itself" })),
            );
        }
    }

    let Some(new_parent_path) = guard.disk_path_for_parent(new_parent_id.as_deref()) else {
        return (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "Target parent directory not found" })),
        );
    };

    let new_path = new_parent_path.join(&new_name);
    if old_path != new_path {
        if guard
            .data
            .nodes
            .iter()
            .any(|n| n.id != id && n.parent_id == new_parent_id && n.name == new_name)
        {
            return (
                StatusCode::CONFLICT,
                Json(json!({ "error": format!("'{}' already exists in target folder", new_name) })),
            );
        }
        let _ = fs::create_dir_all(&new_parent_path);
        if old_path.exists() {
            if let Err(e) = fs::rename(&old_path, &new_path) {
                return (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(json!({ "error": format!("Failed to rename/move: {}", e) })),
                );
            }
        }
    }

    let node = guard.data.nodes.iter_mut().find(|n| n.id == id).unwrap();
    node.name = new_name.clone();
    node.parent_id = new_parent_id;
    node.is_hidden = new_name.starts_with('.');
    if node.node_type == "file" {
        node.mime = Some(guess_mime(&new_name));
    }
    if let Some(perm) = payload.get("permission").and_then(|v| v.as_str()) {
        if !perm.trim().is_empty() {
            node.permission = perm.trim().to_string();
        }
    }
    if let Some(owner) = payload.get("owner").and_then(|v| v.as_str()) {
        if !owner.trim().is_empty() {
            node.owner = owner.trim().to_string();
        }
    }
    if let Some(group) = payload.get("group").and_then(|v| v.as_str()) {
        if !group.trim().is_empty() {
            node.group = group.trim().to_string();
        }
    }
    node.modified = Utc::now().to_rfc3339();
    let updated = node.clone();
    guard.persist();

    (StatusCode::OK, Json(json!({ "file": updated })))
}

pub async fn update_file_content(
    Path(id): Path<String>,
    body: Bytes,
) -> (StatusCode, Json<serde_json::Value>) {
    let mut guard = store().lock().unwrap();
    let Some(file_path) = guard.disk_path_for_node(&id) else {
        return (StatusCode::NOT_FOUND, Json(json!({ "error": "File not found" })));
    };
    let is_file = guard
        .data
        .nodes
        .iter()
        .find(|n| n.id == id)
        .map(|n| n.node_type == "file")
        .unwrap_or(false);
    if !is_file {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Cannot edit content of a directory" })),
        );
    }

    if let Some(parent) = file_path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Err(e) = fs::write(&file_path, &body) {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": format!("Failed to save content: {}", e) })),
        );
    }

    let node = guard.data.nodes.iter_mut().find(|n| n.id == id).unwrap();
    node.size_bytes = body.len() as u64;
    node.modified = Utc::now().to_rfc3339();
    let updated = node.clone();
    guard.persist();

    (StatusCode::OK, Json(json!({ "file": updated })))
}

pub async fn delete_file(Path(id): Path<String>) -> StatusCode {
    let mut guard = store().lock().unwrap();
    let Some(disk_path) = guard.disk_path_for_node(&id) else {
        return StatusCode::NOT_FOUND;
    };

    if disk_path.is_dir() {
        let _ = fs::remove_dir_all(&disk_path);
    } else if disk_path.exists() {
        let _ = fs::remove_file(&disk_path);
    }

    let to_remove = guard.collect_descendants(&id);
    guard.data.nodes.retain(|n| !to_remove.contains(&n.id));
    guard.data.shares.retain(|fid, _| !to_remove.contains(fid));
    guard.persist();

    StatusCode::NO_CONTENT
}

pub async fn download_file(Path(id): Path<String>) -> Response<Body> {
    let (disk_path, node) = {
        let guard = store().lock().unwrap();
        let Some(node) = guard.data.nodes.iter().find(|n| n.id == id).cloned() else {
            return Response::builder()
                .status(StatusCode::NOT_FOUND)
                .body(Body::from("File not found"))
                .unwrap();
        };
        let Some(p) = guard.disk_path_for_node(&id) else {
            return Response::builder()
                .status(StatusCode::NOT_FOUND)
                .body(Body::from("File not found"))
                .unwrap();
        };
        (p, node)
    };

    if node.node_type == "dir" {
        return Response::builder()
            .status(StatusCode::BAD_REQUEST)
            .body(Body::from("Cannot download a directory directly"))
            .unwrap();
    }

    let bytes = fs::read(&disk_path).unwrap_or_default();
    let mime = node
        .mime
        .unwrap_or_else(|| "application/octet-stream".to_string());
    let safe_filename = node.name.replace('"', "_");

    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, mime)
        .header(
            header::CONTENT_DISPOSITION,
            format!("attachment; filename=\"{}\"", safe_filename),
        )
        .body(Body::from(bytes))
        .unwrap()
}

pub async fn get_share(Path(id): Path<String>) -> (StatusCode, Json<serde_json::Value>) {
    let guard = store().lock().unwrap();
    let Some(file) = guard.data.nodes.iter().find(|n| n.id == id).cloned() else {
        return (StatusCode::NOT_FOUND, Json(json!({ "error": "File not found" })));
    };
    let share = guard.data.shares.get(&id).cloned();
    (StatusCode::OK, Json(json!({ "share": share, "file": file })))
}

pub async fn save_share(
    Path(id): Path<String>,
    Json(payload): Json<serde_json::Value>,
) -> (StatusCode, Json<serde_json::Value>) {
    let mut guard = store().lock().unwrap();
    if !guard.data.nodes.iter().any(|n| n.id == id) {
        return (StatusCode::NOT_FOUND, Json(json!({ "error": "File not found" })));
    }

    let regenerate = payload
        .get("regenerate")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let is_active = payload
        .get("isActive")
        .and_then(|v| v.as_bool())
        .unwrap_or(true);
    let now = Utc::now().to_rfc3339();

    let share = match guard.data.shares.get(&id).cloned() {
        Some(mut existing) => {
            if regenerate {
                existing.token = uuid::Uuid::new_v4().to_string();
                existing.url = format!("{}/{}", share_base_url(), existing.token);
            }
            existing.is_active = is_active;
            existing.updated_at = now;
            existing
        }
        None => {
            let token = uuid::Uuid::new_v4().to_string();
            ShareRecord {
                id: format!("share-{}", id),
                file_id: id.clone(),
                url: format!("{}/{}", share_base_url(), token),
                token,
                is_active,
                created_at: now.clone(),
                updated_at: now,
            }
        }
    };

    guard.data.shares.insert(id, share.clone());
    guard.persist();

    (StatusCode::OK, Json(json!({ "share": share })))
}

pub async fn get_public_share(Path(token): Path<String>) -> (StatusCode, Json<serde_json::Value>) {
    let guard = store().lock().unwrap();
    let Some(share) = guard
        .data
        .shares
        .values()
        .find(|s| s.token == token && s.is_active)
        .cloned()
    else {
        return (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "Share link not found or inactive" })),
        );
    };
    let file = guard.data.nodes.iter().find(|n| n.id == share.file_id).cloned();
    (StatusCode::OK, Json(json!({ "share": share, "file": file })))
}

pub async fn download_public_share(Path(token): Path<String>) -> Response<Body> {
    let file_id = {
        let guard = store().lock().unwrap();
        guard
            .data
            .shares
            .values()
            .find(|s| s.token == token && s.is_active)
            .map(|s| s.file_id.clone())
    };
    match file_id {
        Some(fid) => download_file(Path(fid)).await,
        None => Response::builder()
            .status(StatusCode::NOT_FOUND)
            .body(Body::from("Share link not found or inactive"))
            .unwrap(),
    }
}
