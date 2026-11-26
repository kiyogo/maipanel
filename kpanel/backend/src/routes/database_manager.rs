use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use chrono::Utc;
use serde::Deserialize;
use serde_json::json;
use sqlx::{PgPool, Row};
use std::collections::{HashMap, HashSet};
use uuid::Uuid;
use crate::{error::AppError, state::AppState};

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
pub struct BrowseParams {
    pub page: Option<u64>,
    #[serde(rename = "pageSize")]
    pub page_size: Option<u64>,
    pub search: Option<String>,
    #[serde(rename = "sortField")]
    pub sort_field: Option<String>,
    #[serde(rename = "sortOrder")]
    pub sort_order: Option<String>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
pub struct ExecQueryDto {
    #[serde(rename = "connectionId")]
    pub connection_id: Option<String>,
    pub query: String,
    pub dialect: Option<String>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
pub struct SavedQueryDto {
    #[serde(rename = "connectionId")]
    pub connection_id: Option<String>,
    pub name: String,
    #[serde(alias = "queryText")]
    pub query: String,
    #[serde(alias = "engine")]
    pub dialect: Option<String>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
pub struct HistoryQueryParam {
    #[serde(rename = "connectionId")]
    pub connection_id: Option<String>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
pub struct BulkDeleteDto {
    pub ids: Vec<serde_json::Value>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
pub struct AlterTableDto {
    pub action: String,
    #[serde(rename = "newName")]
    pub new_name: Option<String>,
}

#[derive(Debug, Clone)]
struct ColMeta {
    name: String,
    data_type: String,
    udt_name: String,
    nullable: bool,
    is_primary: bool,
    default_val: Option<String>,
    comment: Option<String>,
}

fn extract_table_name(key: &str) -> &str {
    if let Some(rest) = key.strip_prefix("table:") {
        if let Some((_, tname)) = rest.split_once(':') {
            return tname;
        }
    }
    key
}

fn validate_ident(name: &str) -> Result<String, AppError> {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed.len() > 63 {
        return Err(AppError::BadRequest(format!("Tên định danh không hợp lệ: '{}'", name)));
    }
    let mut chars = trimmed.chars();
    let first = chars.next().unwrap();
    if !(first.is_ascii_alphabetic() || first == '_') {
        return Err(AppError::BadRequest(format!("Tên định danh phải bắt đầu bằng chữ cái hoặc '_': '{}'", name)));
    }
    if !chars.all(|c| c.is_ascii_alphanumeric() || c == '_') {
        return Err(AppError::BadRequest(format!("Tên định danh chỉ cho phép [a-zA-Z0-9_]: '{}'", name)));
    }
    Ok(trimmed.to_string())
}

fn normalize_pg_type(raw: &str, auto_increment: bool) -> Result<String, AppError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(AppError::BadRequest("Kiểu dữ liệu không được để trống".to_string()));
    }
    if trimmed.contains(';') || trimmed.contains("--") || trimmed.contains("/*") || trimmed.contains('\'') || trimmed.contains('"') {
        return Err(AppError::BadRequest(format!("Kiểu dữ liệu không hợp lệ: '{}'", raw)));
    }
    let upper = trimmed.to_uppercase();
    if auto_increment {
        if upper.starts_with("BIGINT") || upper == "INT8" {
            return Ok("BIGSERIAL".to_string());
        }
        if upper.starts_with("INT") || upper == "INT4" {
            return Ok("SERIAL".to_string());
        }
    }
    let mapped = match upper.as_str() {
        "DATETIME" => "TIMESTAMP".to_string(),
        "BLOB" => "BYTEA".to_string(),
        _ => trimmed.to_string(),
    };
    Ok(mapped)
}

fn pg_cast_for_udt(udt_name: &str, data_type: &str) -> &'static str {
    match udt_name {
        "uuid" => "uuid",
        "int2" => "int2",
        "int4" => "int4",
        "int8" => "int8",
        "float4" => "float4",
        "float8" => "float8",
        "numeric" => "numeric",
        "bool" => "bool",
        "json" => "json",
        "jsonb" => "jsonb",
        "timestamptz" => "timestamptz",
        "timestamp" => "timestamp",
        "date" => "date",
        "time" => "time",
        "bytea" => "bytea",
        _ => {
            if data_type.contains("timestamp with time zone") {
                "timestamptz"
            } else if data_type.contains("timestamp") {
                "timestamp"
            } else {
                "text"
            }
        }
    }
}

fn json_val_to_opt_string(v: &serde_json::Value) -> Option<String> {
    match v {
        serde_json::Value::Null => None,
        serde_json::Value::String(s) => Some(s.clone()),
        serde_json::Value::Bool(b) => Some(b.to_string()),
        serde_json::Value::Number(n) => Some(n.to_string()),
        other => Some(other.to_string()),
    }
}

fn format_default_expr(raw: &str, pg_type: &str) -> Result<String, AppError> {
    let trimmed = raw.trim();
    if trimmed.contains(';') || trimmed.contains("--") || trimmed.contains("/*") {
        return Err(AppError::BadRequest("Giá trị mặc định không hợp lệ".to_string()));
    }
    let upper = trimmed.to_uppercase();
    if upper == "CURRENT_TIMESTAMP"
        || upper == "NOW()"
        || upper == "TRUE"
        || upper == "FALSE"
        || upper == "NULL"
        || upper == "GEN_RANDOM_UUID()"
        || (trimmed.starts_with('\'') && trimmed.ends_with('\''))
        || trimmed.parse::<f64>().is_ok()
    {
        return Ok(trimmed.to_string());
    }
    let upper_t = pg_type.to_uppercase();
    if upper_t.contains("CHAR") || upper_t.contains("TEXT") || upper_t.contains("UUID") || upper_t.contains("DATE") || upper_t.contains("TIME") {
        Ok(format!("'{}'", trimmed.replace('\'', "''")))
    } else {
        Ok(trimmed.to_string())
    }
}

async fn ensure_table_exists(pool: &PgPool, table: &str) -> Result<(), AppError> {
    let exists: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = $1)"
    )
    .bind(table)
    .fetch_one(pool)
    .await?;

    if !exists {
        return Err(AppError::NotFound(format!("Không tìm thấy bảng '{}'", table)));
    }
    Ok(())
}

async fn fetch_table_columns(pool: &PgPool, table: &str) -> Result<Vec<ColMeta>, AppError> {
    let pk_rows = sqlx::query(
        r#"
        SELECT kcu.column_name
        FROM information_schema.table_constraints tc
        JOIN information_schema.key_column_usage kcu
          ON tc.constraint_name = kcu.constraint_name
         AND tc.table_schema = kcu.table_schema
        WHERE tc.constraint_type = 'PRIMARY KEY'
          AND tc.table_schema = 'public'
          AND tc.table_name = $1
        "#,
    )
    .bind(table)
    .fetch_all(pool)
    .await?;

    let pk_set: HashSet<String> = pk_rows
        .into_iter()
        .map(|r| r.get::<String, _>("column_name"))
        .collect();

    let rows = sqlx::query(
        r#"
        SELECT
            c.column_name,
            c.data_type,
            c.udt_name,
            c.is_nullable,
            c.column_default,
            c.character_maximum_length,
            pg_catalog.col_description(format('public.%I', c.table_name)::regclass::oid, c.ordinal_position) AS col_comment
        FROM information_schema.columns c
        WHERE c.table_schema = 'public' AND c.table_name = $1
        ORDER BY c.ordinal_position
        "#,
    )
    .bind(table)
    .fetch_all(pool)
    .await?;

    let mut cols = Vec::new();
    for r in rows {
        let name: String = r.get("column_name");
        let raw_type: String = r.get("data_type");
        let udt_name: String = r.get("udt_name");
        let max_len: Option<i32> = r.get("character_maximum_length");
        let display_type = if raw_type == "character varying" {
            if let Some(len) = max_len {
                format!("VARCHAR({})", len)
            } else {
                "VARCHAR".to_string()
            }
        } else {
            raw_type
        };
        let is_nullable: String = r.get("is_nullable");
        let default_val: Option<String> = r.get("column_default");
        let comment: Option<String> = r.try_get("col_comment").ok().flatten();
        let is_primary = pk_set.contains(&name);

        cols.push(ColMeta {
            name,
            data_type: display_type,
            udt_name,
            nullable: is_nullable == "YES",
            is_primary,
            default_val,
            comment,
        });
    }

    Ok(cols)
}

async fn fetch_table_indexes(pool: &PgPool, table: &str) -> Result<Vec<serde_json::Value>, AppError> {
    let rows = sqlx::query(
        r#"
        SELECT
            i.relname AS index_name,
            ix.indisunique AS is_unique,
            am.amname AS index_type,
            ARRAY_AGG(a.attname ORDER BY array_position(ix.indkey::int[], a.attnum::int)) AS col_names
        FROM pg_class t
        JOIN pg_namespace n ON n.oid = t.relnamespace
        JOIN pg_index ix ON t.oid = ix.indrelid
        JOIN pg_class i ON i.oid = ix.indexrelid
        JOIN pg_am am ON i.relam = am.oid
        JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = ANY(ix.indkey)
        WHERE n.nspname = 'public'
          AND t.relname = $1
        GROUP BY i.relname, ix.indisunique, am.amname
        ORDER BY i.relname
        "#,
    )
    .bind(table)
    .fetch_all(pool)
    .await
    .unwrap_or_default();

    let mut indexes = Vec::new();
    for r in rows {
        let name: String = r.get("index_name");
        let unique: bool = r.get("is_unique");
        let idx_type: String = r.get("index_type");
        let cols: Vec<String> = r.try_get("col_names").unwrap_or_default();
        indexes.push(json!({
            "name": name,
            "columns": cols,
            "unique": unique,
            "type": idx_type.to_uppercase()
        }));
    }
    Ok(indexes)
}

fn col_meta_to_json(c: &ColMeta) -> serde_json::Value {
    json!({
        "name": c.name,
        "type": c.data_type,
        "isPrimary": c.is_primary,
        "primaryKey": c.is_primary,
        "nullable": c.nullable,
        "default": c.default_val,
        "defaultValue": c.default_val,
        "comment": c.comment
    })
}

pub async fn get_connection(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Json<serde_json::Value> {
    let mut name = "Kpanel Database".to_string();
    let mut db_type = "PostgreSQL".to_string();
    let mut port = 5432;
    let mut server = "localhost".to_string();
    let mut version = "PostgreSQL 16".to_string();
    let mut file_path: Option<String> = None;

    if let Ok(uid) = Uuid::parse_str(&id) {
        if let Ok(Some(row)) = sqlx::query(
            "SELECT name, db_type, port, server, version, file_path FROM databases WHERE id = $1"
        )
        .bind(uid)
        .fetch_optional(&state.db)
        .await
        {
            name = row.get("name");
            db_type = row.get("db_type");
            port = row.get::<Option<i32>, _>("port").unwrap_or(5432);
            server = row.get::<Option<String>, _>("server").unwrap_or_else(|| "localhost".to_string());
            version = row.get::<Option<String>, _>("version").unwrap_or_else(|| "16.1".to_string());
            file_path = row.get("file_path");
        }
    }

    Json(json!({
        "connection": {
            "id": id,
            "name": name,
            "type": db_type,
            "server": server,
            "host": "localhost",
            "port": port,
            "filePath": file_path,
            "user": "kpanel",
            "database": "kpanel",
            "status": "connected",
            "driver": "sqlx-postgres",
            "version": version,
            "charset": "UTF-8",
            "collation": "en_US.UTF-8"
        },
        "capabilities": {
            "canManageUsers": true,
            "canQuery": true,
            "canManageSchema": true,
            "canBackup": true,
            "canExport": true,
            "canImport": true
        }
    }))
}

pub async fn get_resources(
    State(state): State<AppState>,
    Path(_id): Path<String>,
) -> Result<Json<serde_json::Value>, AppError> {
    let rows = sqlx::query(
        r#"
        SELECT
            t.table_name,
            pg_size_pretty(pg_total_relation_size(format('public.%I', t.table_name)::regclass)) AS table_size,
            COALESCE(c.reltuples::bigint, 0) AS est_rows,
            pg_catalog.obj_description(format('public.%I', t.table_name)::regclass::oid, 'pg_class') AS tbl_comment
        FROM information_schema.tables t
        LEFT JOIN pg_class c ON c.relname = t.table_name
        LEFT JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
        WHERE t.table_schema = 'public' AND t.table_type = 'BASE TABLE'
        ORDER BY t.table_name
        "#,
    )
    .fetch_all(&state.db)
    .await?;

    let mut resources = Vec::new();
    for r in rows {
        let tname: String = r.get("table_name");
        let size: String = r.try_get("table_size").unwrap_or_else(|_| "0 bytes".to_string());
        let count: i64 = r.try_get("est_rows").unwrap_or(0).max(0);
        let comment: Option<String> = r.try_get("tbl_comment").ok().flatten();
        let cols = fetch_table_columns(&state.db, &tname).await.unwrap_or_default();
        let idxs = fetch_table_indexes(&state.db, &tname).await.unwrap_or_default();

        resources.push(json!({
            "key": tname,
            "name": tname,
            "title": tname,
            "type": "table",
            "resourceType": "table",
            "count": count,
            "size": size,
            "comment": comment,
            "columns": cols.iter().map(col_meta_to_json).collect::<Vec<_>>(),
            "indexes": idxs
        }));
    }

    Ok(Json(json!({ "resources": resources })))
}

pub async fn browse_data(
    State(state): State<AppState>,
    Path(resource_key): Path<String>,
    Json(params): Json<BrowseParams>,
) -> Result<Json<serde_json::Value>, AppError> {
    let start = std::time::Instant::now();
    let table = validate_ident(extract_table_name(&resource_key))?;
    ensure_table_exists(&state.db, &table).await?;

    let page = params.page.unwrap_or(1).max(1);
    let page_size = params.page_size.unwrap_or(25).clamp(1, 500);
    let offset = (page - 1) * page_size;

    let col_metas = fetch_table_columns(&state.db, &table).await?;
    let columns: Vec<serde_json::Value> = col_metas.iter().map(col_meta_to_json).collect();
    let valid_cols: HashSet<&str> = col_metas.iter().map(|c| c.name.as_str()).collect();

    let search_pattern = params
        .search
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| format!("%{}%", s));

    let where_clause = if search_pattern.is_some() {
        format!(" WHERE CAST(base_tbl AS TEXT) ILIKE $1")
    } else {
        String::new()
    };

    let order_clause = if let Some(ref sf) = params.sort_field {
        if valid_cols.contains(sf.as_str()) {
            let dir = match params.sort_order.as_deref() {
                Some("descend") | Some("desc") | Some("DESC") => "DESC",
                _ => "ASC",
            };
            format!(" ORDER BY \"{}\" {}", sf, dir)
        } else {
            String::new()
        }
    } else {
        String::new()
    };

    let count_sql = format!(
        "SELECT COUNT(*)::bigint FROM \"{}\" AS base_tbl{}",
        table, where_clause
    );
    let count: i64 = if let Some(ref pat) = search_pattern {
        sqlx::query_scalar(&count_sql).bind(pat).fetch_one(&state.db).await?
    } else {
        sqlx::query_scalar(&count_sql).fetch_one(&state.db).await?
    };

    let data_sql = format!(
        "SELECT row_to_json(t) AS row_data FROM (SELECT * FROM \"{}\" AS base_tbl{}{} LIMIT {} OFFSET {}) t",
        table, where_clause, order_clause, page_size, offset
    );
    let db_rows = if let Some(ref pat) = search_pattern {
        sqlx::query(&data_sql).bind(pat).fetch_all(&state.db).await?
    } else {
        sqlx::query(&data_sql).fetch_all(&state.db).await?
    };

    let rows: Vec<serde_json::Value> = db_rows
        .into_iter()
        .filter_map(|r| r.try_get::<serde_json::Value, _>("row_data").ok())
        .collect();

    let elapsed = start.elapsed().as_millis() as u64;

    Ok(Json(json!({
        "resourceType": "table",
        "rows": rows,
        "totalCount": count,
        "total": count,
        "page": page,
        "pageSize": page_size,
        "columns": columns,
        "executionTimeMs": elapsed
    })))
}

pub async fn get_structure(
    State(state): State<AppState>,
    Path(resource_key): Path<String>,
) -> Result<Json<serde_json::Value>, AppError> {
    let table = validate_ident(extract_table_name(&resource_key))?;
    ensure_table_exists(&state.db, &table).await?;

    let col_metas = fetch_table_columns(&state.db, &table).await?;
    let columns: Vec<serde_json::Value> = col_metas.iter().map(col_meta_to_json).collect();
    let indexes = fetch_table_indexes(&state.db, &table).await?;

    let fk_rows = sqlx::query(
        r#"
        SELECT
            tc.constraint_name,
            kcu.column_name,
            ccu.table_name AS foreign_table_name,
            ccu.column_name AS foreign_column_name
        FROM information_schema.table_constraints AS tc
        JOIN information_schema.key_column_usage AS kcu
          ON tc.constraint_name = kcu.constraint_name
         AND tc.table_schema = kcu.table_schema
        JOIN information_schema.constraint_column_usage AS ccu
          ON ccu.constraint_name = tc.constraint_name
         AND ccu.table_schema = tc.table_schema
        WHERE tc.constraint_type = 'FOREIGN KEY'
          AND tc.table_schema = 'public'
          AND tc.table_name = $1
        "#,
    )
    .bind(&table)
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    let foreign_keys: Vec<serde_json::Value> = fk_rows
        .into_iter()
        .map(|r| {
            json!({
                "name": r.get::<String, _>("constraint_name"),
                "column": r.get::<String, _>("column_name"),
                "referencedTable": r.get::<String, _>("foreign_table_name"),
                "referencedColumn": r.get::<String, _>("foreign_column_name")
            })
        })
        .collect();

    Ok(Json(json!({
        "columns": columns,
        "indexes": indexes,
        "foreignKeys": foreign_keys
    })))
}

pub async fn execute_query(
    State(state): State<AppState>,
    Json(payload): Json<ExecQueryDto>,
) -> Json<serde_json::Value> {
    let start = std::time::Instant::now();
    let trimmed = payload.query.trim();
    if trimmed.is_empty() {
        return Json(json!({
            "columns": [],
            "rows": [],
            "results": [],
            "rowCount": 0,
            "executionTimeMs": 0
        }));
    }

    let upper = trimmed.to_uppercase();
    let clean_sql = trimmed.trim_end_matches(';').trim();

    let (response_json, ok_status, elapsed) = if upper.starts_with("SELECT") || upper.starts_with("WITH") || upper.starts_with("VALUES") {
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
                (
                    json!({
                        "columns": columns,
                        "rows": rows,
                        "results": rows,
                        "rowCount": count,
                        "executionTimeMs": elapsed,
                        "message": format!("Query thành công trong {}ms ({} kết quả).", elapsed, count)
                    }),
                    "success",
                    elapsed,
                )
            }
            Err(e) => (
                json!({
                    "error": e.to_string(),
                    "columns": [],
                    "rows": [],
                    "results": [],
                    "rowCount": 0,
                    "executionTimeMs": elapsed
                }),
                "error",
                elapsed,
            ),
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
                (
                    json!({
                        "columns": [col_name],
                        "rows": rows,
                        "results": rows,
                        "rowCount": count,
                        "executionTimeMs": elapsed,
                        "message": format!("Query thành công trong {}ms ({} kết quả).", elapsed, count)
                    }),
                    "success",
                    elapsed,
                )
            }
            Err(e) => (
                json!({
                    "error": e.to_string(),
                    "columns": [],
                    "rows": [],
                    "results": [],
                    "rowCount": 0,
                    "executionTimeMs": elapsed
                }),
                "error",
                elapsed,
            ),
        }
    } else {
        let res = sqlx::query(trimmed).execute(&state.db).await;
        let elapsed = start.elapsed().as_millis() as u64;
        match res {
            Ok(result) => {
                let affected = result.rows_affected();
                (
                    json!({
                        "columns": [],
                        "rows": [],
                        "results": [],
                        "rowCount": affected,
                        "executionTimeMs": elapsed,
                        "message": format!("Thực thi thành công trong {}ms ({} dòng bị ảnh hưởng).", elapsed, affected)
                    }),
                    "success",
                    elapsed,
                )
            }
            Err(e) => (
                json!({
                    "error": e.to_string(),
                    "columns": [],
                    "rows": [],
                    "results": [],
                    "rowCount": 0,
                    "executionTimeMs": elapsed
                }),
                "error",
                elapsed,
            ),
        }
    };

    if let Some(conn_id) = &payload.connection_id {
        let _ = sqlx::query(
            "INSERT INTO query_history (connection_id, query, execution_time_ms, status) VALUES ($1, $2, $3, $4)"
        )
        .bind(conn_id)
        .bind(trimmed)
        .bind(elapsed as i32)
        .bind(ok_status)
        .execute(&state.db)
        .await;
    }

    Json(response_json)
}

pub async fn explain_query(
    State(state): State<AppState>,
    Json(payload): Json<ExecQueryDto>,
) -> Json<serde_json::Value> {
    let clean = payload.query.trim().trim_end_matches(';').trim();
    if clean.is_empty() {
        return Json(json!({ "error": "Truy vấn không được để trống" }));
    }
    let explain_sql = format!("EXPLAIN {}", clean);
    let rows = sqlx::query(&explain_sql).fetch_all(&state.db).await;

    match rows {
        Ok(r) => {
            let lines: Vec<String> = r.into_iter().map(|row| row.get::<String, _>(0)).collect();
            Json(json!({ "plan": lines.join("\n") }))
        }
        Err(e) => Json(json!({ "error": e.to_string() })),
    }
}

pub async fn get_saved_queries(
    State(state): State<AppState>,
    Query(query): Query<HistoryQueryParam>,
) -> Result<Json<serde_json::Value>, AppError> {
    let rows = if let Some(conn_id) = query.connection_id.filter(|s| !s.is_empty()) {
        sqlx::query(
            "SELECT id, connection_id, name, query, dialect, created_at FROM saved_queries WHERE connection_id = $1 ORDER BY created_at DESC"
        )
        .bind(conn_id)
        .fetch_all(&state.db)
        .await?
    } else {
        sqlx::query(
            "SELECT id, connection_id, name, query, dialect, created_at FROM saved_queries ORDER BY created_at DESC"
        )
        .fetch_all(&state.db)
        .await?
    };

    let mut list = Vec::new();
    for r in rows {
        let qid: Uuid = r.get("id");
        let conn_id: Option<String> = r.get("connection_id");
        let name: String = r.get("name");
        let qtext: String = r.get("query");
        let dialect: String = r.get::<Option<String>, _>("dialect").unwrap_or_else(|| "PostgreSQL".to_string());
        let created: chrono::DateTime<Utc> = r.get("created_at");
        list.push(json!({
            "id": qid.to_string(),
            "connectionId": conn_id,
            "name": name,
            "query": qtext,
            "queryText": qtext,
            "dialect": dialect,
            "engine": dialect,
            "createdAt": created.to_rfc3339()
        }));
    }

    Ok(Json(json!({ "queries": list })))
}

pub async fn save_query(
    State(state): State<AppState>,
    Json(payload): Json<SavedQueryDto>,
) -> Result<(StatusCode, Json<serde_json::Value>), AppError> {
    let name = payload.name.trim();
    if name.is_empty() || payload.query.trim().is_empty() {
        return Err(AppError::BadRequest("Tên và nội dung truy vấn không được để trống".to_string()));
    }

    let qid = Uuid::new_v4();
    let now = Utc::now();
    let dialect = payload.dialect.unwrap_or_else(|| "PostgreSQL".to_string());

    sqlx::query(
        "INSERT INTO saved_queries (id, connection_id, name, query, dialect, created_at) VALUES ($1, $2, $3, $4, $5, $6)"
    )
    .bind(qid)
    .bind(&payload.connection_id)
    .bind(name)
    .bind(&payload.query)
    .bind(&dialect)
    .bind(now)
    .execute(&state.db)
    .await?;

    Ok((
        StatusCode::CREATED,
        Json(json!({
            "id": qid.to_string(),
            "connectionId": payload.connection_id,
            "name": name,
            "query": payload.query,
            "queryText": payload.query,
            "dialect": dialect,
            "engine": dialect,
            "createdAt": now.to_rfc3339()
        })),
    ))
}

pub async fn delete_saved_query(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    let res = sqlx::query("DELETE FROM saved_queries WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await?;

    if res.rows_affected() == 0 {
        return Err(AppError::NotFound(format!("Không tìm thấy truy vấn #{}", id)));
    }

    Ok(StatusCode::NO_CONTENT)
}

pub async fn get_query_history(
    State(state): State<AppState>,
    Query(query): Query<HistoryQueryParam>,
) -> Result<Json<serde_json::Value>, AppError> {
    let rows = if let Some(conn_id) = query.connection_id.filter(|s| !s.is_empty()) {
        sqlx::query(
            "SELECT id, connection_id, query, execution_time_ms, status, executed_at FROM query_history WHERE connection_id = $1 ORDER BY executed_at DESC LIMIT 50"
        )
        .bind(conn_id)
        .fetch_all(&state.db)
        .await?
    } else {
        sqlx::query(
            "SELECT id, connection_id, query, execution_time_ms, status, executed_at FROM query_history ORDER BY executed_at DESC LIMIT 50"
        )
        .fetch_all(&state.db)
        .await?
    };

    let mut list = Vec::new();
    for r in rows {
        let hid: Uuid = r.get("id");
        let conn_id: Option<String> = r.get("connection_id");
        let qtext: String = r.get("query");
        let time_ms: i32 = r.get::<Option<i32>, _>("execution_time_ms").unwrap_or(0);
        let status: String = r.get::<Option<String>, _>("status").unwrap_or_else(|| "success".to_string());
        let date: chrono::DateTime<Utc> = r.get("executed_at");
        list.push(json!({
            "id": hid.to_string(),
            "connectionId": conn_id,
            "query": qtext,
            "queryText": qtext,
            "engine": "PostgreSQL",
            "executionTimeMs": time_ms,
            "durationMs": time_ms,
            "status": status,
            "executedAt": date.to_rfc3339()
        }));
    }

    Ok(Json(json!({ "history": list })))
}

async fn insert_row_into_table(
    pool: &PgPool,
    table: &str,
    col_map: &HashMap<String, ColMeta>,
    obj: &serde_json::Map<String, serde_json::Value>,
) -> Result<serde_json::Value, AppError> {
    let mut col_names: Vec<String> = Vec::new();
    let mut placeholders: Vec<String> = Vec::new();
    let mut values: Vec<Option<String>> = Vec::new();

    for (k, v) in obj {
        let Some(meta) = col_map.get(k) else {
            continue;
        };
        let cast = pg_cast_for_udt(&meta.udt_name, &meta.data_type);
        let opt_s = json_val_to_opt_string(v);
        // Skip blank strings on columns with defaults or non-text nullable columns so DB defaults apply cleanly
        if let Some(ref s) = opt_s {
            if s.is_empty() && (meta.default_val.is_some() || (cast != "text" && meta.nullable)) {
                continue;
            }
        } else if meta.default_val.is_some() {
            continue;
        }
        col_names.push(format!("\"{}\"", meta.name));
        let idx = values.len() + 1;
        placeholders.push(format!("${}::{}", idx, cast));
        values.push(opt_s);
    }

    let sql = if col_names.is_empty() {
        format!("INSERT INTO \"{}\" DEFAULT VALUES RETURNING row_to_json(\"{}\") AS row_data", table, table)
    } else {
        format!(
            "INSERT INTO \"{}\" ({}) VALUES ({}) RETURNING row_to_json(\"{}\") AS row_data",
            table,
            col_names.join(", "),
            placeholders.join(", "),
            table
        )
    };

    let mut q = sqlx::query(&sql);
    for val in values {
        q = q.bind(val);
    }

    let row = q.fetch_one(pool).await.map_err(|e| AppError::BadRequest(e.to_string()))?;
    let inserted: serde_json::Value = row.get("row_data");
    Ok(inserted)
}

pub async fn create_record(
    State(state): State<AppState>,
    Path(resource_key): Path<String>,
    Json(payload): Json<serde_json::Value>,
) -> Result<(StatusCode, Json<serde_json::Value>), AppError> {
    let table = validate_ident(extract_table_name(&resource_key))?;
    ensure_table_exists(&state.db, &table).await?;

    let obj = payload
        .as_object()
        .ok_or_else(|| AppError::BadRequest("Dữ liệu bản ghi phải là JSON object".to_string()))?;

    let cols = fetch_table_columns(&state.db, &table).await?;
    let col_map: HashMap<String, ColMeta> = cols.into_iter().map(|c| (c.name.clone(), c)).collect();

    let inserted = insert_row_into_table(&state.db, &table, &col_map, obj).await?;
    Ok((StatusCode::CREATED, Json(json!({ "success": true, "record": inserted }))))
}

pub async fn update_record(
    State(state): State<AppState>,
    Path((resource_key, record_id)): Path<(String, String)>,
    Json(payload): Json<serde_json::Value>,
) -> Result<Json<serde_json::Value>, AppError> {
    let table = validate_ident(extract_table_name(&resource_key))?;
    ensure_table_exists(&state.db, &table).await?;

    let obj = payload
        .as_object()
        .ok_or_else(|| AppError::BadRequest("Dữ liệu cập nhật phải là JSON object".to_string()))?;

    let cols = fetch_table_columns(&state.db, &table).await?;
    let pk_col = cols
        .iter()
        .find(|c| c.is_primary)
        .or_else(|| cols.first())
        .ok_or_else(|| AppError::BadRequest("Bảng không có cột nào".to_string()))?
        .clone();
    let col_map: HashMap<String, ColMeta> = cols.into_iter().map(|c| (c.name.clone(), c)).collect();

    let mut set_clauses: Vec<String> = Vec::new();
    let mut values: Vec<Option<String>> = Vec::new();

    for (k, v) in obj {
        let Some(meta) = col_map.get(k) else {
            continue;
        };
        let cast = pg_cast_for_udt(&meta.udt_name, &meta.data_type);
        let mut opt_s = json_val_to_opt_string(v);
        if let Some(ref s) = opt_s {
            if s.is_empty() && cast != "text" && meta.nullable {
                opt_s = None;
            }
        }
        let idx = values.len() + 1;
        set_clauses.push(format!("\"{}\" = ${}::{}", meta.name, idx, cast));
        values.push(opt_s);
    }

    if set_clauses.is_empty() {
        return Err(AppError::BadRequest("Không có cột hợp lệ để cập nhật".to_string()));
    }

    let pk_idx = values.len() + 1;
    let pk_cast = pg_cast_for_udt(&pk_col.udt_name, &pk_col.data_type);
    let sql = format!(
        "UPDATE \"{}\" SET {} WHERE \"{}\" = ${}::{} RETURNING row_to_json(\"{}\") AS row_data",
        table,
        set_clauses.join(", "),
        pk_col.name,
        pk_idx,
        pk_cast,
        table
    );

    let mut q = sqlx::query(&sql);
    for val in values {
        q = q.bind(val);
    }
    q = q.bind(record_id);

    let row = q
        .fetch_optional(&state.db)
        .await
        .map_err(|e| AppError::BadRequest(e.to_string()))?
        .ok_or_else(|| AppError::NotFound("Không tìm thấy bản ghi để cập nhật".to_string()))?;

    let updated: serde_json::Value = row.get("row_data");
    Ok(Json(json!({ "success": true, "updated": updated })))
}

pub async fn delete_record(
    State(state): State<AppState>,
    Path((resource_key, record_id)): Path<(String, String)>,
) -> Result<StatusCode, AppError> {
    let table = validate_ident(extract_table_name(&resource_key))?;
    ensure_table_exists(&state.db, &table).await?;

    let cols = fetch_table_columns(&state.db, &table).await?;
    let pk_col = cols
        .iter()
        .find(|c| c.is_primary)
        .or_else(|| cols.first())
        .ok_or_else(|| AppError::BadRequest("Bảng không có cột nào".to_string()))?;

    let pk_cast = pg_cast_for_udt(&pk_col.udt_name, &pk_col.data_type);
    let sql = format!(
        "DELETE FROM \"{}\" WHERE \"{}\" = $1::{}",
        table, pk_col.name, pk_cast
    );

    let res = sqlx::query(&sql)
        .bind(record_id)
        .execute(&state.db)
        .await
        .map_err(|e| AppError::BadRequest(e.to_string()))?;

    if res.rows_affected() == 0 {
        return Err(AppError::NotFound("Không tìm thấy bản ghi để xóa".to_string()));
    }

    Ok(StatusCode::NO_CONTENT)
}

pub async fn bulk_delete_records(
    State(state): State<AppState>,
    Path(resource_key): Path<String>,
    Json(payload): Json<BulkDeleteDto>,
) -> Result<StatusCode, AppError> {
    let table = validate_ident(extract_table_name(&resource_key))?;
    ensure_table_exists(&state.db, &table).await?;

    let cols = fetch_table_columns(&state.db, &table).await?;
    let pk_col = cols
        .iter()
        .find(|c| c.is_primary)
        .or_else(|| cols.first())
        .ok_or_else(|| AppError::BadRequest("Bảng không có cột nào".to_string()))?;

    let pk_cast = pg_cast_for_udt(&pk_col.udt_name, &pk_col.data_type);
    let sql = format!(
        "DELETE FROM \"{}\" WHERE \"{}\" = $1::{}",
        table, pk_col.name, pk_cast
    );

    for id_val in &payload.ids {
        if let Some(id_str) = json_val_to_opt_string(id_val) {
            sqlx::query(&sql)
                .bind(id_str)
                .execute(&state.db)
                .await
                .map_err(|e| AppError::BadRequest(e.to_string()))?;
        }
    }

    Ok(StatusCode::NO_CONTENT)
}

pub async fn create_table(
    State(state): State<AppState>,
    Path(_id): Path<String>,
    Json(payload): Json<serde_json::Value>,
) -> Result<(StatusCode, Json<serde_json::Value>), AppError> {
    let raw_name = payload
        .get("tableName")
        .or_else(|| payload.get("name"))
        .and_then(|v| v.as_str())
        .ok_or_else(|| AppError::BadRequest("Thiếu tên bảng (tableName)".to_string()))?;
    let table = validate_ident(raw_name)?;

    let cols_arr = payload
        .get("columns")
        .and_then(|v| v.as_array())
        .ok_or_else(|| AppError::BadRequest("Thiếu danh sách cột (columns)".to_string()))?;
    if cols_arr.is_empty() {
        return Err(AppError::BadRequest("Bảng phải có ít nhất 1 cột".to_string()));
    }

    let mut col_defs: Vec<String> = Vec::new();
    let mut pk_cols: Vec<String> = Vec::new();

    for c in cols_arr {
        let cname = validate_ident(
            c.get("name")
                .and_then(|v| v.as_str())
                .ok_or_else(|| AppError::BadRequest("Tên cột không hợp lệ".to_string()))?,
        )?;
        let auto_inc = c.get("autoIncrement").and_then(|v| v.as_bool()).unwrap_or(false);
        let raw_type = c.get("type").and_then(|v| v.as_str()).unwrap_or("VARCHAR(255)");
        let pg_type = normalize_pg_type(raw_type, auto_inc)?;
        let nullable = c.get("nullable").and_then(|v| v.as_bool()).unwrap_or(true);
        let is_primary = c.get("isPrimary").and_then(|v| v.as_bool()).unwrap_or(false);
        let default_val = c.get("default").and_then(|v| v.as_str()).map(str::trim).filter(|s| !s.is_empty());

        let mut def = format!("\"{}\" {}", cname, pg_type);
        if !nullable || is_primary {
            def.push_str(" NOT NULL");
        }
        if !auto_inc {
            if let Some(d) = default_val {
                def.push_str(&format!(" DEFAULT {}", format_default_expr(d, &pg_type)?));
            }
        }
        col_defs.push(def);
        if is_primary {
            pk_cols.push(format!("\"{}\"", cname));
        }
    }

    if !pk_cols.is_empty() {
        col_defs.push(format!("PRIMARY KEY ({})", pk_cols.join(", ")));
    }

    let create_sql = format!("CREATE TABLE \"{}\" ({})", table, col_defs.join(", "));
    sqlx::query(&create_sql)
        .execute(&state.db)
        .await
        .map_err(|e| AppError::BadRequest(e.to_string()))?;

    if let Some(comment) = payload.get("comment").and_then(|v| v.as_str()).map(str::trim).filter(|s| !s.is_empty()) {
        let comment_sql = format!(
            "COMMENT ON TABLE \"{}\" IS '{}'",
            table,
            comment.replace('\'', "''")
        );
        let _ = sqlx::query(&comment_sql).execute(&state.db).await;
    }

    Ok((
        StatusCode::CREATED,
        Json(json!({ "success": true, "table": table })),
    ))
}

pub async fn drop_table(
    State(state): State<AppState>,
    Path((_id, table)): Path<(String, String)>,
) -> Result<StatusCode, AppError> {
    let table_name = validate_ident(extract_table_name(&table))?;
    ensure_table_exists(&state.db, &table_name).await?;

    let sql = format!("DROP TABLE \"{}\"", table_name);
    sqlx::query(&sql)
        .execute(&state.db)
        .await
        .map_err(|e| AppError::BadRequest(e.to_string()))?;

    Ok(StatusCode::NO_CONTENT)
}

pub async fn alter_table(
    State(state): State<AppState>,
    Path((_id, table)): Path<(String, String)>,
    Json(payload): Json<AlterTableDto>,
) -> Result<Json<serde_json::Value>, AppError> {
    let table_name = validate_ident(extract_table_name(&table))?;
    ensure_table_exists(&state.db, &table_name).await?;

    match payload.action.as_str() {
        "rename" => {
            let new_name = validate_ident(
                payload
                    .new_name
                    .as_deref()
                    .ok_or_else(|| AppError::BadRequest("Thiếu tên bảng mới (newName)".to_string()))?,
            )?;
            let sql = format!("ALTER TABLE \"{}\" RENAME TO \"{}\"", table_name, new_name);
            sqlx::query(&sql)
                .execute(&state.db)
                .await
                .map_err(|e| AppError::BadRequest(e.to_string()))?;
            Ok(Json(json!({ "success": true, "action": "rename", "newName": new_name })))
        }
        "truncate" => {
            let sql = format!("TRUNCATE TABLE \"{}\"", table_name);
            sqlx::query(&sql)
                .execute(&state.db)
                .await
                .map_err(|e| AppError::BadRequest(e.to_string()))?;
            Ok(Json(json!({ "success": true, "action": "truncate" })))
        }
        other => Err(AppError::BadRequest(format!("Thao tác alter_table không hợp lệ: {}", other))),
    }
}

pub async fn add_column(
    State(state): State<AppState>,
    Path(resource_key): Path<String>,
    Json(payload): Json<serde_json::Value>,
) -> Result<(StatusCode, Json<serde_json::Value>), AppError> {
    let table = validate_ident(extract_table_name(&resource_key))?;
    ensure_table_exists(&state.db, &table).await?;

    let col_name = validate_ident(
        payload
            .get("name")
            .and_then(|v| v.as_str())
            .ok_or_else(|| AppError::BadRequest("Thiếu tên cột".to_string()))?,
    )?;
    let auto_inc = payload.get("autoIncrement").and_then(|v| v.as_bool()).unwrap_or(false);
    let raw_type = payload.get("type").and_then(|v| v.as_str()).unwrap_or("VARCHAR(255)");
    let pg_type = normalize_pg_type(raw_type, auto_inc)?;
    let nullable = payload.get("nullable").and_then(|v| v.as_bool()).unwrap_or(true);
    let default_val = payload.get("default").and_then(|v| v.as_str()).map(str::trim).filter(|s| !s.is_empty());

    let mut sql = format!("ALTER TABLE \"{}\" ADD COLUMN \"{}\" {}", table, col_name, pg_type);
    if !nullable {
        sql.push_str(" NOT NULL");
    }
    if !auto_inc {
        if let Some(d) = default_val {
            sql.push_str(&format!(" DEFAULT {}", format_default_expr(d, &pg_type)?));
        }
    }

    sqlx::query(&sql)
        .execute(&state.db)
        .await
        .map_err(|e| AppError::BadRequest(e.to_string()))?;

    if let Some(comment) = payload.get("comment").and_then(|v| v.as_str()).map(str::trim).filter(|s| !s.is_empty()) {
        let comment_sql = format!(
            "COMMENT ON COLUMN \"{}\".\"{}\" IS '{}'",
            table,
            col_name,
            comment.replace('\'', "''")
        );
        let _ = sqlx::query(&comment_sql).execute(&state.db).await;
    }

    Ok((StatusCode::CREATED, Json(json!({ "success": true, "column": payload }))))
}

pub async fn update_column(
    State(state): State<AppState>,
    Path((resource_key, column)): Path<(String, String)>,
    Json(payload): Json<serde_json::Value>,
) -> Result<Json<serde_json::Value>, AppError> {
    let table = validate_ident(extract_table_name(&resource_key))?;
    ensure_table_exists(&state.db, &table).await?;
    let mut current_col = validate_ident(&column)?;

    if let Some(new_name_raw) = payload.get("name").and_then(|v| v.as_str()) {
        let new_name = validate_ident(new_name_raw)?;
        if new_name != current_col {
            let sql = format!(
                "ALTER TABLE \"{}\" RENAME COLUMN \"{}\" TO \"{}\"",
                table, current_col, new_name
            );
            sqlx::query(&sql)
                .execute(&state.db)
                .await
                .map_err(|e| AppError::BadRequest(e.to_string()))?;
            current_col = new_name;
        }
    }

    let mut resolved_type = "TEXT".to_string();
    if let Some(raw_type) = payload.get("type").and_then(|v| v.as_str()).filter(|s| !s.trim().is_empty()) {
        let pg_type = normalize_pg_type(raw_type, false)?;
        resolved_type = pg_type.clone();
        let sql = format!(
            "ALTER TABLE \"{}\" ALTER COLUMN \"{}\" TYPE {} USING \"{}\"::{}",
            table, current_col, pg_type, current_col, pg_type
        );
        sqlx::query(&sql)
            .execute(&state.db)
            .await
            .map_err(|e| AppError::BadRequest(e.to_string()))?;
    }

    if let Some(nullable) = payload.get("nullable").and_then(|v| v.as_bool()) {
        let sql = if nullable {
            format!("ALTER TABLE \"{}\" ALTER COLUMN \"{}\" DROP NOT NULL", table, current_col)
        } else {
            format!("ALTER TABLE \"{}\" ALTER COLUMN \"{}\" SET NOT NULL", table, current_col)
        };
        sqlx::query(&sql)
            .execute(&state.db)
            .await
            .map_err(|e| AppError::BadRequest(e.to_string()))?;
    }

    if let Some(def_val) = payload.get("default").and_then(|v| v.as_str()) {
        let trimmed = def_val.trim();
        let sql = if trimmed.is_empty() {
            format!("ALTER TABLE \"{}\" ALTER COLUMN \"{}\" DROP DEFAULT", table, current_col)
        } else {
            format!(
                "ALTER TABLE \"{}\" ALTER COLUMN \"{}\" SET DEFAULT {}",
                table,
                current_col,
                format_default_expr(trimmed, &resolved_type)?
            )
        };
        sqlx::query(&sql)
            .execute(&state.db)
            .await
            .map_err(|e| AppError::BadRequest(e.to_string()))?;
    }

    if let Some(comment) = payload.get("comment").and_then(|v| v.as_str()) {
        let comment_sql = format!(
            "COMMENT ON COLUMN \"{}\".\"{}\" IS '{}'",
            table,
            current_col,
            comment.replace('\'', "''")
        );
        let _ = sqlx::query(&comment_sql).execute(&state.db).await;
    }

    Ok(Json(json!({ "success": true, "column": current_col })))
}

pub async fn drop_column(
    State(state): State<AppState>,
    Path((resource_key, column)): Path<(String, String)>,
) -> Result<StatusCode, AppError> {
    let table = validate_ident(extract_table_name(&resource_key))?;
    ensure_table_exists(&state.db, &table).await?;
    let col_name = validate_ident(&column)?;

    let sql = format!("ALTER TABLE \"{}\" DROP COLUMN \"{}\"", table, col_name);
    sqlx::query(&sql)
        .execute(&state.db)
        .await
        .map_err(|e| AppError::BadRequest(e.to_string()))?;

    Ok(StatusCode::NO_CONTENT)
}

pub async fn add_index(
    State(state): State<AppState>,
    Path(resource_key): Path<String>,
    Json(payload): Json<serde_json::Value>,
) -> Result<(StatusCode, Json<serde_json::Value>), AppError> {
    let table = validate_ident(extract_table_name(&resource_key))?;
    ensure_table_exists(&state.db, &table).await?;

    let idx_name = validate_ident(
        payload
            .get("name")
            .and_then(|v| v.as_str())
            .ok_or_else(|| AppError::BadRequest("Thiếu tên chỉ mục".to_string()))?,
    )?;

    let cols_arr = payload
        .get("columns")
        .and_then(|v| v.as_array())
        .ok_or_else(|| AppError::BadRequest("Thiếu danh sách cột chỉ mục".to_string()))?;
    if cols_arr.is_empty() {
        return Err(AppError::BadRequest("Chỉ mục phải chọn ít nhất 1 cột".to_string()));
    }

    let mut quoted_cols = Vec::new();
    for c in cols_arr {
        let cname = validate_ident(
            c.as_str()
                .ok_or_else(|| AppError::BadRequest("Tên cột chỉ mục không hợp lệ".to_string()))?,
        )?;
        quoted_cols.push(format!("\"{}\"", cname));
    }

    let unique = payload.get("unique").and_then(|v| v.as_bool()).unwrap_or(false);
    let raw_type = payload.get("type").and_then(|v| v.as_str()).unwrap_or("BTREE").to_uppercase();
    let method = match raw_type.as_str() {
        "HASH" if !unique => "HASH",
        _ => "BTREE",
    };

    let sql = format!(
        "CREATE {}INDEX \"{}\" ON \"{}\" USING {} ({})",
        if unique { "UNIQUE " } else { "" },
        idx_name,
        table,
        method,
        quoted_cols.join(", ")
    );

    sqlx::query(&sql)
        .execute(&state.db)
        .await
        .map_err(|e| AppError::BadRequest(e.to_string()))?;

    Ok((StatusCode::CREATED, Json(json!({ "success": true, "index": idx_name }))))
}

pub async fn drop_index(
    State(state): State<AppState>,
    Path((_resource_key, index)): Path<(String, String)>,
) -> Result<StatusCode, AppError> {
    let idx_name = validate_ident(&index)?;
    let sql = format!("DROP INDEX \"{}\"", idx_name);
    sqlx::query(&sql)
        .execute(&state.db)
        .await
        .map_err(|e| AppError::BadRequest(e.to_string()))?;

    Ok(StatusCode::NO_CONTENT)
}

pub async fn export_data(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Result<Json<serde_json::Value>, AppError> {
    let raw_key = payload
        .get("resourceKey")
        .or_else(|| payload.get("table"))
        .and_then(|v| v.as_str())
        .ok_or_else(|| AppError::BadRequest("Thiếu tên bảng cần xuất (resourceKey)".to_string()))?;
    let table = validate_ident(extract_table_name(raw_key))?;
    ensure_table_exists(&state.db, &table).await?;

    let format = payload
        .get("format")
        .and_then(|v| v.as_str())
        .unwrap_or("sql")
        .to_lowercase();

    let sql = format!(
        "SELECT row_to_json(t) AS row_data FROM (SELECT * FROM \"{}\" LIMIT 1000) t",
        table
    );
    let db_rows = sqlx::query(&sql).fetch_all(&state.db).await?;
    let rows: Vec<serde_json::Value> = db_rows
        .into_iter()
        .filter_map(|r| r.try_get::<serde_json::Value, _>("row_data").ok())
        .collect();

    let content = match format.as_str() {
        "json" => serde_json::to_string_pretty(&rows).unwrap_or_else(|_| "[]".to_string()),
        "csv" => {
            if let Some(serde_json::Value::Object(first)) = rows.first() {
                let cols: Vec<String> = first.keys().cloned().collect();
                let mut lines = vec![cols.join(",")];
                for r in &rows {
                    let vals: Vec<String> = cols
                        .iter()
                        .map(|c| {
                            let s = r.get(c).and_then(json_val_to_opt_string).unwrap_or_default();
                            format!("\"{}\"", s.replace('"', "\"\""))
                        })
                        .collect();
                    lines.push(vals.join(","));
                }
                lines.join("\n")
            } else {
                String::new()
            }
        }
        _ => {
            let mut stmts = vec![format!("-- Kpanel PostgreSQL Export: {}", table)];
            for r in &rows {
                if let serde_json::Value::Object(map) = r {
                    let cols: Vec<String> = map.keys().map(|k| format!("\"{}\"", k)).collect();
                    let vals: Vec<String> = map
                        .values()
                        .map(|v| match v {
                            serde_json::Value::Null => "NULL".to_string(),
                            serde_json::Value::Number(n) => n.to_string(),
                            serde_json::Value::Bool(b) => b.to_string(),
                            serde_json::Value::String(s) => format!("'{}'", s.replace('\'', "''")),
                            other => format!("'{}'", other.to_string().replace('\'', "''")),
                        })
                        .collect();
                    stmts.push(format!(
                        "INSERT INTO \"{}\" ({}) VALUES ({});",
                        table,
                        cols.join(", "),
                        vals.join(", ")
                    ));
                }
            }
            stmts.join("\n")
        }
    };

    Ok(Json(json!({
        "success": true,
        "content": content,
        "format": format,
        "rowCount": rows.len()
    })))
}

fn parse_csv_line(line: &str) -> Vec<String> {
    let mut fields = Vec::new();
    let mut current = String::new();
    let mut in_quotes = false;
    let mut chars = line.chars().peekable();

    while let Some(ch) = chars.next() {
        if in_quotes {
            if ch == '"' {
                if chars.peek() == Some(&'"') {
                    chars.next();
                    current.push('"');
                } else {
                    in_quotes = false;
                }
            } else {
                current.push(ch);
            }
        } else if ch == '"' {
            in_quotes = true;
        } else if ch == ',' {
            fields.push(current.trim().to_string());
            current.clear();
        } else {
            current.push(ch);
        }
    }
    fields.push(current.trim().to_string());
    fields
}

pub async fn import_data(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Result<Json<serde_json::Value>, AppError> {
    let raw_key = payload
        .get("resourceKey")
        .or_else(|| payload.get("table"))
        .and_then(|v| v.as_str())
        .ok_or_else(|| AppError::BadRequest("Thiếu tên bảng cần nhập (resourceKey)".to_string()))?;
    let table = validate_ident(extract_table_name(raw_key))?;
    ensure_table_exists(&state.db, &table).await?;

    let file_data = payload.get("fileData").unwrap_or(&payload);
    let format = file_data
        .get("format")
        .and_then(|v| v.as_str())
        .unwrap_or("csv")
        .to_lowercase();
    let content = file_data
        .get("content")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim_start_matches('\u{feff}')
        .trim();

    if content.is_empty() {
        return Err(AppError::BadRequest("Nội dung nhập không được để trống".to_string()));
    }

    let cols = fetch_table_columns(&state.db, &table).await?;
    let col_map: HashMap<String, ColMeta> = cols.into_iter().map(|c| (c.name.clone(), c)).collect();
    let mut imported_count: usize = 0;

    match format.as_str() {
        "json" => {
            let parsed: serde_json::Value = serde_json::from_str(content)
                .map_err(|e| AppError::BadRequest(format!("JSON không hợp lệ: {}", e)))?;
            let items = match parsed {
                serde_json::Value::Array(arr) => arr,
                serde_json::Value::Object(_) => vec![parsed],
                _ => return Err(AppError::BadRequest("JSON phải là object hoặc mảng object".to_string())),
            };
            for item in items {
                if let Some(obj) = item.as_object() {
                    insert_row_into_table(&state.db, &table, &col_map, obj).await?;
                    imported_count += 1;
                }
            }
        }
        "sql" => {
            for stmt in content.split(';') {
                let s = stmt.trim();
                if s.is_empty() || s.starts_with("--") {
                    continue;
                }
                let res = sqlx::query(s)
                    .execute(&state.db)
                    .await
                    .map_err(|e| AppError::BadRequest(e.to_string()))?;
                imported_count += res.rows_affected().max(1) as usize;
            }
        }
        _ => {
            let mut lines = content.lines().filter(|l| !l.trim().is_empty());
            let header_line = lines
                .next()
                .ok_or_else(|| AppError::BadRequest("CSV thiếu dòng tiêu đề".to_string()))?;
            let headers = parse_csv_line(header_line);
            for line in lines {
                let vals = parse_csv_line(line);
                let mut obj = serde_json::Map::new();
                for (i, h) in headers.iter().enumerate() {
                    if let Some(val) = vals.get(i) {
                        obj.insert(h.clone(), serde_json::Value::String(val.clone()));
                    }
                }
                if !obj.is_empty() {
                    insert_row_into_table(&state.db, &table, &col_map, &obj).await?;
                    imported_count += 1;
                }
            }
        }
    }

    Ok(Json(json!({
        "success": true,
        "importedCount": imported_count,
        "message": format!("Đã nhập {} dòng dữ liệu hoàn tất thành công.", imported_count)
    })))
}
