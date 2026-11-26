-- Migration: 0003_refactor_project_system.sql
-- Refactor Kpanel project classification system to multi-tech architecture

-- 1. Extend projects table with category, tech_display, and deployment_method
ALTER TABLE projects ADD COLUMN IF NOT EXISTS category VARCHAR(50) DEFAULT 'website';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS tech_display VARCHAR(255);
ALTER TABLE projects ADD COLUMN IF NOT EXISTS deployment_method VARCHAR(50) DEFAULT 'process';

-- 2. Create project_deployments table for deployment history & audit
CREATE TABLE IF NOT EXISTS project_deployments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    revision VARCHAR(100),
    status VARCHAR(50) NOT NULL DEFAULT 'pending', -- pending | building | deploying | success | failed
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at TIMESTAMPTZ,
    error_details TEXT,
    log_reference TEXT
);

CREATE INDEX IF NOT EXISTS idx_project_deployments_project_id ON project_deployments(project_id);

-- 3. Data Migration: Safely migrate legacy project_type values to new category & tech_display
UPDATE projects 
SET 
    category = 'website',
    tech_display = CASE 
        WHEN framework IS NOT NULL AND php_version IS NOT NULL THEN framework || ' / PHP ' || php_version
        WHEN php_version IS NOT NULL THEN 'PHP ' || php_version
        ELSE 'PHP'
    END,
    deployment_method = 'process'
WHERE project_type = 'web-php' AND (category IS NULL OR category = 'website');

UPDATE projects 
SET 
    category = 'website',
    tech_display = CASE 
        WHEN framework IS NOT NULL THEN framework
        WHEN node_version IS NOT NULL THEN 'Node.js ' || node_version
        ELSE 'Node.js'
    END,
    deployment_method = 'process'
WHERE project_type = 'web-nodejs' AND (category IS NULL OR category = 'website');

UPDATE projects 
SET 
    category = 'website',
    tech_display = 'Static Site (HTML / SSG)',
    deployment_method = 'static'
WHERE project_type = 'static' OR project_type = 'static-site';

UPDATE projects 
SET 
    category = 'backend',
    tech_display = 'Go / ' || COALESCE(framework, 'net/http'),
    deployment_method = 'process'
WHERE project_type = 'web-go';

UPDATE projects 
SET 
    category = 'backend',
    tech_display = 'Python ' || COALESCE(python_version, '') || ' / ' || COALESCE(framework, 'FastAPI'),
    deployment_method = 'process'
WHERE project_type = 'web-python';

UPDATE projects 
SET 
    category = 'backend',
    tech_display = 'Rust / ' || COALESCE(framework, 'Axum'),
    deployment_method = 'process'
WHERE project_type = 'rust';

UPDATE projects 
SET 
    category = 'backend',
    tech_display = 'Java / ' || COALESCE(framework, 'Spring Boot'),
    deployment_method = 'process'
WHERE project_type = 'java' OR project_type = 'java-spring';

UPDATE projects 
SET 
    category = 'backend',
    tech_display = 'API Service / ' || COALESCE(framework, 'REST'),
    deployment_method = 'process'
WHERE project_type = 'api' OR project_type = 'api-service';

UPDATE projects 
SET 
    category = 'container',
    tech_display = 'Docker Container',
    deployment_method = 'container'
WHERE project_type = 'docker';

UPDATE projects 
SET 
    category = 'other',
    tech_display = 'Nginx Reverse Proxy',
    deployment_method = 'process'
WHERE project_type = 'web-proxy' OR project_type = 'reverse-proxy';

UPDATE projects 
SET 
    category = 'other',
    tech_display = 'Dedicated Game Server',
    deployment_method = 'process'
WHERE project_type = 'game' OR project_type = 'game-server';

UPDATE projects 
SET 
    category = 'other',
    tech_display = 'AI & Data Processing',
    deployment_method = 'process'
WHERE project_type = 'data' OR project_type = 'ai-data';

UPDATE projects 
SET 
    category = 'other',
    tech_display = 'System Application',
    deployment_method = 'process'
WHERE project_type = 'app' OR project_type = 'application';

UPDATE projects 
SET 
    category = 'other',
    tech_display = 'Custom Service',
    deployment_method = 'process'
WHERE project_type = 'other' AND category IS NULL;

