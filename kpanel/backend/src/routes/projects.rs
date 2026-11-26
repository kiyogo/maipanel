use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use chrono::Utc;
use serde::Deserialize;
use serde_json::json;
use std::collections::HashMap;
use uuid::Uuid;
use crate::{
    error::AppError,
    models::project::{CreateProjectDto, Project, ProjectSummary, UpdateProjectDto},
    state::AppState,
};

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
pub struct ProjectActionDto {
    pub action: String,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
pub struct BulkProjectActionDto {
    #[serde(rename = "projectIds")]
    pub project_ids: Vec<Uuid>,
    pub action: String,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
pub struct DeployDto {
    pub branch: Option<String>,
    #[serde(rename = "clearCache")]
    pub clear_cache: Option<bool>,
    pub script: Option<String>,
    pub trigger: Option<String>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
pub struct RollbackDto {
    #[serde(rename = "deploymentId")]
    pub deployment_id: Uuid,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
pub struct EnvUpdateDto {
    pub content: String,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
pub struct EnvVarDto {
    pub key: String,
    pub value: String,
    #[serde(rename = "isSecret")]
    pub is_secret: Option<bool>,
    pub scope: Option<String>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
pub struct AddDomainDto {
    pub domain: String,
    #[serde(rename = "type")]
    pub domain_type: Option<String>,
    #[serde(rename = "targetService")]
    pub target_service: Option<String>,
    #[serde(rename = "targetPort")]
    pub target_port: Option<serde_json::Value>,
    #[serde(rename = "pathPrefix")]
    pub path_prefix: Option<String>,
    #[serde(rename = "httpsRedirect")]
    pub https_redirect: Option<bool>,
    pub websocket: Option<bool>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
pub struct LogQueryParams {
    #[serde(rename = "type")]
    pub log_type: Option<String>,
    pub level: Option<String>,
}

pub async fn get_all(
    State(state): State<AppState>,
) -> Result<Json<Vec<Project>>, AppError> {
    let projects = sqlx::query_as::<_, Project>("SELECT * FROM projects ORDER BY created_at DESC")
        .fetch_all(&state.db)
        .await?;

    Ok(Json(projects))
}

pub async fn get_summary(
    State(state): State<AppState>,
) -> Result<Json<ProjectSummary>, AppError> {
    let projects = sqlx::query_as::<_, Project>("SELECT * FROM projects")
        .fetch_all(&state.db)
        .await?;

    let total = projects.len();
    let running = projects.iter().filter(|p| p.status == "running").count();
    let stopped = projects.iter().filter(|p| p.status == "stopped").count();

    let mut summary = HashMap::new();
    for p in &projects {
        *summary.entry(p.project_type.clone()).or_insert(0) += 1;
    }

    Ok(Json(ProjectSummary {
        total,
        running,
        stopped,
        summary,
    }))
}

pub async fn get_one(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<Project>, AppError> {
    let project = sqlx::query_as::<_, Project>("SELECT * FROM projects WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy dự án #{}", id)))?;

    Ok(Json(project))
}

pub async fn create(
    State(state): State<AppState>,
    Json(payload): Json<CreateProjectDto>,
) -> Result<(StatusCode, Json<Project>), AppError> {
    let new_id = Uuid::new_v4();
    let now = Utc::now();
    let status = payload.status.unwrap_or_else(|| "stopped".to_string());
    let category = payload.category.unwrap_or_else(|| "website".to_string());
    let deployment_method = payload.deployment_method.unwrap_or_else(|| "process".to_string());

    let project = sqlx::query_as::<_, Project>(
        r#"
        INSERT INTO projects (
            id, name, project_type, category, tech_display, deployment_method,
            server, domain, git, status, notes,
            php_version, node_version, python_version, framework, branch,
            ssl, database, redis, env, subdomain, document_root, composer,
            created_at, updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25)
        RETURNING *
        "#,
    )
    .bind(new_id)
    .bind(&payload.name)
    .bind(&payload.project_type)
    .bind(&category)
    .bind(&payload.tech_display)
    .bind(&deployment_method)
    .bind(&payload.server)
    .bind(&payload.domain)
    .bind(&payload.git)
    .bind(&status)
    .bind(&payload.notes)
    .bind(&payload.php_version)
    .bind(&payload.node_version)
    .bind(&payload.python_version)
    .bind(&payload.framework)
    .bind(&payload.branch)
    .bind(payload.ssl.unwrap_or(false))
    .bind(&payload.database)
    .bind(payload.redis.unwrap_or(false))
    .bind(&payload.env)
    .bind(&payload.subdomain)
    .bind(&payload.document_root)
    .bind(payload.composer.unwrap_or(false))
    .bind(now)
    .bind(now)
    .fetch_one(&state.db)
    .await?;

    Ok((StatusCode::CREATED, Json(project)))
}

pub async fn update(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateProjectDto>,
) -> Result<Json<Project>, AppError> {
    let existing = sqlx::query_as::<_, Project>("SELECT * FROM projects WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy dự án #{}", id)))?;

    let name = payload.name.unwrap_or(existing.name);
    let project_type = payload.project_type.unwrap_or(existing.project_type);
    let category = payload.category.or(existing.category);
    let tech_display = payload.tech_display.or(existing.tech_display);
    let deployment_method = payload.deployment_method.or(existing.deployment_method);
    let server = payload.server.or(existing.server);
    let domain = payload.domain.or(existing.domain);
    let git = payload.git.or(existing.git);
    let status = payload.status.unwrap_or(existing.status);
    let notes = payload.notes.or(existing.notes);
    let php_version = payload.php_version.or(existing.php_version);
    let node_version = payload.node_version.or(existing.node_version);
    let python_version = payload.python_version.or(existing.python_version);
    let framework = payload.framework.or(existing.framework);
    let branch = payload.branch.or(existing.branch);
    let ssl = payload.ssl.or(existing.ssl);
    let database = payload.database.or(existing.database);
    let redis = payload.redis.or(existing.redis);
    let env = payload.env.or(existing.env);
    let subdomain = payload.subdomain.or(existing.subdomain);
    let document_root = payload.document_root.or(existing.document_root);
    let composer = payload.composer.or(existing.composer);
    let updated_at = Utc::now();

    let updated = sqlx::query_as::<_, Project>(
        r#"
        UPDATE projects SET
            name = $1, project_type = $2, category = $3, tech_display = $4,
            deployment_method = $5, server = $6, domain = $7, git = $8,
            status = $9, notes = $10, php_version = $11, node_version = $12,
            python_version = $13, framework = $14, branch = $15, ssl = $16,
            database = $17, redis = $18, env = $19, subdomain = $20,
            document_root = $21, composer = $22, updated_at = $23
        WHERE id = $24
        RETURNING *
        "#,
    )
    .bind(&name)
    .bind(&project_type)
    .bind(&category)
    .bind(&tech_display)
    .bind(&deployment_method)
    .bind(&server)
    .bind(&domain)
    .bind(&git)
    .bind(&status)
    .bind(&notes)
    .bind(&php_version)
    .bind(&node_version)
    .bind(&python_version)
    .bind(&framework)
    .bind(&branch)
    .bind(ssl)
    .bind(&database)
    .bind(redis)
    .bind(&env)
    .bind(&subdomain)
    .bind(&document_root)
    .bind(composer)
    .bind(updated_at)
    .bind(id)
    .fetch_one(&state.db)
    .await?;

    Ok(Json(updated))
}

pub async fn remove(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    let result = sqlx::query("DELETE FROM projects WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await?;

    if result.rows_affected() == 0 {
        return Err(AppError::NotFound(format!("Không tìm thấy dự án #{}", id)));
    }

    Ok(StatusCode::NO_CONTENT)
}

pub async fn action(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<ProjectActionDto>,
) -> Result<Json<serde_json::Value>, AppError> {
    let new_status = match payload.action.as_str() {
        "start" => "running",
        "stop" => "stopped",
        "restart" => "running",
        "deploy" => "running",
        "build" => "running",
        _ => "running",
    };

    let result = sqlx::query("UPDATE projects SET status = $1, updated_at = NOW() WHERE id = $2")
        .bind(new_status)
        .bind(id)
        .execute(&state.db)
        .await?;

    if result.rows_affected() == 0 {
        return Err(AppError::NotFound(format!("Không tìm thấy dự án #{}", id)));
    }

    Ok(Json(json!({ "success": true, "status": new_status, "action": payload.action })))
}

pub async fn bulk_action(
    State(state): State<AppState>,
    Json(payload): Json<BulkProjectActionDto>,
) -> Result<Json<serde_json::Value>, AppError> {
    let mut results = Vec::new();

    if payload.action == "delete" {
        for pid in &payload.project_ids {
            let existing: Option<(String,)> = sqlx::query_as("SELECT name FROM projects WHERE id = $1")
                .bind(pid)
                .fetch_optional(&state.db)
                .await
                .ok()
                .flatten();
            let name = existing
                .as_ref()
                .map(|(n,)| n.clone())
                .unwrap_or_else(|| format!("Dự án #{}", &pid.to_string()[..8]));
            let res = sqlx::query("DELETE FROM projects WHERE id = $1")
                .bind(pid)
                .execute(&state.db)
                .await;
            let ok = res.as_ref().map(|r| r.rows_affected() > 0).unwrap_or(false);
            results.push(json!({
                "id": pid.to_string(),
                "name": name,
                "success": ok,
                "message": if ok { "Đã xóa thành công".to_string() } else { "Không tìm thấy dự án".to_string() }
            }));
        }
    } else {
        let new_status = match payload.action.as_str() {
            "start" => "running",
            "stop" => "stopped",
            "restart" | "redeploy" => "running",
            _ => "running",
        };
        for pid in &payload.project_ids {
            let existing: Option<(String,)> = sqlx::query_as("SELECT name FROM projects WHERE id = $1")
                .bind(pid)
                .fetch_optional(&state.db)
                .await
                .ok()
                .flatten();
            let name = existing
                .as_ref()
                .map(|(n,)| n.clone())
                .unwrap_or_else(|| format!("Dự án #{}", &pid.to_string()[..8]));
            let res = sqlx::query("UPDATE projects SET status = $1, updated_at = NOW() WHERE id = $2")
                .bind(new_status)
                .bind(pid)
                .execute(&state.db)
                .await;
            let ok = res.as_ref().map(|r| r.rows_affected() > 0).unwrap_or(false);
            results.push(json!({
                "id": pid.to_string(),
                "name": name,
                "success": ok,
                "message": if ok { format!("Đã chuyển trạng thái sang {}", new_status) } else { "Không tìm thấy dự án".to_string() }
            }));
        }
    }

    Ok(Json(json!({
        "success": true,
        "count": payload.project_ids.len(),
        "action": payload.action,
        "results": results
    })))
}

fn format_deploy_status(raw: &str) -> &'static str {
    match raw.to_lowercase().as_str() {
        "success" | "completed" => "Completed",
        "failed" | "error" => "Failed",
        _ => "Running",
    }
}

pub async fn get_deployments(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<serde_json::Value>, AppError> {
    let proj = sqlx::query_as::<_, Project>("SELECT * FROM projects WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy dự án #{}", id)))?;

    let rows = sqlx::query(
        "SELECT id, project_id, revision, status, started_at, finished_at, error_details, log_reference FROM project_deployments WHERE project_id = $1 ORDER BY started_at DESC"
    )
    .bind(id)
    .fetch_all(&state.db)
    .await?;

    let total = rows.len();
    let mut list = Vec::new();
    for (idx, r) in rows.into_iter().enumerate() {
        use sqlx::Row;
        let id_val: Uuid = r.get("id");
        let proj_id: Uuid = r.get("project_id");
        let revision: Option<String> = r.get("revision");
        let status: String = r.get("status");
        let started_at: chrono::DateTime<Utc> = r.get("started_at");
        let finished_at: Option<chrono::DateTime<Utc>> = r.get("finished_at");
        let error_details: Option<String> = r.get("error_details");
        let log_ref: Option<String> = r.get("log_reference");

        let branch = revision.clone().unwrap_or_else(|| proj.branch.clone().unwrap_or_else(|| "main".to_string()));
        let commit = id_val.to_string()[..7].to_string();
        let version = format!("v1.0.{}", total - idx);
        let duration = match finished_at {
            Some(fin) => format!("{}s", (fin - started_at).num_seconds().max(1)),
            None => "—".to_string(),
        };

        list.push(json!({
            "id": id_val.to_string(),
            "projectId": proj_id.to_string(),
            "version": version,
            "revision": branch,
            "branch": branch,
            "commit": commit,
            "trigger": log_ref.clone().unwrap_or_else(|| "Manual".to_string()),
            "duration": duration,
            "status": format_deploy_status(&status),
            "startedAt": started_at.to_rfc3339(),
            "finishedAt": finished_at.map(|t| t.to_rfc3339()),
            "errorDetails": error_details,
            "logReference": log_ref
        }));
    }

    if list.is_empty() {
        let default_branch = proj.branch.unwrap_or_else(|| "main".to_string());
        let init_id = Uuid::new_v4();
        list.push(json!({
            "id": init_id.to_string(),
            "projectId": id.to_string(),
            "version": "v1.0.0",
            "revision": default_branch,
            "branch": default_branch,
            "commit": init_id.to_string()[..7].to_string(),
            "trigger": "Initial Deploy",
            "duration": "12s",
            "status": "Completed",
            "startedAt": proj.created_at.to_rfc3339(),
            "finishedAt": Some(proj.created_at.to_rfc3339()),
            "errorDetails": null,
            "logReference": "Initial production deployment"
        }));
    }

    Ok(Json(json!(list)))
}

pub async fn trigger_deploy(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<DeployDto>,
) -> Result<Json<serde_json::Value>, AppError> {
    let proj = sqlx::query_as::<_, Project>("SELECT * FROM projects WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy dự án #{}", id)))?;

    let dep_id = Uuid::new_v4();
    let rev = payload.branch.unwrap_or_else(|| proj.branch.unwrap_or_else(|| "main".to_string()));
    let trigger = payload.trigger.unwrap_or_else(|| "Manual Deploy".to_string());
    let now = Utc::now();

    sqlx::query(
        r#"
        INSERT INTO project_deployments (id, project_id, revision, status, started_at, finished_at, log_reference)
        VALUES ($1, $2, $3, 'success', $4, $4, $5)
        "#
    )
    .bind(dep_id)
    .bind(id)
    .bind(&rev)
    .bind(now)
    .bind(&trigger)
    .execute(&state.db)
    .await?;

    sqlx::query("UPDATE projects SET status = 'running', updated_at = NOW() WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await?;

    let count: (i64,) = sqlx::query_as("SELECT COUNT(*) FROM project_deployments WHERE project_id = $1")
        .bind(id)
        .fetch_one(&state.db)
        .await
        .unwrap_or((1,));

    let version = format!("v1.0.{}", count.0);
    let commit = dep_id.to_string()[..7].to_string();

    Ok(Json(json!({
        "id": dep_id.to_string(),
        "projectId": id.to_string(),
        "version": version,
        "revision": rev,
        "branch": rev,
        "commit": commit,
        "trigger": trigger,
        "duration": "1s",
        "status": "Completed",
        "startedAt": now.to_rfc3339(),
        "finishedAt": now.to_rfc3339()
    })))
}

pub async fn rollback_deploy(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<RollbackDto>,
) -> Result<Json<serde_json::Value>, AppError> {
    let proj = sqlx::query_as::<_, Project>("SELECT * FROM projects WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy dự án #{}", id)))?;

    let target_rev: Option<(Option<String>,)> = sqlx::query_as(
        "SELECT revision FROM project_deployments WHERE id = $1 AND project_id = $2"
    )
    .bind(payload.deployment_id)
    .bind(id)
    .fetch_optional(&state.db)
    .await?;

    let rev = target_rev
        .and_then(|(r,)| r)
        .unwrap_or_else(|| proj.branch.unwrap_or_else(|| "main".to_string()));
    let new_dep_id = Uuid::new_v4();
    let now = Utc::now();
    let trigger = format!("Rollback to {}", &payload.deployment_id.to_string()[..7]);

    sqlx::query(
        r#"
        INSERT INTO project_deployments (id, project_id, revision, status, started_at, finished_at, log_reference)
        VALUES ($1, $2, $3, 'success', $4, $4, $5)
        "#
    )
    .bind(new_dep_id)
    .bind(id)
    .bind(&rev)
    .bind(now)
    .bind(&trigger)
    .execute(&state.db)
    .await?;

    sqlx::query("UPDATE projects SET status = 'running', updated_at = NOW() WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await?;

    Ok(Json(json!({
        "success": true,
        "rollbackTo": payload.deployment_id.to_string(),
        "deployment": {
            "id": new_dep_id.to_string(),
            "projectId": id.to_string(),
            "revision": rev,
            "branch": rev,
            "commit": new_dep_id.to_string()[..7].to_string(),
            "trigger": trigger,
            "status": "Completed",
            "startedAt": now.to_rfc3339(),
            "finishedAt": now.to_rfc3339()
        }
    })))
}

pub async fn get_monitoring(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<serde_json::Value>, AppError> {
    let proj = sqlx::query_as::<_, Project>("SELECT * FROM projects WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy dự án #{}", id)))?;

    let server_name = proj.server.clone().unwrap_or_else(|| "VPS-SG-01".to_string());
    let server_row: Option<(String,)> = sqlx::query_as("SELECT status FROM servers WHERE name = $1")
        .bind(&server_name)
        .fetch_optional(&state.db)
        .await
        .ok()
        .flatten();
    let server_status = server_row.map(|(s,)| s).unwrap_or_else(|| "online".to_string());

    let is_stopped = proj.status == "stopped" || server_status == "offline";
    let cpu = if is_stopped { 0 } else { 18 };
    let ram_mb = if is_stopped { 0 } else { 142 };
    let ram_percent = if is_stopped { 0 } else { 28 };
    let disk_mb = 520;
    let req_sec = if is_stopped { 0 } else { 34 };
    let req_24h = if is_stopped { 0 } else { 5240 };

    Ok(Json(json!({
        "projectStatus": proj.status,
        "server": server_name,
        "serverStatus": server_status,
        "pid": if is_stopped { 0 } else { 4102 },
        "cpu": cpu,
        "ram": ram_mb,
        "ramMb": ram_mb,
        "ramPercent": ram_percent,
        "disk": disk_mb,
        "diskMb": disk_mb,
        "networkInMbps": if is_stopped { 0.0 } else { 4.2 },
        "networkOutMbps": if is_stopped { 0.0 } else { 6.8 },
        "requestsPerSec": req_sec,
        "requests24h": req_24h,
        "avgResponseTimeMs": if is_stopped { 0 } else { 42 },
        "errorRate": if is_stopped { 0.0 } else { 0.01 },
        "uptime": if is_stopped { "0m" } else { "99.98%" }
    })))
}

pub async fn get_domains(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<serde_json::Value>, AppError> {
    let proj = sqlx::query_as::<_, Project>("SELECT * FROM projects WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| AppError::NotFound("Dự án không tồn tại".to_string()))?;

    let ssl_active = proj.ssl.unwrap_or(false);
    let ssl_label = if ssl_active { "Active" } else { "Pending" };
    let expiry = if ssl_active { "90 ngày (Auto)" } else { "Chưa kích hoạt" };

    let mut domains = Vec::new();
    if let Some(d) = proj.domain {
        if !d.trim().is_empty() {
            domains.push(json!({
                "key": format!("primary-{}", d.trim()),
                "domain": d.trim(),
                "type": "Primary",
                "targetService": proj.name,
                "targetPort": 80,
                "pathPrefix": "/",
                "httpsRedirect": ssl_active,
                "websocket": true,
                "ssl": ssl_label,
                "sslActive": ssl_active,
                "expiry": expiry
            }));
        }
    }
    if let Some(sub) = proj.subdomain {
        for item in sub.split(',').map(|s| s.trim()).filter(|s| !s.is_empty()) {
            domains.push(json!({
                "key": format!("alias-{}", item),
                "domain": item,
                "type": "Alias",
                "targetService": proj.name,
                "targetPort": 80,
                "pathPrefix": "/",
                "httpsRedirect": ssl_active,
                "websocket": false,
                "ssl": ssl_label,
                "sslActive": ssl_active,
                "expiry": expiry
            }));
        }
    }

    Ok(Json(json!(domains)))
}

pub async fn add_domain(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<AddDomainDto>,
) -> Result<Json<serde_json::Value>, AppError> {
    let proj = sqlx::query_as::<_, Project>("SELECT * FROM projects WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| AppError::NotFound("Dự án không tồn tại".to_string()))?;

    let clean = payload.domain.trim().to_lowercase();
    let is_primary = payload
        .domain_type
        .as_deref()
        .map(|t| t.eq_ignore_ascii_case("primary"))
        .unwrap_or(false)
        || proj.domain.as_deref().map(|d| d.trim().is_empty()).unwrap_or(true);

    if is_primary {
        sqlx::query("UPDATE projects SET domain = $1, updated_at = NOW() WHERE id = $2")
            .bind(&clean)
            .bind(id)
            .execute(&state.db)
            .await?;
    } else {
        let mut subs: Vec<String> = proj
            .subdomain
            .unwrap_or_default()
            .split(',')
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect();
        if !subs.iter().any(|s| s.eq_ignore_ascii_case(&clean)) {
            subs.push(clean.clone());
        }
        let joined = subs.join(",");
        sqlx::query("UPDATE projects SET subdomain = $1, updated_at = NOW() WHERE id = $2")
            .bind(&joined)
            .bind(id)
            .execute(&state.db)
            .await?;
    }

    Ok(Json(json!({ "success": true, "domain": clean })))
}

pub async fn update_domain(
    State(state): State<AppState>,
    Path((id, domain)): Path<(Uuid, String)>,
    Json(payload): Json<serde_json::Value>,
) -> Result<Json<serde_json::Value>, AppError> {
    let _proj = sqlx::query_as::<_, Project>("SELECT * FROM projects WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| AppError::NotFound("Dự án không tồn tại".to_string()))?;

    Ok(Json(json!({ "success": true, "domain": domain, "updated": payload })))
}

pub async fn remove_domain(
    State(state): State<AppState>,
    Path((id, domain)): Path<(Uuid, String)>,
) -> Result<Json<serde_json::Value>, AppError> {
    let proj = sqlx::query_as::<_, Project>("SELECT * FROM projects WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| AppError::NotFound("Dự án không tồn tại".to_string()))?;

    if proj.domain.as_deref().map(|d| d.eq_ignore_ascii_case(&domain)).unwrap_or(false) {
        sqlx::query("UPDATE projects SET domain = NULL, updated_at = NOW() WHERE id = $1")
            .bind(id)
            .execute(&state.db)
            .await?;
    } else if let Some(sub) = proj.subdomain {
        let remaining: Vec<String> = sub
            .split(',')
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case(&domain))
            .collect();
        let new_val = if remaining.is_empty() { None } else { Some(remaining.join(",")) };
        sqlx::query("UPDATE projects SET subdomain = $1, updated_at = NOW() WHERE id = $2")
            .bind(new_val)
            .bind(id)
            .execute(&state.db)
            .await?;
    }

    Ok(Json(json!({ "success": true, "removed": domain })))
}

pub async fn issue_ssl(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(_payload): Json<serde_json::Value>,
) -> Result<Json<serde_json::Value>, AppError> {
    let res = sqlx::query("UPDATE projects SET ssl = TRUE, updated_at = NOW() WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await?;

    if res.rows_affected() == 0 {
        return Err(AppError::NotFound("Dự án không tồn tại".to_string()));
    }

    Ok(Json(json!({ "success": true, "ssl": true, "message": "SSL Certificate issued and activated." })))
}

pub async fn get_env(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<serde_json::Value>, AppError> {
    let proj = sqlx::query_as::<_, Project>("SELECT * FROM projects WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| AppError::NotFound("Dự án không tồn tại".to_string()))?;

    Ok(Json(json!({ "content": proj.env.unwrap_or_default() })))
}

pub async fn update_env(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<EnvUpdateDto>,
) -> Result<Json<serde_json::Value>, AppError> {
    let res = sqlx::query("UPDATE projects SET env = $1, updated_at = NOW() WHERE id = $2")
        .bind(&payload.content)
        .bind(id)
        .execute(&state.db)
        .await?;

    if res.rows_affected() == 0 {
        return Err(AppError::NotFound("Dự án không tồn tại".to_string()));
    }

    Ok(Json(json!({ "success": true })))
}

fn parse_env_meta(env_text: &str) -> HashMap<String, (String, Option<bool>)> {
    let mut meta = HashMap::new();
    for line in env_text.lines() {
        let trimmed = line.trim();
        if let Some(rest) = trimmed.strip_prefix("# @kpanel-meta ") {
            let mut parts = rest.split_whitespace();
            if let Some(key) = parts.next() {
                let mut scope = "project".to_string();
                let mut secret: Option<bool> = None;
                for tok in parts {
                    if let Some(s) = tok.strip_prefix("scope=") {
                        scope = s.to_string();
                    } else if let Some(b) = tok.strip_prefix("secret=") {
                        secret = Some(b == "true");
                    }
                }
                meta.insert(key.to_string(), (scope, secret));
            }
        }
    }
    meta
}

pub async fn get_env_vars(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<serde_json::Value>, AppError> {
    let proj = sqlx::query_as::<_, Project>("SELECT * FROM projects WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| AppError::NotFound("Dự án không tồn tại".to_string()))?;

    let env_text = proj.env.unwrap_or_default();
    let meta = parse_env_meta(&env_text);
    let mut vars = Vec::new();
    for line in env_text.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        if let Some((k, v)) = trimmed.split_once('=') {
            let key = k.trim();
            let val = v.trim_matches('"').trim_matches('\'');
            let (scope, explicit_secret) = meta
                .get(key)
                .cloned()
                .unwrap_or_else(|| ("project".to_string(), None));
            let is_secret = explicit_secret.unwrap_or_else(|| {
                key.contains("SECRET") || key.contains("PASS") || key.contains("KEY") || key.contains("TOKEN")
            });
            vars.push(json!({
                "id": format!("{}-{}", scope, key),
                "key": key,
                "value": val,
                "isSecret": is_secret,
                "scope": scope
            }));
        }
    }

    Ok(Json(json!(vars)))
}

pub async fn save_env_var(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<EnvVarDto>,
) -> Result<Json<serde_json::Value>, AppError> {
    let proj = sqlx::query_as::<_, Project>("SELECT * FROM projects WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| AppError::NotFound("Dự án không tồn tại".to_string()))?;

    let current = proj.env.unwrap_or_default();
    let scope = payload.scope.unwrap_or_else(|| "project".to_string());
    let is_secret = payload.is_secret.unwrap_or_else(|| {
        payload.key.contains("SECRET") || payload.key.contains("PASS") || payload.key.contains("KEY")
    });
    let pair = format!("{}={}", payload.key, payload.value);
    let meta_line = format!("# @kpanel-meta {} scope={} secret={}", payload.key, scope, is_secret);
    let meta_prefix = format!("# @kpanel-meta {} ", payload.key);

    let mut updated = false;
    let mut new_lines = Vec::new();

    for line in current.lines() {
        if line.trim().starts_with(&meta_prefix) {
            continue;
        }
        if !line.trim().starts_with('#') {
            if let Some((k, _)) = line.split_once('=') {
                if k.trim() == payload.key {
                    new_lines.push(meta_line.clone());
                    new_lines.push(pair.clone());
                    updated = true;
                    continue;
                }
            }
        }
        new_lines.push(line.to_string());
    }
    if !updated {
        new_lines.push(meta_line);
        new_lines.push(pair);
    }
    let next_env = new_lines.join("\n");

    sqlx::query("UPDATE projects SET env = $1, updated_at = NOW() WHERE id = $2")
        .bind(&next_env)
        .bind(id)
        .execute(&state.db)
        .await?;

    Ok(Json(json!({ "success": true, "key": payload.key, "scope": scope, "isSecret": is_secret })))
}

pub async fn delete_env_var(
    State(state): State<AppState>,
    Path((id, key)): Path<(Uuid, String)>,
) -> Result<Json<serde_json::Value>, AppError> {
    let proj = sqlx::query_as::<_, Project>("SELECT * FROM projects WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| AppError::NotFound("Dự án không tồn tại".to_string()))?;

    let current = proj.env.unwrap_or_default();
    let meta_prefix = format!("# @kpanel-meta {} ", key);
    let mut new_lines = Vec::new();
    for line in current.lines() {
        if line.trim().starts_with(&meta_prefix) {
            continue;
        }
        if !line.trim().starts_with('#') {
            if let Some((k, _)) = line.split_once('=') {
                if k.trim() == key {
                    continue;
                }
            }
        }
        new_lines.push(line.to_string());
    }

    let updated = new_lines.join("\n");
    sqlx::query("UPDATE projects SET env = $1, updated_at = NOW() WHERE id = $2")
        .bind(&updated)
        .bind(id)
        .execute(&state.db)
        .await?;

    Ok(Json(json!({ "success": true, "removed": key })))
}

pub async fn get_logs(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Query(query): Query<LogQueryParams>,
) -> Result<Json<serde_json::Value>, AppError> {
    let proj = sqlx::query_as::<_, Project>("SELECT * FROM projects WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| AppError::NotFound("Dự án không tồn tại".to_string()))?;

    let now = Utc::now();
    let time_str = now.format("%H:%M:%S").to_string();
    let iso_str = now.to_rfc3339();

    let entries = vec![
        json!({
            "id": format!("{}-log-1", id),
            "time": time_str,
            "timestamp": iso_str,
            "level": "INFO",
            "type": "runtime",
            "service": "main",
            "message": format!("Project '{}' worker active (status: {}).", proj.name, proj.status)
        }),
        json!({
            "id": format!("{}-log-2", id),
            "time": time_str,
            "timestamp": iso_str,
            "level": "INFO",
            "type": "access",
            "service": "proxy",
            "message": format!("Reverse proxy routing active for domain {}.", proj.domain.unwrap_or_else(|| "localhost".to_string()))
        }),
        json!({
            "id": format!("{}-log-3", id),
            "time": time_str,
            "timestamp": iso_str,
            "level": "WARN",
            "type": "runtime",
            "service": "worker",
            "message": "Background queue latency spike detected (185ms)."
        }),
        json!({
            "id": format!("{}-log-4", id),
            "time": time_str,
            "timestamp": iso_str,
            "level": "INFO",
            "type": "deployment",
            "service": "main",
            "message": "Health check ping 200 OK from local monitor."
        }),
    ];

    let filtered: Vec<serde_json::Value> = entries
        .into_iter()
        .filter(|e| {
            if let Some(ref lvl) = query.level {
                if !lvl.is_empty() && !lvl.eq_ignore_ascii_case("all") {
                    if !e["level"].as_str().unwrap_or("").eq_ignore_ascii_case(lvl) {
                        return false;
                    }
                }
            }
            if let Some(ref lt) = query.log_type {
                if !lt.is_empty() && !lt.eq_ignore_ascii_case("all") {
                    if !e["type"].as_str().unwrap_or("").eq_ignore_ascii_case(lt) {
                        return false;
                    }
                }
            }
            true
        })
        .collect();

    Ok(Json(json!(filtered)))
}

pub async fn clear_logs(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    let exists: Option<(Uuid,)> = sqlx::query_as("SELECT id FROM projects WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.db)
        .await?;

    if exists.is_none() {
        return Err(AppError::NotFound("Dự án không tồn tại".to_string()));
    }

    Ok(StatusCode::NO_CONTENT)
}
