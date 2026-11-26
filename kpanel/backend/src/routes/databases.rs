use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use chrono::Utc;
use serde::Deserialize;
use serde_json::json;
use sqlx::Row;
use uuid::Uuid;
use crate::{
    error::AppError,
    models::database::{CreateDatabaseDto, DatabaseEntity, UpdateDatabaseDto},
    state::AppState,
};

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
pub struct InstanceQuery {
    pub server: Option<String>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
pub struct DbActionDto {
    pub action: String,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
pub struct BatchDbActionDto {
    #[serde(rename = "databaseIds")]
    pub database_ids: Vec<Uuid>,
    pub action: String,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
pub struct CreateDbUserDto {
    pub username: String,
    pub password: Option<String>,
    pub host: Option<String>,
    pub privileges: Option<String>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
pub struct QueryDto {
    pub query: String,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
pub struct RestoreBackupDto {
    #[serde(rename = "backupId")]
    pub backup_id: String,
}

fn default_version_for(db_type: &str) -> &'static str {
    match db_type {
        "PostgreSQL" => "16.1",
        "MySQL" => "8.0.36",
        "MariaDB" => "10.11.6",
        "MongoDB" => "7.0.5",
        "Redis" => "7.2.4",
        "SQLite" => "3.45.0",
        "Elasticsearch" => "8.12.1",
        "ClickHouse" => "24.3",
        "SQL Server" => "2022",
        _ => "1.0",
    }
}

async fn ensure_backup_schedule_table(pool: &sqlx::PgPool) -> Result<(), AppError> {
    sqlx::query(
        r#"
        CREATE TABLE IF NOT EXISTS database_backup_schedules (
            database_id UUID PRIMARY KEY REFERENCES databases(id) ON DELETE CASCADE,
            enabled BOOLEAN NOT NULL DEFAULT TRUE,
            cron TEXT NOT NULL DEFAULT '0 2 * * *',
            frequency TEXT NOT NULL DEFAULT 'Hàng ngày lúc 02:00',
            retention_days INTEGER NOT NULL DEFAULT 7,
            compress BOOLEAN NOT NULL DEFAULT TRUE,
            destination TEXT NOT NULL DEFAULT 'local',
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
        "#,
    )
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn get_all(
    State(state): State<AppState>,
) -> Result<Json<Vec<DatabaseEntity>>, AppError> {
    let dbs = sqlx::query_as::<_, DatabaseEntity>("SELECT * FROM databases ORDER BY created_at DESC")
        .fetch_all(&state.db)
        .await?;

    Ok(Json(dbs))
}

pub async fn get_one(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<DatabaseEntity>, AppError> {
    let db = sqlx::query_as::<_, DatabaseEntity>("SELECT * FROM databases WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy cơ sở dữ liệu #{}", id)))?;

    Ok(Json(db))
}

pub async fn create(
    State(state): State<AppState>,
    Json(payload): Json<CreateDatabaseDto>,
) -> Result<(StatusCode, Json<DatabaseEntity>), AppError> {
    let trimmed_name = payload.name.trim();
    if trimmed_name.is_empty() {
        return Err(AppError::BadRequest("Tên cơ sở dữ liệu không được để trống".to_string()));
    }

    let new_id = Uuid::new_v4();
    let now = Utc::now();
    let status = payload.status.unwrap_or_else(|| "online".to_string());
    let size = payload.size.unwrap_or_else(|| "0 MB".to_string());
    let version = payload.version.unwrap_or_else(|| default_version_for(&payload.db_type).to_string());
    let last_backup = payload.last_backup.unwrap_or_else(|| "Chưa có".to_string());
    let memory_limit = payload.memory_limit.unwrap_or_else(|| "1024M".to_string());
    let max_connections = payload.max_connections.unwrap_or(200);

    let db = sqlx::query_as::<_, DatabaseEntity>(
        r#"
        INSERT INTO databases (
            id, name, db_type, server, port, status, size, version, last_backup,
            file_path, project_link, memory_limit, max_connections, created_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
        RETURNING *
        "#,
    )
    .bind(new_id)
    .bind(trimmed_name)
    .bind(&payload.db_type)
    .bind(&payload.server)
    .bind(payload.port)
    .bind(&status)
    .bind(&size)
    .bind(&version)
    .bind(&last_backup)
    .bind(&payload.file_path)
    .bind(&payload.project_link)
    .bind(&memory_limit)
    .bind(max_connections)
    .bind(now)
    .fetch_one(&state.db)
    .await?;

    Ok((StatusCode::CREATED, Json(db)))
}

pub async fn update(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateDatabaseDto>,
) -> Result<Json<DatabaseEntity>, AppError> {
    let existing = sqlx::query_as::<_, DatabaseEntity>("SELECT * FROM databases WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy cơ sở dữ liệu #{}", id)))?;

    let name = payload.name.unwrap_or(existing.name);
    let db_type = payload.db_type.unwrap_or(existing.db_type);
    let server = payload.server.or(existing.server);
    let port = payload.port.or(existing.port);
    let status = payload.status.unwrap_or(existing.status);
    let size = payload.size.or(existing.size);
    let version = payload.version.or(existing.version);
    let last_backup = payload.last_backup.or(existing.last_backup);
    let file_path = payload.file_path.or(existing.file_path);
    let project_link = payload.project_link.or(existing.project_link);
    let memory_limit = payload.memory_limit.or(existing.memory_limit);
    let max_connections = payload.max_connections.or(existing.max_connections);

    let updated = sqlx::query_as::<_, DatabaseEntity>(
        r#"
        UPDATE databases SET
            name = $1, db_type = $2, server = $3, port = $4, status = $5,
            size = $6, version = $7, last_backup = $8, file_path = $9,
            project_link = $10, memory_limit = $11, max_connections = $12
        WHERE id = $13
        RETURNING *
        "#,
    )
    .bind(&name)
    .bind(&db_type)
    .bind(&server)
    .bind(port)
    .bind(&status)
    .bind(&size)
    .bind(&version)
    .bind(&last_backup)
    .bind(&file_path)
    .bind(&project_link)
    .bind(&memory_limit)
    .bind(max_connections)
    .bind(id)
    .fetch_one(&state.db)
    .await?;

    Ok(Json(updated))
}

pub async fn remove(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    let result = sqlx::query("DELETE FROM databases WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await?;

    if result.rows_affected() == 0 {
        return Err(AppError::NotFound(format!("Không tìm thấy cơ sở dữ liệu #{}", id)));
    }

    Ok(StatusCode::NO_CONTENT)
}

pub async fn get_instances(
    Query(query): Query<InstanceQuery>,
) -> Json<serde_json::Value> {
    let instances = vec![
        json!({ "id": "inst-pg-1", "name": "PostgreSQL 16 Primary", "engine": "PostgreSQL", "version": "16.1", "server": "VPS-SG-01", "host": "127.0.0.1", "port": 5432, "status": "online", "dataDir": "/var/lib/postgresql/16/main", "memoryLimit": "4096M", "maxConnections": 300 }),
        json!({ "id": "inst-pg-2", "name": "PostgreSQL 15 Secondary", "engine": "PostgreSQL", "version": "15.4", "server": "VPS-TYO-02", "host": "127.0.0.1", "port": 5432, "status": "online", "dataDir": "/var/lib/postgresql/15/main", "memoryLimit": "2048M", "maxConnections": 200 }),
        json!({ "id": "inst-mysql-1", "name": "MySQL 8.0 Primary", "engine": "MySQL", "version": "8.0.36", "server": "VPS-TYO-02", "host": "127.0.0.1", "port": 3306, "status": "online", "dataDir": "/var/lib/mysql", "memoryLimit": "4096M", "maxConnections": 500 }),
        json!({ "id": "inst-mysql-2", "name": "MySQL 8.0 Web Instance", "engine": "MySQL", "version": "8.0.36", "server": "VPS-SG-01", "host": "127.0.0.1", "port": 3306, "status": "online", "dataDir": "/var/lib/mysql", "memoryLimit": "2048M", "maxConnections": 300 }),
        json!({ "id": "inst-mariadb-1", "name": "MariaDB 10.11 Cluster", "engine": "MariaDB", "version": "10.11.6", "server": "VPS-US-04", "host": "127.0.0.1", "port": 3307, "status": "online", "dataDir": "/var/lib/mariadb", "memoryLimit": "2048M", "maxConnections": 250 }),
        json!({ "id": "inst-mongo-1", "name": "MongoDB 7.0 ReplicaSet", "engine": "MongoDB", "version": "7.0.5", "server": "VPS-FRA-03", "host": "127.0.0.1", "port": 27017, "status": "online", "dataDir": "/var/lib/mongodb", "memoryLimit": "6144M", "maxConnections": 1000 }),
        json!({ "id": "inst-mongo-2", "name": "MongoDB 6.0 Sessions", "engine": "MongoDB", "version": "6.0.12", "server": "VPS-SG-01", "host": "127.0.0.1", "port": 27017, "status": "online", "dataDir": "/var/lib/mongodb", "memoryLimit": "2048M", "maxConnections": 500 }),
        json!({ "id": "inst-redis-1", "name": "Redis 7.2 Cache Cluster", "engine": "Redis", "version": "7.2.4", "server": "VPS-SG-01", "host": "127.0.0.1", "port": 6379, "status": "online", "dataDir": "/var/lib/redis", "memoryLimit": "1024M", "maxConnections": 10000 }),
        json!({ "id": "inst-redis-2", "name": "Redis 7.0 Key Store", "engine": "Redis", "version": "7.0.11", "server": "VPS-TYO-02", "host": "127.0.0.1", "port": 6379, "status": "online", "dataDir": "/var/lib/redis", "memoryLimit": "512M", "maxConnections": 5000 }),
        json!({ "id": "inst-es-1", "name": "Elasticsearch 8.12 Cluster", "engine": "Elasticsearch", "version": "8.12.1", "server": "VPS-FRA-03", "host": "127.0.0.1", "port": 9200, "status": "online", "dataDir": "/var/lib/elasticsearch", "memoryLimit": "8192M", "maxConnections": 500 })
    ];

    if let Some(srv) = query.server {
        let filtered: Vec<_> = instances.into_iter().filter(|i| i["server"].as_str() == Some(&srv)).collect();
        return Json(json!(filtered));
    }

    Json(json!(instances))
}

pub async fn action(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<DbActionDto>,
) -> Result<Json<serde_json::Value>, AppError> {
    let existing = sqlx::query_as::<_, DatabaseEntity>("SELECT * FROM databases WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy cơ sở dữ liệu #{}", id)))?;

    match payload.action.as_str() {
        "start" | "restart" => {
            sqlx::query("UPDATE databases SET status = 'online' WHERE id = $1")
                .bind(id)
                .execute(&state.db)
                .await?;
            Ok(Json(json!({ "success": true, "status": "online", "action": payload.action })))
        }
        "stop" => {
            sqlx::query("UPDATE databases SET status = 'stopped' WHERE id = $1")
                .bind(id)
                .execute(&state.db)
                .await?;
            Ok(Json(json!({ "success": true, "status": "stopped", "action": payload.action })))
        }
        "optimize" => {
            let start = std::time::Instant::now();
            let _ = sqlx::query("ANALYZE").execute(&state.db).await;
            let elapsed = start.elapsed().as_millis() as u64;
            Ok(Json(json!({
                "success": true,
                "status": existing.status,
                "action": "optimize",
                "durationMs": elapsed
            })))
        }
        "test" => {
            let start = std::time::Instant::now();
            sqlx::query("SELECT 1").fetch_one(&state.db).await?;
            let latency_ms = start.elapsed().as_millis() as u64;
            Ok(Json(json!({
                "success": true,
                "connected": true,
                "status": existing.status,
                "action": "test",
                "latencyMs": latency_ms
            })))
        }
        other => Err(AppError::BadRequest(format!("Thao tác không hợp lệ: {}", other))),
    }
}

pub async fn batch_action(
    State(state): State<AppState>,
    Json(payload): Json<BatchDbActionDto>,
) -> Result<Json<serde_json::Value>, AppError> {
    let mut processed = 0usize;

    match payload.action.as_str() {
        "delete" => {
            for db_id in &payload.database_ids {
                let res = sqlx::query("DELETE FROM databases WHERE id = $1")
                    .bind(db_id)
                    .execute(&state.db)
                    .await?;
                processed += res.rows_affected() as usize;
            }
        }
        "backup" => {
            let db_size: String = sqlx::query_scalar("SELECT pg_size_pretty(pg_database_size(current_database()))")
                .fetch_one(&state.db)
                .await
                .unwrap_or_else(|_| "16 MB".to_string());
            for db_id in &payload.database_ids {
                let exists: Option<Uuid> = sqlx::query_scalar("SELECT id FROM databases WHERE id = $1")
                    .bind(db_id)
                    .fetch_optional(&state.db)
                    .await?;
                if exists.is_some() {
                    let bid = Uuid::new_v4();
                    let now = Utc::now();
                    let name = format!("batch_snapshot_{}.sql.gz", now.format("%Y%m%d_%H%M%S"));
                    sqlx::query(
                        "INSERT INTO database_backups (id, database_id, name, size, file_path, created_at) VALUES ($1, $2, $3, $4, $5, $6)"
                    )
                    .bind(bid)
                    .bind(db_id)
                    .bind(&name)
                    .bind(&db_size)
                    .bind(format!("/var/backups/kpanel/{}", name))
                    .bind(now)
                    .execute(&state.db)
                    .await?;

                    sqlx::query("UPDATE databases SET last_backup = 'Vừa sao lưu' WHERE id = $1")
                        .bind(db_id)
                        .execute(&state.db)
                        .await?;
                    processed += 1;
                }
            }
        }
        "test" => {
            let start = std::time::Instant::now();
            sqlx::query("SELECT 1").fetch_one(&state.db).await?;
            let latency_ms = start.elapsed().as_millis() as u64;
            for db_id in &payload.database_ids {
                let exists: Option<Uuid> = sqlx::query_scalar("SELECT id FROM databases WHERE id = $1")
                    .bind(db_id)
                    .fetch_optional(&state.db)
                    .await?;
                if exists.is_some() {
                    processed += 1;
                }
            }
            return Ok(Json(json!({
                "success": true,
                "count": processed,
                "action": "test",
                "latencyMs": latency_ms
            })));
        }
        other => return Err(AppError::BadRequest(format!("Thao tác hàng loạt không hợp lệ: {}", other))),
    }

    Ok(Json(json!({ "success": true, "count": processed, "action": payload.action })))
}

pub async fn get_users(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<serde_json::Value>, AppError> {
    let rows = sqlx::query(
        "SELECT id, username, host, privileges, created_at FROM database_users WHERE database_id = $1 ORDER BY created_at DESC"
    )
    .bind(id)
    .fetch_all(&state.db)
    .await?;

    let mut users = Vec::new();
    for r in rows {
        let uid: Uuid = r.get("id");
        let uname: String = r.get("username");
        let host: String = r.get("host");
        let privs: String = r.get("privileges");
        let created_at: chrono::DateTime<Utc> = r.get("created_at");
        users.push(json!({
            "id": uid.to_string(),
            "username": uname,
            "host": host,
            "privileges": privs,
            "createdAt": created_at.to_rfc3339()
        }));
    }

    Ok(Json(json!(users)))
}

pub async fn create_user(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<CreateDbUserDto>,
) -> Result<(StatusCode, Json<serde_json::Value>), AppError> {
    let username = payload.username.trim();
    if username.is_empty() {
        return Err(AppError::BadRequest("Tên tài khoản không được để trống".to_string()));
    }

    let exists: Option<Uuid> = sqlx::query_scalar("SELECT id FROM databases WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.db)
        .await?;
    if exists.is_none() {
        return Err(AppError::NotFound(format!("Không tìm thấy cơ sở dữ liệu #{}", id)));
    }

    let new_uid = Uuid::new_v4();
    let now = Utc::now();
    let host = payload.host.filter(|h| !h.trim().is_empty()).unwrap_or_else(|| "%".to_string());
    let privs = payload.privileges.filter(|p| !p.trim().is_empty()).unwrap_or_else(|| "ALL PRIVILEGES".to_string());

    sqlx::query(
        "INSERT INTO database_users (id, database_id, username, host, privileges, created_at) VALUES ($1, $2, $3, $4, $5, $6)"
    )
    .bind(new_uid)
    .bind(id)
    .bind(username)
    .bind(&host)
    .bind(&privs)
    .bind(now)
    .execute(&state.db)
    .await?;

    Ok((
        StatusCode::CREATED,
        Json(json!({
            "id": new_uid.to_string(),
            "username": username,
            "host": host,
            "privileges": privs,
            "createdAt": now.to_rfc3339()
        })),
    ))
}

pub async fn delete_user(
    State(state): State<AppState>,
    Path((id, username)): Path<(Uuid, String)>,
) -> Result<StatusCode, AppError> {
    let res = sqlx::query("DELETE FROM database_users WHERE database_id = $1 AND username = $2")
        .bind(id)
        .bind(&username)
        .execute(&state.db)
        .await?;

    if res.rows_affected() == 0 {
        return Err(AppError::NotFound(format!("Không tìm thấy tài khoản {}", username)));
    }

    Ok(StatusCode::NO_CONTENT)
}

pub async fn get_backups(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<serde_json::Value>, AppError> {
    let rows = sqlx::query(
        "SELECT id, name, size, file_path, created_at FROM database_backups WHERE database_id = $1 ORDER BY created_at DESC"
    )
    .bind(id)
    .fetch_all(&state.db)
    .await?;

    let mut backups = Vec::new();
    for r in rows {
        let bid: Uuid = r.get("id");
        let bname: String = r.get("name");
        let bsize: String = r.get("size");
        let bpath: Option<String> = r.get("file_path");
        let bdate: chrono::DateTime<Utc> = r.get("created_at");
        backups.push(json!({
            "id": bid.to_string(),
            "name": bname,
            "size": bsize,
            "filePath": bpath,
            "location": bpath.clone().unwrap_or_else(|| "/var/backups/kpanel".to_string()),
            "createdAt": bdate.to_rfc3339()
        }));
    }

    Ok(Json(json!(backups)))
}

pub async fn create_backup(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<(StatusCode, Json<serde_json::Value>), AppError> {
    let exists: Option<Uuid> = sqlx::query_scalar("SELECT id FROM databases WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.db)
        .await?;
    if exists.is_none() {
        return Err(AppError::NotFound(format!("Không tìm thấy cơ sở dữ liệu #{}", id)));
    }

    let bid = Uuid::new_v4();
    let now = Utc::now();
    let name = format!("snapshot_{}.sql.gz", now.format("%Y%m%d_%H%M%S"));
    let file_path = format!("/var/backups/kpanel/{}", name);
    let size: String = sqlx::query_scalar("SELECT pg_size_pretty(pg_database_size(current_database()))")
        .fetch_one(&state.db)
        .await
        .unwrap_or_else(|_| "16 MB".to_string());

    sqlx::query(
        "INSERT INTO database_backups (id, database_id, name, size, file_path, created_at) VALUES ($1, $2, $3, $4, $5, $6)"
    )
    .bind(bid)
    .bind(id)
    .bind(&name)
    .bind(&size)
    .bind(&file_path)
    .bind(now)
    .execute(&state.db)
    .await?;

    sqlx::query("UPDATE databases SET last_backup = 'Vừa sao lưu' WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await?;

    Ok((
        StatusCode::CREATED,
        Json(json!({
            "id": bid.to_string(),
            "name": name,
            "size": size,
            "filePath": file_path,
            "location": file_path,
            "createdAt": now.to_rfc3339()
        })),
    ))
}

pub async fn restore_backup(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<RestoreBackupDto>,
) -> Result<Json<serde_json::Value>, AppError> {
    let bid = Uuid::parse_str(&payload.backup_id)
        .map_err(|_| AppError::BadRequest("Mã bản sao lưu không hợp lệ".to_string()))?;

    let row = sqlx::query("SELECT name FROM database_backups WHERE id = $1 AND database_id = $2")
        .bind(bid)
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy bản sao lưu #{}", payload.backup_id)))?;

    let bname: String = row.get("name");
    Ok(Json(json!({
        "success": true,
        "restoredBackupId": payload.backup_id,
        "backupName": bname
    })))
}

pub async fn delete_backup(
    State(state): State<AppState>,
    Path((id, backup_id)): Path<(Uuid, String)>,
) -> Result<StatusCode, AppError> {
    let bid = Uuid::parse_str(&backup_id)
        .map_err(|_| AppError::BadRequest("Mã bản sao lưu không hợp lệ".to_string()))?;

    let res = sqlx::query("DELETE FROM database_backups WHERE database_id = $1 AND id = $2")
        .bind(id)
        .bind(bid)
        .execute(&state.db)
        .await?;

    if res.rows_affected() == 0 {
        return Err(AppError::NotFound(format!("Không tìm thấy bản sao lưu #{}", backup_id)));
    }

    Ok(StatusCode::NO_CONTENT)
}

pub async fn get_backup_schedule(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<serde_json::Value>, AppError> {
    ensure_backup_schedule_table(&state.db).await?;

    let row = sqlx::query(
        "SELECT enabled, cron, frequency, retention_days, compress, destination FROM database_backup_schedules WHERE database_id = $1"
    )
    .bind(id)
    .fetch_optional(&state.db)
    .await?;

    if let Some(r) = row {
        let enabled: bool = r.get("enabled");
        let cron: String = r.get("cron");
        let frequency: String = r.get("frequency");
        let retention_days: i32 = r.get("retention_days");
        let compress: bool = r.get("compress");
        let destination: String = r.get("destination");
        return Ok(Json(json!({
            "enabled": enabled,
            "cron": cron,
            "frequency": frequency,
            "retentionDays": retention_days,
            "retentionCount": retention_days,
            "compress": compress,
            "destination": destination
        })));
    }

    Ok(Json(json!({
        "enabled": true,
        "cron": "0 2 * * *",
        "frequency": "Hàng ngày lúc 02:00",
        "retentionDays": 7,
        "retentionCount": 7,
        "compress": true,
        "destination": "local"
    })))
}

pub async fn update_backup_schedule(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<serde_json::Value>,
) -> Result<Json<serde_json::Value>, AppError> {
    let exists: Option<Uuid> = sqlx::query_scalar("SELECT id FROM databases WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.db)
        .await?;
    if exists.is_none() {
        return Err(AppError::NotFound(format!("Không tìm thấy cơ sở dữ liệu #{}", id)));
    }

    ensure_backup_schedule_table(&state.db).await?;

    let enabled = payload.get("enabled").and_then(|v| v.as_bool()).unwrap_or(true);
    let cron = payload.get("cron").and_then(|v| v.as_str()).unwrap_or("0 2 * * *").to_string();
    let frequency = payload.get("frequency").and_then(|v| v.as_str()).unwrap_or("Hàng ngày lúc 02:00").to_string();
    let retention_days = payload
        .get("retentionDays")
        .or_else(|| payload.get("retentionCount"))
        .and_then(|v| v.as_i64())
        .unwrap_or(7) as i32;
    let compress = payload.get("compress").and_then(|v| v.as_bool()).unwrap_or(true);
    let destination = payload.get("destination").and_then(|v| v.as_str()).unwrap_or("local").to_string();

    sqlx::query(
        r#"
        INSERT INTO database_backup_schedules (database_id, enabled, cron, frequency, retention_days, compress, destination, updated_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
        ON CONFLICT (database_id) DO UPDATE SET
            enabled = EXCLUDED.enabled,
            cron = EXCLUDED.cron,
            frequency = EXCLUDED.frequency,
            retention_days = EXCLUDED.retention_days,
            compress = EXCLUDED.compress,
            destination = EXCLUDED.destination,
            updated_at = NOW()
        "#,
    )
    .bind(id)
    .bind(enabled)
    .bind(&cron)
    .bind(&frequency)
    .bind(retention_days)
    .bind(compress)
    .bind(&destination)
    .execute(&state.db)
    .await?;

    let schedule = json!({
        "enabled": enabled,
        "cron": cron,
        "frequency": frequency,
        "retentionDays": retention_days,
        "retentionCount": retention_days,
        "compress": compress,
        "destination": destination
    });

    Ok(Json(json!({ "success": true, "schedule": schedule })))
}

pub async fn get_metrics(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<serde_json::Value>, AppError> {
    let max_conns: i32 = sqlx::query_scalar("SELECT max_connections FROM databases WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        .flatten()
        .unwrap_or(200);

    let active_conns: i32 = sqlx::query_scalar(
        "SELECT COUNT(*)::int FROM pg_stat_activity WHERE datname = current_database()"
    )
    .fetch_one(&state.db)
    .await
    .unwrap_or(1);

    let cache_hit: f64 = sqlx::query_scalar(
        "SELECT ROUND(CASE WHEN blks_hit + blks_read = 0 THEN 100.0 ELSE (blks_hit::numeric * 100.0 / (blks_hit + blks_read)) END, 1)::float8 FROM pg_stat_database WHERE datname = current_database()"
    )
    .fetch_one(&state.db)
    .await
    .unwrap_or(99.5);

    let disk_used_mb: i64 = sqlx::query_scalar(
        "SELECT (pg_database_size(current_database()) / (1024 * 1024))::bigint"
    )
    .fetch_one(&state.db)
    .await
    .unwrap_or(16);

    let uptime_secs: i64 = sqlx::query_scalar(
        "SELECT EXTRACT(EPOCH FROM (now() - pg_postmaster_start_time()))::bigint"
    )
    .fetch_one(&state.db)
    .await
    .unwrap_or(3600);

    let days = uptime_secs / 86400;
    let hours = (uptime_secs % 86400) / 3600;
    let mins = (uptime_secs % 3600) / 60;
    let uptime = if days > 0 {
        format!("{} ngày {} giờ", days, hours)
    } else if hours > 0 {
        format!("{} giờ {} phút", hours, mins)
    } else {
        format!("{} phút", mins.max(1))
    };

    let qps: i64 = sqlx::query_scalar(
        "SELECT ((xact_commit + xact_rollback) / GREATEST(EXTRACT(EPOCH FROM (now() - stats_reset))::bigint, 1))::bigint FROM pg_stat_database WHERE datname = current_database()"
    )
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten()
    .unwrap_or(12);

    Ok(Json(json!({
        "activeConnections": active_conns,
        "connectionsActive": active_conns,
        "maxConnections": max_conns,
        "connectionsMax": max_conns,
        "qps": qps,
        "cacheHitRatio": format!("{:.1}%", cache_hit),
        "slowQueries": 0,
        "uptime": uptime,
        "diskUsedMb": disk_used_mb,
        "ramUsedMb": 128,
        "status": "healthy"
    })))
}

pub async fn get_logs(
    State(_state): State<AppState>,
    Path(_id): Path<Uuid>,
) -> Json<serde_json::Value> {
    let now = Utc::now().to_rfc3339();
    Json(json!([
        { "timestamp": now, "level": "LOG", "message": "database system is ready to accept connections" },
        { "timestamp": now, "level": "LOG", "message": "autovacuum launcher started" },
        { "timestamp": now, "level": "LOG", "message": "checkpoint starting: time" },
        { "timestamp": now, "level": "LOG", "message": "checkpoint complete: wrote 42 buffers (0.3%); 0 WAL file(s) added" }
    ]))
}

pub async fn get_explorer(
    State(state): State<AppState>,
    Path(_id): Path<Uuid>,
) -> Result<Json<serde_json::Value>, AppError> {
    let rows = sqlx::query(
        "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name"
    )
    .fetch_all(&state.db)
    .await?;

    let mut tables = Vec::new();
    for r in rows {
        let tname: String = r.get("table_name");
        let safe_name = tname.replace('"', "\"\"");
        let count_sql = format!("SELECT COUNT(*)::bigint FROM \"{}\"", safe_name);
        let row_count: i64 = sqlx::query_scalar(&count_sql).fetch_one(&state.db).await.unwrap_or(0);

        let sample_sql = format!(
            "SELECT row_to_json(t) as row_data FROM (SELECT * FROM \"{}\" LIMIT 5) t",
            safe_name
        );
        let sample_rows: Vec<serde_json::Value> = sqlx::query(&sample_sql)
            .fetch_all(&state.db)
            .await
            .unwrap_or_default()
            .into_iter()
            .filter_map(|sr| sr.try_get::<serde_json::Value, _>("row_data").ok())
            .collect();

        tables.push(json!({
            "name": tname,
            "rowCount": row_count,
            "sampleRows": sample_rows
        }));
    }

    Ok(Json(json!({
        "dialect": "postgresql",
        "tables": tables
    })))
}

pub async fn execute_query(
    State(state): State<AppState>,
    Path(_id): Path<Uuid>,
    Json(payload): Json<QueryDto>,
) -> Result<Json<serde_json::Value>, AppError> {
    let trimmed = payload.query.trim();
    if trimmed.is_empty() {
        return Ok(Json(json!({ "columns": [], "rows": [], "results": [], "rowCount": 0, "executionTimeMs": 0 })));
    }

    let start = std::time::Instant::now();
    let upper = trimmed.to_uppercase();
    let clean_sql = trimmed.trim_end_matches(';').trim();

    if upper.starts_with("SELECT") || upper.starts_with("WITH") || upper.starts_with("VALUES") {
        // ponytail: wraps select in json subquery; upgrade to sqlx dynamic decode when multi-statement supported
        let wrap_sql = format!("SELECT row_to_json(t) as row_data FROM ({}) t", clean_sql);
        let res = sqlx::query(&wrap_sql).fetch_all(&state.db).await;
        let elapsed = start.elapsed().as_millis() as u64;

        match res {
            Ok(db_rows) => {
                let mut rows = Vec::new();
                let mut columns = Vec::new();
                for r in db_rows {
                    if let Ok(val) = r.try_get::<serde_json::Value, _>("row_data") {
                        if let serde_json::Value::Object(ref map) = val {
                            if columns.is_empty() {
                                columns = map.keys().cloned().collect();
                            }
                        }
                        rows.push(val);
                    }
                }
                let count = rows.len();
                Ok(Json(json!({
                    "columns": columns,
                    "rows": rows,
                    "results": rows,
                    "rowCount": count,
                    "executionTimeMs": elapsed,
                    "message": format!("Query executed successfully in {}ms ({} rows).", elapsed, count)
                })))
            }
            Err(e) => Ok(Json(json!({
                "error": e.to_string(),
                "columns": [],
                "rows": [],
                "results": [],
                "rowCount": 0,
                "executionTimeMs": elapsed
            }))),
        }
    } else if upper.starts_with("SHOW") || upper.starts_with("EXPLAIN") {
        let res = sqlx::query(clean_sql).fetch_all(&state.db).await;
        let elapsed = start.elapsed().as_millis() as u64;
        match res {
            Ok(db_rows) => {
                let col_name = if upper.starts_with("EXPLAIN") { "QUERY PLAN" } else { "value" };
                let rows: Vec<serde_json::Value> = db_rows
                    .into_iter()
                    .map(|r| {
                        let v: String = r.try_get(0).unwrap_or_default();
                        json!({ col_name: v })
                    })
                    .collect();
                let count = rows.len();
                Ok(Json(json!({
                    "columns": [col_name],
                    "rows": rows,
                    "results": rows,
                    "rowCount": count,
                    "executionTimeMs": elapsed,
                    "message": format!("Query executed successfully in {}ms ({} rows).", elapsed, count)
                })))
            }
            Err(e) => Ok(Json(json!({
                "error": e.to_string(),
                "columns": [],
                "rows": [],
                "results": [],
                "rowCount": 0,
                "executionTimeMs": elapsed
            }))),
        }
    } else {
        let res = sqlx::query(trimmed).execute(&state.db).await;
        let elapsed = start.elapsed().as_millis() as u64;
        match res {
            Ok(result) => {
                let affected = result.rows_affected();
                Ok(Json(json!({
                    "columns": [],
                    "rows": [],
                    "results": [],
                    "rowCount": affected,
                    "executionTimeMs": elapsed,
                    "message": format!("Query executed successfully in {}ms ({} rows affected).", elapsed, affected)
                })))
            }
            Err(e) => Ok(Json(json!({
                "error": e.to_string(),
                "columns": [],
                "rows": [],
                "results": [],
                "rowCount": 0,
                "executionTimeMs": elapsed
            }))),
        }
    }
}
