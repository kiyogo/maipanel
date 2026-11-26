// Database utility helpers (extracted to avoid Vite Fast Refresh warning)

export const engineColors: Record<string, string> = {
  MySQL: '#ff9800',
  MariaDB: '#00bcd4',
  PostgreSQL: '#2196f3',
  'SQL Server': '#f44336',
  MongoDB: '#4caf50',
  Redis: '#e91e63',
  Elasticsearch: '#ff5722',
  ClickHouse: '#9c27b0',
  SQLite: '#607d8b'
};

export const getIndexDisplayName = (idxItem: any): string => {
  if (typeof idxItem === 'string') return idxItem;
  if (!idxItem) return 'Index';
  if (idxItem.name) return idxItem.name;
  if (Array.isArray(idxItem.columns)) return `idx (${idxItem.columns.join(', ')})`;
  return 'Index';
};

export const getRowIdentifier = (row: any, fallbackIndex?: number): string | number => {
  if (!row) return fallbackIndex ?? 0;
  if (row.id !== undefined && row.id !== null) return row.id;
  if (row._id !== undefined && row._id !== null) return row._id;
  if (row.order_id !== undefined && row.order_id !== null) return row.order_id;
  if (row.setting_key !== undefined && row.setting_key !== null) return row.setting_key;
  if (row.key_name !== undefined && row.key_name !== null) return row.key_name;
  if (row.key !== undefined && row.key !== null) return row.key;
  const keys = Object.keys(row);
  if (keys.length > 0 && row[keys[0]] !== undefined && row[keys[0]] !== null && typeof row[keys[0]] !== 'object') {
    return row[keys[0]];
  }
  return fallbackIndex ?? 0;
};


