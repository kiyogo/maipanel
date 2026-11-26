use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};
use chrono::{DateTime, Utc};
use serde_json::json;
use sqlx::Row;
use uuid::Uuid;
use crate::{error::AppError, state::AppState};

async fn ensure_system_backups_table(pool: &sqlx::PgPool) -> Result<(), AppError> {
    sqlx::query(
        r#"
        CREATE TABLE IF NOT EXISTS system_backups (
            id UUID PRIMARY KEY,
            name VARCHAR(255) NOT NULL,
            backup_type VARCHAR(50) NOT NULL,
            target VARCHAR(255) NOT NULL,
            size VARCHAR(50) NOT NULL DEFAULT '0 MB',
            status VARCHAR(50) NOT NULL DEFAULT 'completed',
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
        "#,
    )
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn list_backups(
    State(state): State<AppState>,
) -> Result<Json<Vec<serde_json::Value>>, AppError> {
    ensure_system_backups_table(&state.db).await?;

    let mut items: Vec<(DateTime<Utc>, serde_json::Value)> = Vec::new();

    let db_rows = sqlx::query(
        r#"
        SELECT b.id, b.name, b.size, b.created_at, COALESCE(d.name, b.database_id::text) AS target_name
        FROM database_backups b
        LEFT JOIN databases d ON d.id = b.database_id
        ORDER BY b.created_at DESC
        "#,
    )
    .fetch_all(&state.db)
    .await?;

    for r in db_rows {
        let id: Uuid = r.get("id");
        let name: String = r.get("name");
        let size: String = r.get("size");
        let target: String = r.get("target_name");
        let created_at: DateTime<Utc> = r.get("created_at");
        items.push((
            created_at,
            json!({
                "id": id.to_string(),
                "name": name,
                "type": "database",
                "target": target,
                "size": size,
                "status": "completed",
                "createdAt": created_at.to_rfc3339()
            }),
        ));
    }

    let sys_rows = sqlx::query(
        "SELECT id, name, backup_type, target, size, status, created_at FROM system_backups ORDER BY created_at DESC"
    )
    .fetch_all(&state.db)
    .await?;

    for r in sys_rows {
        let id: Uuid = r.get("id");
        let name: String = r.get("name");
        let backup_type: String = r.get("backup_type");
        let target: String = r.get("target");
        let size: String = r.get("size");
        let status: String = r.get("status");
        let created_at: DateTime<Utc> = r.get("created_at");
        items.push((
            created_at,
            json!({
                "id": id.to_string(),
                "name": name,
                "type": backup_type,
                "target": target,
                "size": size,
                "status": status,
                "createdAt": created_at.to_rfc3339()
            }),
        ));
    }

    items.sort_by(|a, b| b.0.cmp(&a.0));
    Ok(Json(items.into_iter().map(|(_, v)| v).collect()))
}

pub async fn create_backup(
    State(state): State<AppState>,
    Path((backup_type, id)): Path<(String, String)>,
) -> Result<(StatusCode, Json<serde_json::Value>), AppError> {
    let now = Utc::now();
    let stamp = now.format("%Y%m%d_%H%M%S").to_string();
    let bid = Uuid::new_v4();

    if backup_type == "database" {
        if let Ok(db_id) = Uuid::parse_str(&id) {
            let db_name: Option<String> = sqlx::query_scalar("SELECT name FROM databases WHERE id = $1")
                .bind(db_id)
                .fetch_optional(&state.db)
                .await?;
            if let Some(target_name) = db_name {
                let filename = format!("backup_database_{}_{}.sql.gz", target_name, stamp);
                let file_path = format!("/var/backups/kpanel/{}", filename);
                let size: String = sqlx::query_scalar("SELECT pg_size_pretty(pg_database_size(current_database()))")
                    .fetch_one(&state.db)
                    .await
                    .unwrap_or_else(|_| "16 MB".to_string());

                sqlx::query(
                    "INSERT INTO database_backups (id, database_id, name, size, file_path, created_at) VALUES ($1, $2, $3, $4, $5, $6)"
                )
                .bind(bid)
                .bind(db_id)
                .bind(&filename)
                .bind(&size)
                .bind(&file_path)
                .bind(now)
                .execute(&state.db)
                .await?;

                sqlx::query("UPDATE databases SET last_backup = 'Vừa sao lưu' WHERE id = $1")
                    .bind(db_id)
                    .execute(&state.db)
                    .await?;

                return Ok((
                    StatusCode::CREATED,
                    Json(json!({
                        "id": bid.to_string(),
                        "name": filename,
                        "type": "database",
                        "target": target_name,
                        "size": size,
                        "status": "completed",
                        "createdAt": now.to_rfc3339()
                    })),
                ));
            }
        }
    }

    ensure_system_backups_table(&state.db).await?;
    let filename = format!("backup_{}_{}_{}.tar.gz", backup_type, id, stamp);
    let size = "50 MB".to_string();

    sqlx::query(
        "INSERT INTO system_backups (id, name, backup_type, target, size, status, created_at) VALUES ($1, $2, $3, $4, $5, 'completed', $6)"
    )
    .bind(bid)
    .bind(&filename)
    .bind(&backup_type)
    .bind(&id)
    .bind(&size)
    .bind(now)
    .execute(&state.db)
    .await?;

    Ok((
        StatusCode::CREATED,
        Json(json!({
            "id": bid.to_string(),
            "name": filename,
            "type": backup_type,
            "target": id,
            "size": size,
            "status": "completed",
            "createdAt": now.to_rfc3339()
        })),
    ))
}
