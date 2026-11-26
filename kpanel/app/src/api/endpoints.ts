import api from './axios';

export const authApi = {
  login:      (email: string, password: string) => api.post('/auth/login', { email, password }),
  getProfile: ()                                 => api.get('/auth/profile'),
};

export const dashboardApi = {
  getStats: () => api.get('/dashboard/stats'),
};

export const serversApi = {
  getAll:    ()                      => api.get('/servers'),
  getSummary:()                      => api.get('/servers/summary'),
  getOne:    (id: string)            => api.get(`/servers/${id}`),
  create:    (data: any)             => api.post('/servers', data),
  update:    (id: string, data: any) => api.patch(`/servers/${id}`, data),
  remove:    (id: string)            => api.delete(`/servers/${id}`),
};

export const projectsApi = {
  getAll:    ()                      => api.get('/projects'),
  getSummary:()                      => api.get('/projects/summary'),
  getOne:    (id: string)            => api.get(`/projects/${id}`),
  create:    (data: any)             => api.post('/projects', data),
  update:    (id: string, data: any) => api.patch(`/projects/${id}`, data),
  remove:    (id: string, options?: { removeDeployFiles?: boolean; removeSourceCode?: boolean }) => api.delete(`/projects/${id}`, { data: options }),
  action:    (id: string, action: 'start' | 'stop' | 'restart' | 'deploy' | 'build') => api.post(`/projects/${id}/action`, { action }),
  bulkAction:(projectIds: string[], action: 'start' | 'stop' | 'restart' | 'redeploy' | 'delete') => api.post('/projects/bulk-action', { projectIds, action }),
  getEnv:    (id: string)            => api.get(`/projects/${id}/env`),
  updateEnv: (id: string, content: string) => api.put(`/projects/${id}/env`, { content }),
  getEnvVars:(id: string)            => api.get(`/projects/${id}/env-vars`),
  saveEnvVar:(id: string, data: { key: string; value: string; isSecret?: boolean; scope?: string }) => api.post(`/projects/${id}/env-vars`, data),
  deleteEnvVar:(id: string, key: string, scope?: string) => api.delete(`/projects/${id}/env-vars/${encodeURIComponent(key)}${scope ? `?scope=${encodeURIComponent(scope)}` : ''}`),
  getDomains:(id: string)            => api.get(`/projects/${id}/domains`),
  addDomain: (id: string, data: { domain: string; type?: string; targetService?: string; targetPort?: number | string; pathPrefix?: string; httpsRedirect?: boolean; websocket?: boolean }) => api.post(`/projects/${id}/domains`, data),
  updateDomain: (id: string, domain: string, data: any) => api.patch(`/projects/${id}/domains/${encodeURIComponent(domain)}`, data),
  removeDomain: (id: string, domain: string) => api.delete(`/projects/${id}/domains/${encodeURIComponent(domain)}`),
  issueSsl:  (id: string, data?: { mode?: 'auto' | 'custom'; certPem?: string; keyPem?: string }) => api.post(`/projects/${id}/ssl/issue`, data || {}),
  getLogs:   (id: string, params?: { type?: string; level?: string }) => api.get(`/projects/${id}/logs`, { params }),
  clearLogs: (id: string)            => api.delete(`/projects/${id}/logs`),
  getDeployments: (id: string)       => api.get(`/projects/${id}/deployments`),
  triggerDeploy: (id: string, data?: { branch?: string; clearCache?: boolean; script?: string; trigger?: string }) => api.post(`/projects/${id}/deploy`, data || {}),
  rollbackDeploy: (id: string, deploymentId: string) => api.post(`/projects/${id}/rollback`, { deploymentId }),
  getMonitoring: (id: string)        => api.get(`/projects/${id}/monitoring`),
};

export const databasesApi = {
  getAll:               ()                                              => api.get('/databases'),
  getOne:               (id: string)                                    => api.get(`/databases/${id}`),
  create:               (data: any)                                     => api.post('/databases', data),
  update:               (id: string, data: any)                         => api.patch(`/databases/${id}`, data),
  remove:               (id: string, params?: { mode?: string })        => api.delete(`/databases/${id}`, { params }),
  action:               (id: string, action: string, payload?: any)     => api.post(`/databases/${id}/action`, { action, ...payload }),
  getExplorer:          (id: string, params?: any)                      => api.get(`/databases/${id}/explorer`, { params }),
  executeQuery:         (id: string, query: string)                     => api.post(`/databases/${id}/query`, { query }),
  getUsers:             (id: string)                                    => api.get(`/databases/${id}/users`),
  createUser:           (id: string, data: any)                         => api.post(`/databases/${id}/users`, data),
  deleteUser:           (id: string, username: string)                  => api.delete(`/databases/${id}/users/${username}`),
  getBackups:           (id: string)                                    => api.get(`/databases/${id}/backups`),
  createBackup:         (id: string, data?: any)                        => api.post(`/databases/${id}/backups`, data || {}),
  restoreBackup:        (id: string, backupId: string, options?: any)   => api.post(`/databases/${id}/restore`, { backupId, ...options }),
  deleteBackup:         (id: string, backupId: string)                  => api.delete(`/databases/${id}/backups/${backupId}`),
  getBackupSchedule:    (id: string)                                    => api.get(`/databases/${id}/backup-schedule`),
  updateBackupSchedule: (id: string, data: any)                         => api.put(`/databases/${id}/backup-schedule`, data),
  getMetrics:           (id: string)                                    => api.get(`/databases/${id}/metrics`),
  getLogs:              (id: string)                                    => api.get(`/databases/${id}/logs`),
  batchAction:          (data: { databaseIds: string[]; action: string })=> api.post('/databases/batch-action', data),
  getInstances:         (server?: string)                               => api.get('/database-instances', { params: { server } }),
};

export const usersApi = {
  getAll:  ()                      => api.get('/users'),
  getOne:  (id: string)            => api.get(`/users/${id}`),
  create:  (data: any)             => api.post('/users', data),
  update:  (id: string, data: any) => api.patch(`/users/${id}`, data),
  remove:  (id: string)            => api.delete(`/users/${id}`),
};

export const logsApi = {
  getAll: (limit?: number) => api.get(`/logs${limit ? `?limit=${limit}` : ''}`),
  clear:  ()               => api.delete('/logs'),
};

export const securityApi = {
  getFirewallRules: () => api.get('/security/firewall'),
  getFirewall:      () => api.get('/security/firewall'),
  addFirewallRule:  (data: any) => api.post('/security/firewall', data),
  deleteFirewallRule: (id: string) => api.delete(`/security/firewall/${id}`),
  getSslCerts:      () => api.get('/security/ssl'),
  getSsl:           () => api.get('/security/ssl'),
  addSslCert:       (data: any) => api.post('/security/ssl', data),
};

export const backupApi = {
  create: (type: string, id: string) => api.post(`/backup/${type}/${id}`),
  list:   () => api.get('/backup'),
};

export const aiApi = {
  getConversations: () => api.get('/ai/conversations'),
  createConversation: (title?: string) => api.post('/ai/conversations', { title }),
  deleteConversation: (id: string) => api.delete(`/ai/conversations/${id}`),
  getMessages: (conversationId: string) => api.get(`/ai/conversations/${conversationId}/messages`),
  sendMessage: (conversationId: string, content: string, thinking?: boolean) => api.post(`/ai/conversations/${conversationId}/messages`, { content, thinking }),
  approveAction: (messageId: string, approvalId: string, status: 'approved' | 'rejected') => api.post(`/ai/messages/${messageId}/approve`, { approvalId, status }),
  getMemories: () => api.get('/ai/memories'),
  createMemory: (data: { category: string; title: string; details: string }) => api.post('/ai/memories', data),
  deleteMemory: (id: string) => api.delete(`/ai/memories/${id}`),
  getTasks: () => api.get('/ai/tasks'),
  getLogs: () => api.get('/ai/logs'),
};

export type StoredFileNode = {
  key: string;
  id: string;
  parentId: string | null;
  employeeId: string | null;
  name: string;
  type: 'dir' | 'file';
  mime?: string;
  sizeBytes: number;
  owner: string;
  group: string;
  permission: string;
  modified: string;
  originModule: string;
  isHidden: boolean;
  isSystem: boolean;
};

export type FileSharePayload = {
  id: string;
  fileId: string;
  token: string;
  isActive: boolean;
  url: string;
  createdAt: string;
  updatedAt: string;
  file?: StoredFileNode;
};

export const filesApi = {
  list: (parentId?: string | null, includeHidden = false, employeeScope = false) => api.get<{ data: StoredFileNode[]; context: { parentId: string; isVirtualEmployeeRoot: boolean; rootLabel: string; canShowHidden: boolean } }>('/files', {
    params: { ...(parentId ? { parentId } : {}), ...(includeHidden ? { includeHidden: 'true' } : {}), ...(employeeScope ? { scope: 'employee' } : {}) },
  }),
  createFolder: (name: string, parentId?: string | null, originModule = 'files') => api.post<{ file: StoredFileNode }>('/files/folders', { name, parentId, originModule }),
  upload: (file: Blob, name: string, parentId?: string | null, originModule = 'files') => api.post<{ file: StoredFileNode }>('/files/upload', file, {
    headers: {
      'Content-Type': file.type || 'application/octet-stream',
      'X-File-Name': encodeURIComponent(name),
      ...(parentId ? { 'X-Parent-Id': parentId } : {}),
      'X-Origin-Module': originModule,
    },
    maxContentLength: 50 * 1024 * 1024,
    maxBodyLength: 50 * 1024 * 1024,
  }),
  update: (id: string, name: string) => api.patch<{ file: StoredFileNode }>(`/files/${id}`, { name }),
  updateContent: (id: string, content: Blob) => api.put<{ file: StoredFileNode }>(`/files/${id}/content`, content, {
    headers: { 'Content-Type': content.type || 'application/octet-stream' },
    maxContentLength: 50 * 1024 * 1024,
    maxBodyLength: 50 * 1024 * 1024,
  }),
  remove: (id: string) => api.delete(`/files/${id}`),
  download: (id: string) => api.get<Blob>(`/files/${id}/download`, { responseType: 'blob' }),
  getShare: (id: string) => api.get<{ share: FileSharePayload | null; file?: StoredFileNode }>(`/files/${id}/share`),
  saveShare: (id: string, data: { isActive?: boolean; regenerate?: boolean }) => api.post<{ share: FileSharePayload }>(`/files/${id}/share`, data),
  updateShare: (id: string, data: { isActive?: boolean; regenerate?: boolean }) => api.patch<{ share: FileSharePayload }>(`/files/${id}/share`, data),
  getPublicShare: (token: string) => api.get<{ share: FileSharePayload }>(`/files/share/${encodeURIComponent(token)}`),
  downloadPublicShare: (token: string) => api.get<Blob>(`/files/share/${encodeURIComponent(token)}/download`, { responseType: 'blob' }),
};

export const databaseManagerApi = {
  getConnection: (id: string) => api.get(`/database-manager/connections/${id}`),
  getResources: (id: string) => api.get(`/database-manager/connections/${id}/resources`),
  browseData: (resourceKey: string, params: { page?: number; pageSize?: number; search?: string; sortField?: string; sortOrder?: string; filters?: any }) =>
    api.post(`/database-manager/resources/${encodeURIComponent(resourceKey)}/browse`, params),
  getStructure: (resourceKey: string) => api.get(`/database-manager/resources/${encodeURIComponent(resourceKey)}/structure`),
  createRecord: (resourceKey: string, data: any) => api.post(`/database-manager/resources/${encodeURIComponent(resourceKey)}/records`, data),
  updateRecord: (resourceKey: string, recordId: string | number, data: any) =>
    api.patch(`/database-manager/resources/${encodeURIComponent(resourceKey)}/records/${recordId}`, data),
  deleteRecord: (resourceKey: string, recordId: string | number) =>
    api.delete(`/database-manager/resources/${encodeURIComponent(resourceKey)}/records/${recordId}`),
  bulkDeleteRecords: (resourceKey: string, ids: (string | number)[]) =>
    api.post(`/database-manager/resources/${encodeURIComponent(resourceKey)}/bulk-delete`, { ids }),
  executeQuery: (connectionId: string, query: string, dialect?: string) =>
    api.post('/database-manager/query/execute', { connectionId, query, dialect }),
  explainQuery: (connectionId: string, query: string) =>
    api.post('/database-manager/query/explain', { connectionId, query }),
  getSavedQueries: (connectionId?: string) => api.get('/database-manager/saved-queries', { params: { connectionId } }),
  saveQuery: (data: { connectionId: string; name: string; queryText: string; engine?: string }) =>
    api.post('/database-manager/saved-queries', data),
  deleteSavedQuery: (queryId: string) => api.delete(`/database-manager/saved-queries/${queryId}`),
  getQueryHistory: (connectionId?: string) => api.get('/database-manager/query/history', { params: { connectionId } }),
  exportData: (data: { resourceKey: string; format: string; scope: string }) =>
    api.post('/database-manager/export', data),
  importData: (data: { resourceKey: string; fileData?: any }) =>
    api.post('/database-manager/import', data),
  createTable: (connectionId: string, data: { tableName: string; comment?: string; columns?: any[] }) =>
    api.post(`/database-manager/connections/${connectionId}/tables`, data),
  dropTable: (connectionId: string, tableName: string) =>
    api.delete(`/database-manager/connections/${connectionId}/tables/${encodeURIComponent(tableName)}`),
  alterTable: (connectionId: string, tableName: string, data: { action: 'rename' | 'truncate'; newName?: string }) =>
    api.post(`/database-manager/connections/${connectionId}/tables/${encodeURIComponent(tableName)}/action`, data),
  addColumn: (resourceKey: string, data: any) =>
    api.post(`/database-manager/resources/${encodeURIComponent(resourceKey)}/columns`, data),
  updateColumn: (resourceKey: string, columnName: string, data: any) =>
    api.put(`/database-manager/resources/${encodeURIComponent(resourceKey)}/columns/${encodeURIComponent(columnName)}`, data),
  dropColumn: (resourceKey: string, columnName: string) =>
    api.delete(`/database-manager/resources/${encodeURIComponent(resourceKey)}/columns/${encodeURIComponent(columnName)}`),
  addIndex: (resourceKey: string, data: any) =>
    api.post(`/database-manager/resources/${encodeURIComponent(resourceKey)}/indexes`, data),
  dropIndex: (resourceKey: string, indexName: string) =>
    api.delete(`/database-manager/resources/${encodeURIComponent(resourceKey)}/indexes/${encodeURIComponent(indexName)}`),
};


