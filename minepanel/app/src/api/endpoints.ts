import api from './axios';

export const authApi = {
  login: (email: string, password: string) =>
    api.post('/auth/login', { email, password }),
  getProfile: () => api.get('/auth/profile'),
  updateProfile: (data: { name?: string; email?: string; password?: string }) =>
    api.patch('/auth/profile', data),
};

export const dashboardApi = {
  getStats: () => api.get('/dashboard/stats'),
};

export const usersApi = {
  getAll: () => api.get('/users'),
  getOne: (id: string) => api.get(`/users/${id}`),
  create: (data: any) => api.post('/users', data),
  update: (id: string, data: any) => api.patch(`/users/${id}`, data),
  remove: (id: string) => api.delete(`/users/${id}`),
};

export const filesApi = {
  list: (dirPath: string) => api.get('/files/list', { params: { path: dirPath } }),
  create: (data: {
    parentPath: string;
    name: string;
    type: 'file' | 'directory';
    content?: string;
  }) => api.post('/files/create', data),
  upload: (data: { parentPath: string; name: string; contentBase64: string }) =>
    api.post('/files/upload', data),
  getContent: (filePath: string) =>
    api.get('/files/content', { params: { path: filePath } }),
  saveContent: (filePath: string, content: string) =>
    api.put('/files/content', { path: filePath, content }),
  rename: (oldPath: string, newName: string) =>
    api.post('/files/rename', { path: oldPath, newName }),
  deleteItems: (paths: string[]) => api.post('/files/delete', { paths }),
  copy: (sourcePaths: string[], destinationDir: string) =>
    api.post('/files/copy', { sourcePaths, destinationDir }),
  move: (sourcePaths: string[], destinationDir: string) =>
    api.post('/files/move', { sourcePaths, destinationDir }),
  compress: (paths: string[], destinationDir: string, archiveName?: string) =>
    api.post('/files/compress', { paths, destinationDir, archiveName }),
  extract: (archivePath: string, destinationDir?: string) =>
    api.post('/files/extract', { archivePath, destinationDir }),
  chmod: (targetPath: string, mode: string) =>
    api.post('/files/chmod', { path: targetPath, mode }),
  downloadBlob: async (filePath: string, fileName: string) => {
    const res = await api.get('/files/download', {
      params: { path: filePath },
      responseType: 'blob',
    });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', fileName);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },
};

export const minecraftApi = {
  getStatus: () => api.get('/minecraft/status'),
  start: () => api.post('/minecraft/start'),
  stop: () => api.post('/minecraft/stop'),
  restart: () => api.post('/minecraft/restart'),
  kill: () => api.post('/minecraft/kill'),

  getConsoleLogs: (limit = 200) =>
    api.get('/minecraft/console/logs', { params: { limit } }),
  sendConsoleCommand: (command: string) =>
    api.post('/minecraft/console/command', { command }),

  getConfig: () => api.get('/minecraft/config'),
  updateConfig: (data: Record<string, any>) =>
    api.patch('/minecraft/config', data),
  resetConfig: () => api.post('/minecraft/config/reset'),

  installSoftware: (data: {
    id: string;
    name: string;
    category: 'java' | 'bedrock';
    version: string;
  }) => api.post('/minecraft/software/install', data),

  getPlayers: () => api.get('/minecraft/players'),
  getPlayer: (uuid: string) => api.get(`/minecraft/players/${encodeURIComponent(uuid)}`),
  updatePlayer: (uuid: string, data: Record<string, any>) =>
    api.patch(`/minecraft/players/${encodeURIComponent(uuid)}`, data),
  togglePlayerOp: (uuid: string) =>
    api.post(`/minecraft/players/${encodeURIComponent(uuid)}/op`),
  kickPlayer: (uuid: string, reason?: string) =>
    api.post(`/minecraft/players/${encodeURIComponent(uuid)}/kick`, { reason }),
  executePlayerAction: (
    uuid: string,
    action: 'heal' | 'kill' | 'respawn' | 'tp_spawn',
  ) => api.post(`/minecraft/players/${encodeURIComponent(uuid)}/action`, { action }),
  batchPlayers: (uuids: string[], action: 'op' | 'kick' | 'ban') =>
    api.post('/minecraft/players/batch', { uuids, action }),

  getWhitelist: () => api.get('/minecraft/whitelist'),
  addWhitelist: (name: string) => api.post('/minecraft/whitelist', { name }),
  removeWhitelist: (name: string) =>
    api.delete(`/minecraft/whitelist/${encodeURIComponent(name)}`),

  getBans: () => api.get('/minecraft/bans'),
  banPlayer: (name: string, reason?: string) =>
    api.post('/minecraft/bans', { name, reason }),
  pardonPlayer: (name: string) =>
    api.delete(`/minecraft/bans/${encodeURIComponent(name)}`),

  getPlugins: () => api.get('/minecraft/plugins'),
  installPlugin: (data: {
    id?: string;
    name: string;
    version: string;
    author: string;
    desc?: string;
    imageUrl?: string;
  }) => api.post('/minecraft/plugins/install', data),
  uploadPlugin: (filename: string, contentBase64: string) =>
    api.post('/minecraft/plugins/upload', { filename, contentBase64 }),
  togglePlugin: (key: string, status: boolean) =>
    api.patch(`/minecraft/plugins/${encodeURIComponent(key)}/toggle`, { status }),
  uninstallPlugin: (key: string) =>
    api.delete(`/minecraft/plugins/${encodeURIComponent(key)}`),
  batchPlugins: (
    keys: string[],
    action: 'enable' | 'disable' | 'uninstall',
  ) => api.post('/minecraft/plugins/batch', { keys, action }),
  getPluginConfig: (key: string) =>
    api.get(`/minecraft/plugins/${encodeURIComponent(key)}/config`),
  savePluginConfig: (key: string, content: string) =>
    api.put(`/minecraft/plugins/${encodeURIComponent(key)}/config`, { content }),

  getBackups: () => api.get('/minecraft/backups'),
  createBackup: (type: 'Thủ công' | 'Tự động' = 'Thủ công', filename?: string) =>
    api.post('/minecraft/backups', { type, filename }),
  restoreBackup: (filename: string) =>
    api.post(`/minecraft/backups/${encodeURIComponent(filename)}/restore`),
  deleteBackup: (filename: string) =>
    api.delete(`/minecraft/backups/${encodeURIComponent(filename)}`),
  batchDeleteBackups: (filenames: string[]) =>
    api.post('/minecraft/backups/batch-delete', { filenames }),
  cleanupBackups: (keepLatest = 2) =>
    api.post('/minecraft/backups/cleanup', { keepLatest }),
  downloadBackupBlob: async (filename: string) => {
    const res = await api.get(
      `/minecraft/backups/${encodeURIComponent(filename)}/download`,
      { responseType: 'blob' },
    );
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },
};
