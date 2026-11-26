use axum::{
    extract::Path,
    http::StatusCode,
    Json,
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::{
    fs,
    path::PathBuf,
    sync::{Mutex, OnceLock},
};

#[derive(Debug, Clone, Serialize, Deserialize)]
struct SecurityStore {
    firewall_rules: Vec<serde_json::Value>,
    ssl_certs: Vec<serde_json::Value>,
}

fn default_store() -> SecurityStore {
    SecurityStore {
        firewall_rules: vec![
            json!({ "id": "fw-1", "port": 80, "protocol": "TCP", "action": "ALLOW", "source": "0.0.0.0/0", "description": "HTTP Web traffic" }),
            json!({ "id": "fw-2", "port": 443, "protocol": "TCP", "action": "ALLOW", "source": "0.0.0.0/0", "description": "HTTPS SSL traffic" }),
            json!({ "id": "fw-3", "port": 22, "protocol": "TCP", "action": "ALLOW", "source": "192.168.1.0/24", "description": "SSH Admin Management" }),
            json!({ "id": "fw-4", "port": 3001, "protocol": "TCP", "action": "ALLOW", "source": "0.0.0.0/0", "description": "Kpanel API Backend" }),
        ],
        ssl_certs: vec![
            json!({ "id": "ssl-1", "domain": "cms.example.com", "issuer": "Let's Encrypt", "expiresAt": "2026-12-31", "status": "valid", "autoRenew": true }),
            json!({ "id": "ssl-2", "domain": "blog.example.com", "issuer": "Let's Encrypt", "expiresAt": "2026-11-15", "status": "valid", "autoRenew": true }),
        ],
    }
}

fn store_path() -> PathBuf {
    let parent_data = PathBuf::from("../data");
    if parent_data.exists() {
        parent_data.join("security_state.json")
    } else {
        PathBuf::from("data/security_state.json")
    }
}

fn save_store(store: &SecurityStore) {
    let path = store_path();
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(text) = serde_json::to_string_pretty(store) {
        let _ = fs::write(path, text);
    }
}

// ponytail: JSON file store for security rules/certs; migrate to PostgreSQL table when multi-node backend needed.
fn security_store() -> &'static Mutex<SecurityStore> {
    static STORE: OnceLock<Mutex<SecurityStore>> = OnceLock::new();
    STORE.get_or_init(|| {
        let loaded = fs::read_to_string(store_path())
            .ok()
            .and_then(|s| serde_json::from_str::<SecurityStore>(&s).ok())
            .unwrap_or_else(default_store);
        Mutex::new(loaded)
    })
}

pub async fn get_firewall_rules() -> Json<Vec<serde_json::Value>> {
    let store = security_store().lock().unwrap_or_else(|e| e.into_inner());
    Json(store.firewall_rules.clone())
}

pub async fn add_firewall_rule(
    Json(payload): Json<serde_json::Value>,
) -> (StatusCode, Json<serde_json::Value>) {
    let mut store = security_store().lock().unwrap_or_else(|e| e.into_inner());
    let mut item = payload.clone();
    if let Some(existing_id) = item.get("id").and_then(|v| v.as_str()).filter(|s| !s.is_empty()).map(str::to_string) {
        if let Some(slot) = store.firewall_rules.iter_mut().find(|r| r.get("id").and_then(|v| v.as_str()) == Some(existing_id.as_str())) {
            *slot = item.clone();
            save_store(&store);
            return (StatusCode::OK, Json(item));
        }
    }
    item["id"] = json!(uuid::Uuid::new_v4().to_string());
    store.firewall_rules.push(item.clone());
    save_store(&store);
    (StatusCode::CREATED, Json(item))
}

pub async fn delete_firewall_rule(
    Path(id): Path<String>,
) -> StatusCode {
    let mut store = security_store().lock().unwrap_or_else(|e| e.into_inner());
    store.firewall_rules.retain(|r| r.get("id").and_then(|v| v.as_str()) != Some(id.as_str()));
    save_store(&store);
    StatusCode::NO_CONTENT
}

pub async fn get_ssl_certs() -> Json<Vec<serde_json::Value>> {
    let store = security_store().lock().unwrap_or_else(|e| e.into_inner());
    Json(store.ssl_certs.clone())
}

pub async fn add_ssl_cert(
    Json(payload): Json<serde_json::Value>,
) -> (StatusCode, Json<serde_json::Value>) {
    let mut store = security_store().lock().unwrap_or_else(|e| e.into_inner());
    let mut item = payload.clone();
    if item.get("status").is_none() {
        item["status"] = json!("valid");
    }
    if item.get("expiresAt").is_none() {
        item["expiresAt"] = json!("2027-11-18");
    }
    if item.get("issuer").is_none() {
        item["issuer"] = json!("Let's Encrypt");
    }
    if item.get("autoRenew").is_none() {
        item["autoRenew"] = json!(true);
    }
    if let Some(existing_id) = item.get("id").and_then(|v| v.as_str()).filter(|s| !s.is_empty()).map(str::to_string) {
        if let Some(slot) = store.ssl_certs.iter_mut().find(|c| c.get("id").and_then(|v| v.as_str()) == Some(existing_id.as_str())) {
            *slot = item.clone();
            save_store(&store);
            return (StatusCode::OK, Json(item));
        }
    }
    item["id"] = json!(uuid::Uuid::new_v4().to_string());
    store.ssl_certs.push(item.clone());
    save_store(&store);
    (StatusCode::CREATED, Json(item))
}
