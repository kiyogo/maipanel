pub mod auth;
pub mod servers;
pub mod projects;
pub mod databases;
pub mod database_manager;
pub mod users;
pub mod dashboard;
pub mod logs;
pub mod ai;
pub mod files;
pub mod security;
pub mod backup;
pub mod ws;

use axum::{
    routing::{delete, get, patch, post, put},
    Router,
};
use crate::state::AppState;

pub fn create_router() -> Router<AppState> {
    let api_routes = Router::new()
        // Auth
        .route("/auth/login", post(auth::login))
        .route("/auth/profile", get(auth::get_profile))

        // Dashboard
        .route("/dashboard/stats", get(dashboard::get_stats))

        // Servers
        .route("/servers", get(servers::get_all).post(servers::create))
        .route("/servers/summary", get(servers::get_summary))
        .route("/servers/:id", get(servers::get_one).patch(servers::update).delete(servers::remove))

        // Projects
        .route("/projects", get(projects::get_all).post(projects::create))
        .route("/projects/summary", get(projects::get_summary))
        .route("/projects/bulk-action", post(projects::bulk_action))
        .route("/projects/:id", get(projects::get_one).patch(projects::update).delete(projects::remove))
        .route("/projects/:id/action", post(projects::action))
        .route("/projects/:id/deployments", get(projects::get_deployments))
        .route("/projects/:id/deploy", post(projects::trigger_deploy))
        .route("/projects/:id/rollback", post(projects::rollback_deploy))
        .route("/projects/:id/monitoring", get(projects::get_monitoring))
        .route("/projects/:id/domains", get(projects::get_domains).post(projects::add_domain))
        .route("/projects/:id/domains/:domain", patch(projects::update_domain).delete(projects::remove_domain))
        .route("/projects/:id/ssl/issue", post(projects::issue_ssl))
        .route("/projects/:id/env", get(projects::get_env).put(projects::update_env).post(projects::update_env))
        .route("/projects/:id/env-vars", get(projects::get_env_vars).post(projects::save_env_var))
        .route("/projects/:id/env-vars/:key", delete(projects::delete_env_var))
        .route("/projects/:id/logs", get(projects::get_logs).delete(projects::clear_logs))

        // Databases
        .route("/database-instances", get(databases::get_instances))
        .route("/databases", get(databases::get_all).post(databases::create))
        .route("/databases/batch-action", post(databases::batch_action))
        .route("/databases/:id", get(databases::get_one).patch(databases::update).delete(databases::remove))
        .route("/databases/:id/action", post(databases::action))
        .route("/databases/:id/users", get(databases::get_users).post(databases::create_user))
        .route("/databases/:id/users/:username", delete(databases::delete_user))
        .route("/databases/:id/backups", get(databases::get_backups).post(databases::create_backup))
        .route("/databases/:id/backups/:backupId", delete(databases::delete_backup))
        .route("/databases/:id/restore", post(databases::restore_backup))
        .route("/databases/:id/backup-schedule", get(databases::get_backup_schedule).put(databases::update_backup_schedule))
        .route("/databases/:id/metrics", get(databases::get_metrics))
        .route("/databases/:id/logs", get(databases::get_logs))
        .route("/databases/:id/explorer", get(databases::get_explorer))
        .route("/databases/:id/query", post(databases::execute_query))

        // Database Manager
        .route("/database-manager/connections/:id", get(database_manager::get_connection))
        .route("/database-manager/connections/:id/resources", get(database_manager::get_resources))
        .route("/database-manager/connections/:id/tables", post(database_manager::create_table))
        .route("/database-manager/connections/:id/tables/:table", delete(database_manager::drop_table))
        .route("/database-manager/connections/:id/tables/:table/action", post(database_manager::alter_table))
        .route("/database-manager/resources/:key/browse", post(database_manager::browse_data))
        .route("/database-manager/resources/:key/structure", get(database_manager::get_structure))
        .route("/database-manager/resources/:key/records", post(database_manager::create_record))
        .route("/database-manager/resources/:key/records/:recordId", patch(database_manager::update_record).delete(database_manager::delete_record))
        .route("/database-manager/resources/:key/bulk-delete", post(database_manager::bulk_delete_records))
        .route("/database-manager/resources/:key/columns", post(database_manager::add_column))
        .route("/database-manager/resources/:key/columns/:column", put(database_manager::update_column).delete(database_manager::drop_column))
        .route("/database-manager/resources/:key/indexes", post(database_manager::add_index))
        .route("/database-manager/resources/:key/indexes/:index", delete(database_manager::drop_index))
        .route("/database-manager/query/execute", post(database_manager::execute_query))
        .route("/database-manager/query/explain", post(database_manager::explain_query))
        .route("/database-manager/saved-queries", get(database_manager::get_saved_queries).post(database_manager::save_query))
        .route("/database-manager/saved-queries/:id", delete(database_manager::delete_saved_query))
        .route("/database-manager/query/history", get(database_manager::get_query_history))
        .route("/database-manager/export", post(database_manager::export_data))
        .route("/database-manager/import", post(database_manager::import_data))

        // Users
        .route("/users", get(users::get_all).post(users::create))
        .route("/users/:id", get(users::get_one).patch(users::update).delete(users::remove))

        // Logs
        .route("/logs", get(logs::get_all).post(logs::create).delete(logs::clear))

        // AI Center
        .route("/ai/conversations", get(ai::get_conversations).post(ai::create_conversation))
        .route("/ai/conversations/:id", delete(ai::delete_conversation))
        .route("/ai/conversations/:id/messages", get(ai::get_messages).post(ai::send_message))
        .route("/ai/tasks", get(ai::get_tasks))
        .route("/ai/agents", get(ai::get_agents))
        .route("/ai/models", get(ai::get_models))
        .route("/ai/permissions", get(ai::get_permissions))
        .route("/ai/approvals", get(ai::get_approvals))
        .route("/ai/messages/:messageId/approve", post(ai::approve_action))
        .route("/ai/tools", get(ai::get_tools))
        .route("/ai/memories", get(ai::get_memories).post(ai::create_memory))
        .route("/ai/memories/:id", delete(ai::delete_memory))
        .route("/ai/workspaces", get(ai::get_workspaces))
        .route("/ai/workspaces/:id/scan", post(ai::scan_workspace))
        .route("/ai/logs", get(ai::get_ai_logs))

        // Files
        .route("/files", get(files::list_files))
        .route("/files/folders", post(files::create_folder))
        .route("/files/upload", post(files::upload_file))
        .route("/files/:id", patch(files::update_file).delete(files::delete_file))
        .route("/files/:id/content", put(files::update_file_content))
        .route("/files/:id/download", get(files::download_file))
        .route("/files/:id/share", get(files::get_share).post(files::save_share).patch(files::save_share))
        .route("/files/share/:token", get(files::get_public_share))
        .route("/files/share/:token/download", get(files::download_public_share))

        // Security
        .route("/security/firewall", get(security::get_firewall_rules).post(security::add_firewall_rule))
        .route("/security/firewall/:id", delete(security::delete_firewall_rule))
        .route("/security/ssl", get(security::get_ssl_certs).post(security::add_ssl_cert))

        // Backup
        .route("/backup", get(backup::list_backups))
        .route("/backup/:type/:id", post(backup::create_backup))

        // WebSocket
        .route("/ws/terminal/:id", get(ws::terminal_ws_handler));

    Router::new()
        .nest("/api/v1", api_routes.clone())
        .nest("/api", api_routes)
        // Healthcheck
        .route("/health", get(|| async { "OK (Kpanel Rust Backend)" }))
}
