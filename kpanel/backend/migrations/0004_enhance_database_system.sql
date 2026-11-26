-- Migration: 0004_enhance_database_system.sql
-- Add database config columns and query storage tables

ALTER TABLE databases ADD COLUMN IF NOT EXISTS file_path VARCHAR(500);
ALTER TABLE databases ADD COLUMN IF NOT EXISTS project_link VARCHAR(255);
ALTER TABLE databases ADD COLUMN IF NOT EXISTS memory_limit VARCHAR(50) DEFAULT '1024M';
ALTER TABLE databases ADD COLUMN IF NOT EXISTS max_connections INT DEFAULT 200;

CREATE TABLE IF NOT EXISTS saved_queries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    connection_id VARCHAR(100),
    name VARCHAR(255) NOT NULL,
    query TEXT NOT NULL,
    dialect VARCHAR(50) DEFAULT 'postgresql',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS query_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    connection_id VARCHAR(100),
    query TEXT NOT NULL,
    execution_time_ms INT DEFAULT 0,
    status VARCHAR(50) DEFAULT 'success',
    executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS database_users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    database_id UUID NOT NULL REFERENCES databases(id) ON DELETE CASCADE,
    username VARCHAR(100) NOT NULL,
    host VARCHAR(100) NOT NULL DEFAULT '%',
    privileges VARCHAR(100) NOT NULL DEFAULT 'ALL PRIVILEGES',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS database_backups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    database_id UUID NOT NULL REFERENCES databases(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    size VARCHAR(50) NOT NULL DEFAULT '0 MB',
    file_path VARCHAR(500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

