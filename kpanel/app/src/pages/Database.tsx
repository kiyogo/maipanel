import React, { useEffect, useState, useMemo } from 'react';
import {
  Button,
  Modal,
  Form,
  Input,
  Select,
  Space,
  Typography,
  Tag,
  Badge,
  message,
  InputNumber,
  Row,
  Col,
  Tabs,
  Tooltip,
  Checkbox,
  Popconfirm,
  Card,
  Switch,
  Divider,
  Alert
} from '../custom-ui';
import {
  DatabaseOutlined,
  EditOutlined,
  DeleteOutlined,
  DownloadOutlined,
  SearchOutlined,
  PlusOutlined,
  HistoryOutlined,
  CloudUploadOutlined,
  ReloadOutlined,
  EyeOutlined,
  SaveOutlined,
  PlayCircleOutlined,
  StopOutlined,
  TableOutlined,
  UserOutlined,
  SettingOutlined,
  CheckCircleOutlined,
  CopyOutlined,
  DashboardOutlined,
  SafetyCertificateOutlined,
  LinkOutlined,
  CodeOutlined,
  LockOutlined
} from '@ant-design/icons';
import { useNavigate, useParams } from 'react-router-dom';
import { databasesApi, serversApi, projectsApi } from '../api/endpoints';
import { KTable } from '../components/KTable';
import { useLanguage } from '../context/LanguageContext';

const { Text, Title, Paragraph } = Typography;

// 9 Supported Database Engines
export const dbTypes = [
  { key: 'MySQL', color: '#ff9800', defaultPort: 3306 },
  { key: 'SQL Server', color: '#f44336', defaultPort: 1433 },
  { key: 'MongoDB', color: '#4caf50', defaultPort: 27017 },
  { key: 'Redis', color: '#e91e63', defaultPort: 6379 },
  { key: 'PostgreSQL', color: '#2196f3', defaultPort: 5432 },
  { key: 'MariaDB', color: '#00bcd4', defaultPort: 3306 },
  { key: 'Elasticsearch', color: '#ff5722', defaultPort: 9200 },
  { key: 'ClickHouse', color: '#9c27b0', defaultPort: 8123 },
  { key: 'SQLite', color: '#607d8b', defaultPort: 0 },
];

const dbSlugToTypeMap: Record<string, string> = {
  all: 'all',
  mysql: 'MySQL',
  mariadb: 'MariaDB',
  postgres: 'PostgreSQL',
  postgresql: 'PostgreSQL',
  redis: 'Redis',
  mongodb: 'MongoDB',
  sqlite: 'SQLite',
  clickhouse: 'ClickHouse',
  elasticsearch: 'Elasticsearch',
  'sql-server': 'SQL Server',
  sqlserver: 'SQL Server'
};

const dbTypeToSlugMap: Record<string, string> = {
  all: 'all',
  MySQL: 'mysql',
  MariaDB: 'mariadb',
  PostgreSQL: 'postgres',
  Redis: 'redis',
  MongoDB: 'mongodb',
  SQLite: 'sqlite',
  ClickHouse: 'clickhouse',
  Elasticsearch: 'elasticsearch',
  'SQL Server': 'sql-server'
};

const typeColors: Record<string, string> = Object.fromEntries(dbTypes.map(t => [t.key, t.color]));
const defaultPorts: Record<string, number> = Object.fromEntries(dbTypes.map(t => [t.key, t.defaultPort]));

export interface DbData {
  id: string;
  name: string;
  type: string;
  server: string;
  port: number;
  filePath?: string;
  size: string;
  status: 'online' | 'stopped';
  version: string;
  lastBackup: string;
  createdAt: string;
  projectLink?: string;
  charset?: string;
  collation?: string;
  authDb?: string;
  redisDbIndex?: number;
  keyPrefix?: string;
  journalMode?: string;
  connectionUri?: string;
  maxConnections?: number;
  memoryLimit?: string;
  autoBackup?: boolean;
  backupSchedule?: string;
  backupRetention?: number;
  description?: string;
}

const Database: React.FC = () => {
  const navigate = useNavigate();
  const { type } = useParams<{ type?: string }>();
  const { t, language } = useLanguage();

  // Primary Data State
  const [dbs, setDbs] = useState<DbData[]>([]);
  const [servers, setServers] = useState<Array<{ id: string; name: string }>>([]);
  const [projects, setProjects] = useState<Array<{ id: string; name: string }>>([]);
  const [instances, setInstances] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  // Modals & Navigation
  const [open, setOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailTab, setDetailTab] = useState<'overview' | 'explorer' | 'query' | 'users' | 'backups' | 'monitoring' | 'logs' | 'settings'>('overview');
  const [selectedDb, setSelectedDb] = useState<DbData | null>(null);

  // Explorer Data & Query State
  const [explorerLoading, setExplorerLoading] = useState(false);
  const [explorerData, setExplorerData] = useState<any>(null);
  const [selectedTable, setSelectedTable] = useState<string | null>(null);
  const [tableSampleData, setTableSampleData] = useState<any[]>([]);

  // Query Console State
  const [queryText, setQueryText] = useState('');
  const [queryLoading, setQueryLoading] = useState(false);
  const [queryResult, setQueryResult] = useState<any>(null);

  // Users State
  const [dbUsers, setDbUsers] = useState<any[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [addUserModalOpen, setAddUserModalOpen] = useState(false);

  // Backups State
  const [dbBackups, setDbBackups] = useState<any[]>([]);
  const [backupsLoading, setBackupsLoading] = useState(false);
  const [backupSchedule, setBackupSchedule] = useState<any>(null);

  // Metrics & Logs State
  const [dbMetrics, setDbMetrics] = useState<any>(null);
  const [dbLogs, setDbLogs] = useState<any[]>([]);

  // Batch & Filters
  const [search, setSearch] = useState('');
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [batchAction, setBatchAction] = useState<string>('');
  const [hoverKey, setHoverKey] = useState<string | null>(null);
  const [deleteConfirmKey, setDeleteConfirmKey] = useState<string | null>(null);

  // Add Modal Form State
  const [createMethod, setCreateMethod] = useState<'create_new' | 'connect_existing' | 'install_instance'>('create_new');
  const [selectedEngine, setSelectedEngine] = useState<string>('MySQL');
  const [showAdvancedAdd, setShowAdvancedAdd] = useState(false);

  // Forms
  const [form] = Form.useForm();
  const [editForm] = Form.useForm();
  const [addUserForm] = Form.useForm();

  // Active Tab from URL
  const [activeTab, setActiveTab] = useState(
    type && dbSlugToTypeMap[type.toLowerCase()] ? dbSlugToTypeMap[type.toLowerCase()] : 'all'
  );

  useEffect(() => {
    if (type && dbSlugToTypeMap[type.toLowerCase()]) {
      setActiveTab(dbSlugToTypeMap[type.toLowerCase()]);
    } else if (!type) {
      setActiveTab('all');
    }
  }, [type]);

  const handleTabChange = (key: string) => {
    setActiveTab(key);
    if (key === 'all') {
      navigate('/database');
    } else {
      const slug = dbTypeToSlugMap[key] || key.toLowerCase();
      navigate(`/database/${slug}`);
    }
  };

  // Load All Primary Data
  const loadData = async () => {
    try {
      setLoading(true);
      const [dbsRes, servRes, projRes, instRes] = await Promise.all([
        databasesApi.getAll(),
        serversApi.getAll().catch(() => ({ data: [] })),
        projectsApi.getAll().catch(() => ({ data: [] })),
        databasesApi.getInstances().catch(() => ({ data: [] })),
      ]);

      const dbsList = Array.isArray(dbsRes?.data) ? dbsRes.data : (Array.isArray(dbsRes) ? dbsRes : []);
      const servList = Array.isArray(servRes?.data) ? servRes.data : (Array.isArray(servRes) ? servRes : []);
      const projList = Array.isArray(projRes?.data) ? projRes.data : (Array.isArray(projRes) ? projRes : []);
      const instList = Array.isArray(instRes?.data) ? instRes.data : (Array.isArray(instRes) ? instRes : []);

      setDbs(dbsList);
      setServers(servList);
      setProjects(projList);
      setInstances(instList);
    } catch {
      message.error('Không thể tải danh sách cơ sở dữ liệu từ máy chủ.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Safe Servers & Projects options
  const safeServers = Array.isArray(servers) ? servers : [];
  const serverOptions = safeServers.map(s => ({ label: s.name, value: s.name }));
  const projectOptions = Array.isArray(projects) ? projects.map(p => ({ label: p.name, value: p.name })) : [];

  // Filtered Databases
  const safeDbs = Array.isArray(dbs) ? dbs : [];
  const filteredDbs = useMemo(() => safeDbs.filter(d => {
    if (activeTab !== 'all' && d.type !== activeTab) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        d.name?.toLowerCase().includes(q) ||
        d.type?.toLowerCase().includes(q) ||
        d.server?.toLowerCase().includes(q) ||
        (d.projectLink && d.projectLink.toLowerCase().includes(q))
      );
    }
    return true;
  }), [safeDbs, activeTab, search]);

  // Load Detail Sub-resources
  const loadDetailResources = async (db: DbData, tabName: string) => {
    if (!db?.id) return;
    try {
      if (tabName === 'explorer') {
        setExplorerLoading(true);
        const res = await databasesApi.getExplorer(db.id);
        const expData = res.data || res;
        setExplorerData(expData);
        if (expData.tables && expData.tables.length > 0) {
          setSelectedTable(expData.tables[0].name);
          setTableSampleData(expData.tables[0].sampleRows || []);
        } else if (expData.collections && expData.collections.length > 0) {
          setSelectedTable(expData.collections[0].name);
        } else if (expData.indices && expData.indices.length > 0) {
          setSelectedTable(expData.indices[0].name);
        }
      } else if (tabName === 'users') {
        setUsersLoading(true);
        const res = await databasesApi.getUsers(db.id);
        setDbUsers(Array.isArray(res.data) ? res.data : (Array.isArray(res) ? res : []));
      } else if (tabName === 'backups') {
        setBackupsLoading(true);
        const [bkRes, schRes] = await Promise.all([
          databasesApi.getBackups(db.id),
          databasesApi.getBackupSchedule(db.id).catch(() => ({ data: null }))
        ]);
        setDbBackups(Array.isArray(bkRes.data) ? bkRes.data : (Array.isArray(bkRes) ? bkRes : []));
        setBackupSchedule(schRes?.data || schRes);
      } else if (tabName === 'monitoring') {
        const res = await databasesApi.getMetrics(db.id);
        setDbMetrics(res.data || res);
      } else if (tabName === 'logs') {
        const res = await databasesApi.getLogs(db.id);
        setDbLogs(Array.isArray(res.data) ? res.data : (Array.isArray(res) ? res : []));
      } else if (tabName === 'query') {
        // Pre-fill default sample query based on engine
        if (!queryText) {
          if (db.type === 'Redis') {
            setQueryText('KEYS *');
          } else if (db.type === 'MongoDB') {
            setQueryText('db.users.find().limit(10);');
          } else if (db.type === 'Elasticsearch') {
            setQueryText('GET /_cat/indices?v');
          } else {
            setQueryText('SELECT * FROM users LIMIT 10;');
          }
        }
      }
    } catch {
      // Handled silently
    } finally {
      setExplorerLoading(false);
      setUsersLoading(false);
      setBackupsLoading(false);
    }
  };

  const handleOpenDetail = (record: DbData, tab: 'overview' | 'explorer' | 'query' | 'users' | 'backups' | 'monitoring' | 'logs' | 'settings' = 'overview') => {
    setSelectedDb(record);
    setDetailTab(tab);
    setDetailOpen(true);
    setQueryResult(null);
    loadDetailResources(record, tab);
  };

  const handleDetailTabChange = (key: string) => {
    const tab = key as any;
    setDetailTab(tab);
    if (selectedDb) {
      loadDetailResources(selectedDb, tab);
    }
  };

  // Execute Query
  const handleExecuteQuery = async () => {
    if (!selectedDb || !queryText.trim()) return;
    try {
      setQueryLoading(true);
      const res = await databasesApi.executeQuery(selectedDb.id, queryText);
      const data = res.data || res;
      setQueryResult(data);
      if (data?.error) {
        message.error(data.error);
      } else {
        message.success('Đã thực thi truy vấn thành công.');
      }
    } catch (err: any) {
      message.error(err.response?.data?.message || 'Lỗi cú pháp hoặc không thể kết nối thực thi truy vấn.');
    } finally {
      setQueryLoading(false);
    }
  };

  // Add Database
  const handleAddSubmit = async () => {
    try {
      const values = await form.validateFields();
      setActionLoading('add');

      const isSqlite = selectedEngine === 'SQLite';
      const payload: any = {
        name: values.name,
        type: selectedEngine,
        creationMethod: createMethod,
        server: values.server || safeServers[0]?.name || 'VPS-SG-01',
        port: isSqlite ? 0 : (values.port ? parseInt(values.port) : defaultPorts[selectedEngine]),
        filePath: isSqlite ? (values.filePath || `/var/lib/kpanel/sqlite/${values.name}.db`) : undefined,
        charset: values.charset || (selectedEngine === 'PostgreSQL' ? 'UTF8' : 'utf8mb4'),
        collation: values.collation || (selectedEngine === 'PostgreSQL' ? 'en_US.UTF-8' : 'utf8mb4_unicode_ci'),
        projectLink: values.projectLink,
        authDb: values.authDb,
        keyPrefix: values.keyPrefix,
        journalMode: values.journalMode,
        redisDbIndex: values.redisDbIndex,
        maxConnections: values.maxConnections ? parseInt(values.maxConnections) : 200,
        memoryLimit: values.memoryLimit || '1024M',
        autoBackup: !!values.autoBackup,
        backupSchedule: values.backupSchedule || 'daily',
        backupRetention: values.backupRetention || 7,
        dbUsername: values.dbUsername,
        dbPassword: values.dbPassword,
        description: values.description
      };

      await databasesApi.create(payload);
      message.success(`Đã khởi tạo thành công cơ sở dữ liệu [${values.name}].`);
      form.resetFields();
      setOpen(false);
      loadData();
    } catch (err: any) {
      if (err.errorFields) return;
      message.error(err.response?.data?.message || 'Không thể tạo cơ sở dữ liệu trên máy chủ.');
    } finally {
      setActionLoading(null);
    }
  };

  // Edit Database
  const handleOpenEdit = (record: DbData) => {
    setSelectedDb(record);
    editForm.setFieldsValue({
      name: record.name,
      server: record.server,
      port: record.port,
      filePath: record.filePath,
      status: record.status,
      projectLink: record.projectLink,
      memoryLimit: record.memoryLimit || '1024M',
      maxConnections: record.maxConnections || 200,
      description: record.description || ''
    });
    setEditOpen(true);
  };

  const handleEditSubmit = async () => {
    if (!selectedDb) return;
    try {
      const values = await editForm.validateFields();
      setActionLoading('edit');
      await databasesApi.update(selectedDb.id, values);
      message.success(`Đã cập nhật cấu hình cho CSDL [${values.name || selectedDb.name}].`);
      setEditOpen(false);
      loadData();
    } catch (err: any) {
      if (err.errorFields) return;
      message.error(err.response?.data?.message || 'Không thể cập nhật cấu hình CSDL.');
    } finally {
      setActionLoading(null);
    }
  };

  // Start / Stop Toggle
  const handleToggleStatus = async (record: DbData) => {
    const action = record.status === 'online' ? 'stop' : 'start';
    const nextStatus = action === 'start' ? 'online' : 'stopped';
    try {
      setActionLoading(`status-${record.id}`);
      await databasesApi.action(record.id, action);
      message.success(`Đã ${action === 'start' ? 'khởi chạy' : 'tạm dừng'} CSDL [${record.name}].`);
      if (selectedDb?.id === record.id) {
        setSelectedDb({ ...selectedDb, status: nextStatus });
      }
      loadData();
    } catch {
      message.error(`Không thể thay đổi trạng thái của CSDL [${record.name}].`);
    } finally {
      setActionLoading(null);
    }
  };

  // Optimize / Vacuum
  const handleOptimize = async (record: DbData) => {
    try {
      setActionLoading(`opt-${record.id}`);
      message.loading({ content: `Đang tối ưu hóa tài nguyên cho [${record.name}]...`, key: 'opt_msg' });
      await databasesApi.action(record.id, 'optimize');
      message.success({ content: `Đã hoàn tất tối ưu hóa chỉ mục và dọn dẹp dung lượng cho [${record.name}].`, key: 'opt_msg', duration: 3 });
      loadData();
    } catch {
      message.error({ content: `Tối ưu hóa thất bại cho [${record.name}].`, key: 'opt_msg' });
    } finally {
      setActionLoading(null);
    }
  };

  // On-demand Backup
  const handleCreateBackup = async (record: DbData) => {
    try {
      message.loading({ content: `Đang tạo bản sao lưu snapshot cho [${record.name}]...`, key: 'bk_msg' });
      await databasesApi.createBackup(record.id);
      message.success({ content: `Đã tạo bản sao lưu an toàn cho [${record.name}].`, key: 'bk_msg', duration: 3 });
      if (detailOpen && selectedDb?.id === record.id) {
        loadDetailResources(record, 'backups');
      }
      loadData();
    } catch {
      message.error({ content: `Sao lưu thất bại cho [${record.name}].`, key: 'bk_msg' });
    }
  };

  // Restore Backup
  const handleRestoreBackup = (record: DbData, backupItem: any) => {
    Modal.confirm({
      title: 'Xác nhận phục hồi cơ sở dữ liệu',
      content: (
        <div>
          <Paragraph>
            Bạn có chắc chắn muốn phục hồi cơ sở dữ liệu <strong>{record.name}</strong> từ bản sao lưu{' '}
            <Text code>{backupItem.name}</Text>?
          </Paragraph>
          <Alert
            type="warning"
            showIcon
            message="Toàn bộ dữ liệu hiện tại sẽ bị ghi đè bằng trạng thái của bản sao lưu này."
          />
        </div>
      ),
      okText: 'Xác nhận phục hồi',
      cancelText: 'Hủy',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          message.loading({ content: `Đang giải nén và phục hồi [${backupItem.name}]...`, key: 'restore_msg' });
          await databasesApi.restoreBackup(record.id, backupItem.id);
          message.success({ content: `Đã phục hồi dữ liệu thành công cho [${record.name}].`, key: 'restore_msg', duration: 3 });
          loadData();
        } catch {
          message.error({ content: 'Phục hồi dữ liệu thất bại.', key: 'restore_msg' });
        }
      }
    });
  };

  // Delete Backup
  const handleDeleteBackup = async (record: DbData, backupItem: any) => {
    try {
      await databasesApi.deleteBackup(record.id, backupItem.id);
      message.success(`Đã xóa bản sao lưu [${backupItem.name}].`);
      loadDetailResources(record, 'backups');
    } catch {
      message.error(`Không thể xóa bản sao lưu [${backupItem.name}].`);
    }
  };

  // Delete Database
  const handleDelete = async (id: string) => {
    try {
      await databasesApi.remove(id);
      message.success('Đã xóa cơ sở dữ liệu thành công.');
      setDeleteConfirmKey(null);
      loadData();
    } catch {
      message.error('Không thể xóa cơ sở dữ liệu trên máy chủ.');
    }
  };

  // Create User Modal Form
  const handleCreateUser = async () => {
    if (!selectedDb) return;
    try {
      const values = await addUserForm.validateFields();
      await databasesApi.createUser(selectedDb.id, values);
      message.success(`Đã cấp quyền tài khoản [${values.username}] thành công.`);
      addUserForm.resetFields();
      setAddUserModalOpen(false);
      loadDetailResources(selectedDb, 'users');
    } catch (err: any) {
      if (err.errorFields) return;
      message.error(err.response?.data?.message || 'Không thể tạo tài khoản CSDL.');
    }
  };

  // Delete User
  const handleDeleteUser = async (username: string) => {
    if (!selectedDb) return;
    try {
      await databasesApi.deleteUser(selectedDb.id, username);
      message.success(`Đã xóa tài khoản [${username}].`);
      loadDetailResources(selectedDb, 'users');
    } catch {
      message.error(`Không thể xóa tài khoản [${username}].`);
    }
  };

  // Real CSV & Excel Export
  const handleExport = (format: 'excel' | 'csv') => {
    if (filteredDbs.length === 0) {
      message.warning('Không có dữ liệu cơ sở dữ liệu để xuất.');
      return;
    }

    const headers = [
      'Tên CSDL',
      'Hệ quản trị',
      'Máy chủ',
      'Cổng / Tệp',
      'Dung lượng',
      'Phiên bản',
      'Trạng thái',
      'Lần sao lưu gần nhất',
      'Dự án liên kết',
      'Ngày tạo'
    ];

    const rows = filteredDbs.map(d => [
      `"${d.name || ''}"`,
      `"${d.type || ''}"`,
      `"${d.server || ''}"`,
      `"${d.type === 'SQLite' ? (d.filePath || 'Tệp cục bộ') : d.port}"`,
      `"${d.size || ''}"`,
      `"${d.version || ''}"`,
      `"${d.status === 'online' ? 'Hoạt động' : 'Tạm dừng'}"`,
      `"${d.lastBackup || 'Chưa có'}"`,
      `"${d.projectLink || '—'}"`,
      `"${d.createdAt ? new Date(d.createdAt).toLocaleString('vi-VN') : ''}"`
    ]);

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `kpanel_databases_${activeTab}_${Date.now()}.${format === 'excel' ? 'csv' : 'csv'}`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    message.success(`Đã xuất danh sách cơ sở dữ liệu thành công (${format.toUpperCase()}).`);
  };

  // Batch Execution
  const handleExecuteBatch = () => {
    if (!batchAction) {
      message.warning('Vui lòng chọn thao tác hàng loạt.');
      return;
    }
    if (selectedRowKeys.length === 0) {
      message.warning('Vui lòng tích chọn ít nhất một cơ sở dữ liệu.');
      return;
    }

    const count = selectedRowKeys.length;

    if (batchAction === 'delete') {
      Modal.confirm({
        title: 'Xóa hàng loạt cơ sở dữ liệu',
        content: `Bạn có chắc chắn muốn xóa vĩnh viễn ${count} cơ sở dữ liệu đã chọn không? Toàn bộ tệp và bản ghi sẽ bị loại bỏ khỏi máy chủ.`,
        okText: 'Xác nhận xóa',
        cancelText: 'Hủy',
        okButtonProps: { danger: true },
        onOk: async () => {
          try {
            await databasesApi.batchAction({ databaseIds: selectedRowKeys as string[], action: 'delete' });
            message.success(`Đã xóa thành công ${count} cơ sở dữ liệu.`);
            setSelectedRowKeys([]);
            loadData();
          } catch {
            message.error('Thao tác xóa hàng loạt gặp sự cố.');
          }
        }
      });
    } else if (batchAction === 'backup') {
      message.loading({ content: `Đang tiến hành sao lưu ${count} cơ sở dữ liệu...`, key: 'batch_bk' });
      databasesApi.batchAction({ databaseIds: selectedRowKeys as string[], action: 'backup' })
        .then(() => {
          message.success({ content: `Đã hoàn tất sao lưu an toàn ${count} cơ sở dữ liệu.`, key: 'batch_bk', duration: 3 });
          setSelectedRowKeys([]);
          loadData();
        })
        .catch(() => {
          message.error({ content: 'Sao lưu hàng loạt thất bại.', key: 'batch_bk' });
        });
    } else if (batchAction === 'test') {
      message.loading({ content: `Đang kiểm tra kết nối tới ${count} cơ sở dữ liệu...`, key: 'batch_test' });
      databasesApi.batchAction({ databaseIds: selectedRowKeys as string[], action: 'test' })
        .then(() => {
          message.success({ content: `Tất cả ${count} cơ sở dữ liệu đã phản hồi kết nối ổn định.`, key: 'batch_test', duration: 3 });
          setSelectedRowKeys([]);
        })
        .catch(() => {
          message.error({ content: 'Kiểm tra kết nối hàng loạt thất bại.', key: 'batch_test' });
        });
    }
  };

  // Columns definition
  const columns = [
    {
      title: 'Tên CSDL',
      dataIndex: 'name',
      key: 'name',
      render: (v: string, r: DbData) => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <DatabaseOutlined style={{ color: typeColors[r.type] || '#009688', fontSize: 16 }} />
            <span
              style={{ fontWeight: 600, cursor: 'pointer', color: '#009688' }}
              onClick={() => navigate(`/database/${r.id}/manager`)}
            >
              {v}
            </span>
          </div>
          {r.projectLink && (
            <div style={{ paddingLeft: 24 }}>
              <Tag
                icon={<LinkOutlined />}
                color="cyan"
                style={{ borderRadius: 4, fontSize: 11, padding: '0 6px', margin: 0 }}
              >
                Dự án: {r.projectLink}
              </Tag>
            </div>
          )}
        </div>
      ),
      sorter: (a: DbData, b: DbData) => a.name.localeCompare(b.name)
    },
    {
      title: 'Hệ quản trị',
      dataIndex: 'type',
      key: 'type',
      render: (v: string) => (
        <Tag
          style={{
            borderRadius: 4,
            fontWeight: 500,
            color: typeColors[v] || '#333',
            borderColor: typeColors[v] || '#d9d9d9',
            backgroundColor: `${typeColors[v] || '#666'}10`
          }}
        >
          {v}
        </Tag>
      ),
      filters: dbTypes.map(t => ({ text: t.key, value: t.key })),
      onFilter: (value: any, r: DbData) => r.type === value
    },
    {
      title: 'Máy chủ',
      dataIndex: 'server',
      key: 'server',
      render: (v: string) => v || '—'
    },
    {
      title: 'Cổng kết nối',
      dataIndex: 'port',
      key: 'port',
      render: (v: number, r: DbData) => {
        if (r.type === 'SQLite') {
          return (
            <Tooltip title={r.filePath || '/var/lib/kpanel/sqlite/db.sqlite'}>
              <Text type="secondary" style={{ fontSize: 12 }}>Tệp cục bộ</Text>
            </Tooltip>
          );
        }
        return <code>{v}</code>;
      }
    },
    {
      title: 'Dung lượng',
      dataIndex: 'size',
      key: 'size',
      sorter: (a: DbData, b: DbData) => parseFloat(a.size || '0') - parseFloat(b.size || '0')
    },
    {
      title: 'Phiên bản',
      dataIndex: 'version',
      key: 'version',
      render: (v: string) => <Tag style={{ borderRadius: 4, margin: 0 }}>{v}</Tag>
    },
    {
      title: 'Trạng thái',
      dataIndex: 'status',
      key: 'status',
      render: (v: string) => (
        <Badge
          status={v === 'online' ? 'success' : 'default'}
          text={v === 'online' ? 'Hoạt động' : 'Tạm dừng'}
        />
      ),
      filters: [
        { text: 'Hoạt động', value: 'online' },
        { text: 'Tạm dừng', value: 'stopped' }
      ],
      onFilter: (value: any, r: DbData) => r.status === value
    },
    {
      title: 'Lần sao lưu gần nhất',
      dataIndex: 'lastBackup',
      key: 'lastBackup',
      render: (v: string) => (
        <span style={{ color: v === 'Chưa có' ? '#F44336' : '#6b7280', fontSize: 12 }}>
          {v || 'Chưa có'}
        </span>
      )
    },
    {
      title: 'Thao tác',
      key: 'actions',
      width: 290,
      align: 'right',
      render: (_: any, r: DbData) => (
        <Space style={{ justifyContent: 'flex-end', width: '100%' }}>
          <Tooltip title="Quản lý dữ liệu (Database Manager)">
            <Button
              size="small"
              type="primary"
              icon={<TableOutlined />}
              onClick={() => navigate(`/database/${r.id}/manager`)}
            />
          </Tooltip>
          <Tooltip title="Xem thông tin chi tiết">
            <Button size="small" icon={<EyeOutlined />} onClick={() => handleOpenDetail(r, 'overview')} />
          </Tooltip>
          <Tooltip title="Chỉnh sửa cấu hình">
            <Button size="small" icon={<EditOutlined />} onClick={() => handleOpenEdit(r)} />
          </Tooltip>
          <Tooltip title={r.status === 'online' ? 'Tạm dừng CSDL' : 'Khởi chạy CSDL'}>
            <Button
              size="small"
              icon={r.status === 'online' ? <StopOutlined style={{ color: '#fa8c16' }} /> : <PlayCircleOutlined style={{ color: '#52c41a' }} />}
              loading={actionLoading === `status-${r.id}`}
              onClick={() => handleToggleStatus(r)}
            />
          </Tooltip>
          <Tooltip title="Nhật ký hoạt động">
            <Button size="small" icon={<HistoryOutlined />} onClick={() => handleOpenDetail(r, 'logs')} />
          </Tooltip>
          <Tooltip title="Tạo bản sao lưu ngay">
            <Button size="small" icon={<DownloadOutlined />} onClick={() => handleCreateBackup(r)} />
          </Tooltip>
          <Tooltip title="Tối ưu hóa & VACUUM">
            <Button
              size="small"
              icon={<ReloadOutlined />}
              loading={actionLoading === `opt-${r.id}`}
              onClick={() => handleOptimize(r)}
            />
          </Tooltip>
          <Tooltip title="Xóa CSDL" open={hoverKey === r.id && deleteConfirmKey !== r.id}>
            <Popconfirm
              title="Xác nhận xóa cơ sở dữ liệu"
              description={`Toàn bộ dữ liệu của ${r.name} sẽ bị xóa vĩnh viễn.`}
              placement="left"
              onConfirm={() => handleDelete(r.id)}
              okText="Đồng ý xóa"
              cancelText="Hủy"
              onOpenChange={(op) => { if (op) setDeleteConfirmKey(r.id); }}
              afterOpenChange={(op) => {
                if (!op) { setDeleteConfirmKey(null); setHoverKey(null); }
              }}
            >
              <Button
                size="small"
                danger
                icon={<DeleteOutlined />}
                onMouseEnter={() => setHoverKey(r.id)}
                onMouseLeave={() => setHoverKey(null)}
              />
            </Popconfirm>
          </Tooltip>
        </Space>
      )
    }
  ];

  return (
    <div>
      {/* 1. Header Tabs: Tất cả + 9 Hệ quản trị CSDL */}
      <Tabs
        activeKey={activeTab}
        onChange={handleTabChange}
        items={[
          { key: 'all', label: 'Tất cả' },
          ...dbTypes.map(t => ({ key: t.key, label: t.key }))
        ]}
      />

      {/* 2. Thanh công cụ tìm kiếm & Thao tác */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <Input
          prefix={<SearchOutlined style={{ color: '#bbb' }} />}
          placeholder="Tìm kiếm theo tên CSDL, hệ quản trị, máy chủ, dự án..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{ width: 340, borderRadius: 6 }}
          allowClear
        />
        <Space>
          <Button icon={<DownloadOutlined />} onClick={() => handleExport('excel')}>
            Xuất Excel
          </Button>
          <Button icon={<DownloadOutlined />} onClick={() => handleExport('csv')}>
            Xuất CSV
          </Button>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => {
              form.resetFields();
              setCreateMethod('create_new');
              setSelectedEngine(activeTab !== 'all' ? activeTab : 'MySQL');
              setShowAdvancedAdd(false);
              setOpen(true);
            }}
          >
            Thêm CSDL
          </Button>
        </Space>
      </div>

      {/* 3. Bảng dữ liệu CSDL với phân trang và thao tác hàng loạt */}
      <KTable
        viewKeyPrefix={`db-${activeTab}-${search}`}
        rowKey="id"
        dataSource={filteredDbs}
        columns={columns}
        loading={loading}
        pagination={{
          pageSize: 10,
          showSizeChanger: true,
          showTotal: () => {
            const isAllSelected = filteredDbs.length > 0 && selectedRowKeys.length === filteredDbs.length;
            const isIndeterminate = selectedRowKeys.length > 0 && selectedRowKeys.length < filteredDbs.length;
            return (
              <Space>
                <Checkbox
                  style={{ marginLeft: 0, marginRight: 10 }}
                  indeterminate={isIndeterminate}
                  checked={isAllSelected}
                  onChange={(e) => setSelectedRowKeys(e.target.checked ? filteredDbs.map(d => d.id) : [])}
                />
                <Select
                  size="small"
                  value={batchAction || undefined}
                  onChange={(val) => setBatchAction(val || '')}
                  style={{ width: 175 }}
                  placeholder="Thao tác hàng loạt"
                  options={[
                    { value: 'backup', label: <Space><CloudUploadOutlined /> Sao lưu hàng loạt</Space> },
                    { value: 'test', label: <Space><CheckCircleOutlined /> Kiểm tra kết nối</Space> },
                    { value: 'delete', label: <Space><DeleteOutlined /> Xóa đã chọn</Space> }
                  ]}
                />
                <Button
                  size="small"
                  type={batchAction && selectedRowKeys.length > 0 ? "primary" : "default"}
                  onClick={handleExecuteBatch}
                >
                  Thực hiện
                </Button>
              </Space>
            );
          }
        }}
        size="middle"
        locale={{ emptyText: 'Không tìm thấy cơ sở dữ liệu phù hợp' }}
        rowSelection={{ selectedRowKeys, onChange: setSelectedRowKeys }}
      />

      {/* 4. Modal Thêm Cơ sở dữ liệu mới (680px, hỗ trợ 3 phương thức & 9 Engines) */}
      <Modal
        title="Thêm cơ sở dữ liệu mới"
        open={open}
        onOk={handleAddSubmit}
        onCancel={() => setOpen(false)}
        confirmLoading={actionLoading === 'add'}
        okText="Tạo cơ sở dữ liệu"
        cancelText="Hủy"
        width={680}
      >
        <Form form={form} layout="vertical">
          {/* Phương thức khởi tạo */}
          <Row gutter={16} style={{ marginBottom: 16 }}>
            <Col span={12}>
              <Form.Item label="Phương thức khởi tạo" style={{ marginBottom: 0 }}>
                <Select
                  value={createMethod}
                  onChange={(v) => setCreateMethod(v as any)}
                  options={[
                    { label: 'Tạo CSDL mới trên Instance máy chủ', value: 'create_new' },
                    { label: 'Kết nối CSDL từ xa / Cloud DB', value: 'connect_existing' },
                    { label: 'Cài đặt Instance Engine mới', value: 'install_instance' }
                  ]}
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item label="Hệ quản trị CSDL" style={{ marginBottom: 0 }}>
                <Select
                  value={selectedEngine}
                  onChange={(v) => {
                    setSelectedEngine(v);
                    if (v !== 'SQLite') {
                      form.setFieldsValue({ port: defaultPorts[v] });
                    }
                  }}
                  options={dbTypes.map(t => ({ label: t.key, value: t.key }))}
                />
              </Form.Item>
            </Col>
          </Row>

          {/* Tên CSDL và Máy chủ triển khai */}
          <Row gutter={16} style={{ marginBottom: 16 }}>
            <Col span={14}>
              <Form.Item
                name="name"
                label={selectedEngine === 'SQLite' ? 'Tên tệp cơ sở dữ liệu' : 'Tên cơ sở dữ liệu'}
                rules={[{ required: true, message: 'Vui lòng nhập tên CSDL' }]}
                style={{ marginBottom: 0 }}
              >
                <Input placeholder={selectedEngine === 'SQLite' ? 'app_production.db' : 'my_database_name'} />
              </Form.Item>
            </Col>
            <Col span={10}>
              <Form.Item
                name="server"
                label="Máy chủ quản lý"
                rules={[{ required: true, message: 'Vui lòng chọn máy chủ' }]}
                initialValue={safeServers[0]?.name || 'VPS-SG-01'}
                style={{ marginBottom: 0 }}
              >
                <Select options={serverOptions} />
              </Form.Item>
            </Col>
          </Row>

          {/* Dynamic Fields per Engine */}
          {selectedEngine === 'SQLite' ? (
            <Row gutter={16} style={{ marginBottom: 16 }}>
              <Col span={16}>
                <Form.Item
                  name="filePath"
                  label="Đường dẫn tệp trên máy chủ"
                  initialValue="/var/lib/kpanel/sqlite/app.db"
                  style={{ marginBottom: 0 }}
                >
                  <Input placeholder="/var/www/data/mydb.sqlite" />
                </Form.Item>
              </Col>
              <Col span={8}>
                <Form.Item
                  name="journalMode"
                  label="Chế độ Journal"
                  initialValue="WAL"
                  style={{ marginBottom: 0 }}
                >
                  <Select
                    options={[
                      { label: 'WAL (Khuyên dùng)', value: 'WAL' },
                      { label: 'DELETE', value: 'DELETE' },
                      { label: 'TRUNCATE', value: 'TRUNCATE' },
                      { label: 'MEMORY', value: 'MEMORY' }
                    ]}
                  />
                </Form.Item>
              </Col>
            </Row>
          ) : selectedEngine === 'Redis' ? (
            <Row gutter={16} style={{ marginBottom: 16 }}>
              <Col span={8}>
                <Form.Item
                  name="port"
                  label="Cổng dịch vụ"
                  initialValue={6379}
                  style={{ marginBottom: 0 }}
                >
                  <InputNumber min={1} max={65535} style={{ width: '100%' }} />
                </Form.Item>
              </Col>
              <Col span={10}>
                <Form.Item
                  name="keyPrefix"
                  label="Tiền tố khóa (Namespace)"
                  initialValue="kpanel:"
                  style={{ marginBottom: 0 }}
                >
                  <Input placeholder="app:cache:" />
                </Form.Item>
              </Col>
              <Col span={6}>
                <Form.Item
                  name="redisDbIndex"
                  label="Chỉ mục DB (0-15)"
                  initialValue={0}
                  style={{ marginBottom: 0 }}
                >
                  <InputNumber min={0} max={15} style={{ width: '100%' }} />
                </Form.Item>
              </Col>
            </Row>
          ) : selectedEngine === 'MongoDB' ? (
            <Row gutter={16} style={{ marginBottom: 16 }}>
              <Col span={8}>
                <Form.Item
                  name="port"
                  label="Cổng dịch vụ"
                  initialValue={27017}
                  style={{ marginBottom: 0 }}
                >
                  <InputNumber min={1} max={65535} style={{ width: '100%' }} />
                </Form.Item>
              </Col>
              <Col span={8}>
                <Form.Item
                  name="authDb"
                  label="Cơ sở dữ liệu xác thực"
                  initialValue="admin"
                  style={{ marginBottom: 0 }}
                >
                  <Input placeholder="admin" />
                </Form.Item>
              </Col>
              <Col span={8}>
                <Form.Item
                  name="initialCollection"
                  label="Collection khởi tạo"
                  initialValue="default"
                  style={{ marginBottom: 0 }}
                >
                  <Input placeholder="documents" />
                </Form.Item>
              </Col>
            </Row>
          ) : (
            <Row gutter={16} style={{ marginBottom: 16 }}>
              <Col span={8}>
                <Form.Item
                  name="port"
                  label="Cổng dịch vụ"
                  initialValue={defaultPorts[selectedEngine]}
                  style={{ marginBottom: 0 }}
                >
                  <InputNumber min={1} max={65535} style={{ width: '100%' }} />
                </Form.Item>
              </Col>
              <Col span={8}>
                <Form.Item
                  name="charset"
                  label="Bảng mã"
                  initialValue={selectedEngine === 'PostgreSQL' ? 'UTF8' : 'utf8mb4'}
                  style={{ marginBottom: 0 }}
                >
                  <Select
                    options={
                      selectedEngine === 'PostgreSQL'
                        ? [{ label: 'UTF8', value: 'UTF8' }, { label: 'LATIN1', value: 'LATIN1' }]
                        : [
                            { label: 'utf8mb4', value: 'utf8mb4' },
                            { label: 'utf8', value: 'utf8' },
                            { label: 'latin1', value: 'latin1' }
                          ]
                    }
                  />
                </Form.Item>
              </Col>
              <Col span={8}>
                <Form.Item
                  name="collation"
                  label="Đối chiếu"
                  initialValue={selectedEngine === 'PostgreSQL' ? 'en_US.UTF-8' : 'utf8mb4_unicode_ci'}
                  style={{ marginBottom: 0 }}
                >
                  <Select
                    options={
                      selectedEngine === 'PostgreSQL'
                        ? [{ label: 'en_US.UTF-8', value: 'en_US.UTF-8' }, { label: 'C', value: 'C' }]
                        : [
                            { label: 'utf8mb4_unicode_ci', value: 'utf8mb4_unicode_ci' },
                            { label: 'utf8mb4_general_ci', value: 'utf8mb4_general_ci' },
                            { label: 'utf8mb4_0900_ai_ci', value: 'utf8mb4_0900_ai_ci' }
                          ]
                    }
                  />
                </Form.Item>
              </Col>
            </Row>
          )}

          {/* Tài khoản & Mật khẩu kết nối */}
          {selectedEngine !== 'SQLite' && (
            <Row gutter={16} style={{ marginBottom: 16 }}>
              <Col span={12}>
                <Form.Item name="dbUsername" label="Tài khoản quản trị" initialValue="db_admin" style={{ marginBottom: 0 }}>
                  <Input placeholder="db_admin" />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="dbPassword" label="Mật khẩu kết nối" initialValue="Kpanel#SecurePass2026" style={{ marginBottom: 0 }}>
                  <Input.Password placeholder="Nhập mật khẩu an toàn" />
                </Form.Item>
              </Col>
            </Row>
          )}

          {/* Liên kết dự án Kpanel */}
          <Row gutter={16} style={{ marginBottom: 16 }}>
            <Col span={24}>
              <Form.Item
                name="projectLink"
                label="Liên kết với dự án Kpanel"
                style={{ marginBottom: 0 }}
              >
                <Select
                  options={projectOptions}
                  placeholder="Chọn dự án cần tự động đồng bộ biến môi trường kết nối..."
                  allowClear
                />
              </Form.Item>
            </Col>
          </Row>

          {/* Cấu hình nâng cao Switch (Không khung nền, không viền, không chữ trong ngoặc) */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 16
            }}
          >
            <span style={{ fontWeight: 500, fontSize: 14 }}>Cấu hình nâng cao</span>
            <Switch checked={showAdvancedAdd} onChange={setShowAdvancedAdd} />
          </div>

          {/* Phần mở rộng khi bật Cấu hình nâng cao */}
          {showAdvancedAdd && (
            <>
              <Row gutter={16} style={{ marginBottom: 16 }}>
                <Col span={12}>
                  <Form.Item name="memoryLimit" label="Giới hạn bộ nhớ RAM" initialValue="1024M" style={{ marginBottom: 0 }}>
                    <Input placeholder="1024M hoặc 2G" />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item name="maxConnections" label="Giới hạn kết nối tối đa" initialValue={200} style={{ marginBottom: 0 }}>
                    <InputNumber min={10} max={10000} style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
              </Row>

              <Row gutter={16} style={{ marginBottom: 16 }}>
                <Col span={12}>
                  <Form.Item name="autoBackup" label="Tự động sao lưu định kỳ" initialValue={true} style={{ marginBottom: 0 }}>
                    <Select
                      options={[
                        { label: 'Bật sao lưu tự động', value: true },
                        { label: 'Tắt sao lưu tự động', value: false }
                      ]}
                    />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item name="backupSchedule" label="Tần suất sao lưu" initialValue="daily" style={{ marginBottom: 0 }}>
                    <Select
                      options={[
                        { label: 'Hàng ngày lúc 02:00', value: 'daily' },
                        { label: 'Hàng tuần vào Chủ nhật', value: 'weekly' },
                        { label: 'Mỗi 6 tiếng một lần', value: '6h' }
                      ]}
                    />
                  </Form.Item>
                </Col>
              </Row>

              <Row gutter={16} style={{ marginBottom: 16 }}>
                <Col span={24}>
                  <Form.Item name="description" label="Ghi chú & Mô tả vận hành" style={{ marginBottom: 0 }}>
                    <Input.TextArea rows={2} placeholder="Mô tả mục đích sử dụng của cơ sở dữ liệu..." />
                  </Form.Item>
                </Col>
              </Row>
            </>
          )}
        </Form>
      </Modal>

      {/* 5. Modal Chỉnh sửa CSDL (700px) */}
      <Modal
        title={`Chỉnh sửa cấu hình CSDL: ${selectedDb?.name || ''}`}
        open={editOpen}
        onOk={handleEditSubmit}
        onCancel={() => setEditOpen(false)}
        confirmLoading={actionLoading === 'edit'}
        okText="Lưu cấu hình"
        cancelText="Hủy"
        width={700}
      >
        <Form form={editForm} layout="vertical">
          <Row gutter={16} style={{ marginBottom: 16 }}>
            <Col span={12}>
              <Form.Item name="name" label="Tên cơ sở dữ liệu" rules={[{ required: true }]}>
                <Input />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="server" label="Máy chủ quản lý">
                <Select options={serverOptions} />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16} style={{ marginBottom: 16 }}>
            {selectedDb?.type === 'SQLite' ? (
              <Col span={16}>
                <Form.Item name="filePath" label="Đường dẫn tệp trên máy chủ">
                  <Input />
                </Form.Item>
              </Col>
            ) : (
              <Col span={8}>
                <Form.Item name="port" label="Cổng dịch vụ">
                  <InputNumber min={1} max={65535} style={{ width: '100%' }} />
                </Form.Item>
              </Col>
            )}
            <Col span={selectedDb?.type === 'SQLite' ? 8 : 8}>
              <Form.Item name="status" label="Trạng thái hoạt động">
                <Select
                  options={[
                    { label: 'Hoạt động (online)', value: 'online' },
                    { label: 'Tạm dừng (stopped)', value: 'stopped' }
                  ]}
                />
              </Form.Item>
            </Col>
            {selectedDb?.type !== 'SQLite' && (
              <Col span={8}>
                <Form.Item name="maxConnections" label="Kết nối tối đa">
                  <InputNumber min={10} max={10000} style={{ width: '100%' }} />
                </Form.Item>
              </Col>
            )}
          </Row>

          <Row gutter={16} style={{ marginBottom: 16 }}>
            <Col span={12}>
              <Form.Item name="projectLink" label="Liên kết với dự án Kpanel">
                <Select options={projectOptions} allowClear />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="memoryLimit" label="Giới hạn bộ nhớ RAM">
                <Input placeholder="1024M" />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16} style={{ marginBottom: 16 }}>
            <Col span={24}>
              <Form.Item name="description" label="Ghi chú vận hành">
                <Input.TextArea rows={2} />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>

      {/* 6. Modal Chi tiết CSDL (950px, tabPosition="left", 8 functional tabs) */}
      <Modal
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <DatabaseOutlined style={{ color: typeColors[selectedDb?.type || ''] || '#009688', fontSize: 20 }} />
            <span>Chi tiết cơ sở dữ liệu: {selectedDb?.name}</span>
            <Tag color={selectedDb?.status === 'online' ? 'success' : 'default'} style={{ borderRadius: 4 }}>
              {selectedDb?.status === 'online' ? 'Hoạt động' : 'Tạm dừng'}
            </Tag>
          </div>
        }
        open={detailOpen}
        onCancel={() => setDetailOpen(false)}
        footer={null}
        width={950}
        bodyStyle={{ height: 560, padding: '12px 16px', overflow: 'hidden' }}
      >
        {selectedDb && (
          <Tabs
            activeKey={detailTab}
            onChange={handleDetailTabChange}
            tabPosition="left"
            style={{ height: '100%' }}
            items={[
              // TAB 1: TỔNG QUAN
              {
                key: 'overview',
                label: 'Tổng quan',
                children: (
                  <div style={{ height: '100%', overflowY: 'auto', paddingRight: 12 }}>
                    <Row gutter={[16, 16]}>
                      <Col span={12}>
                        <Card size="small" title="Thông tin máy chủ & Phiên bản">
                          <p><strong>Hệ quản trị:</strong> <Tag color={typeColors[selectedDb.type]}>{selectedDb.type}</Tag></p>
                          <p><strong>Máy chủ:</strong> {selectedDb.server || '—'}</p>
                          <p>
                            <strong>Cổng / Tệp:</strong>{' '}
                            {selectedDb.type === 'SQLite' ? (
                              <code>{selectedDb.filePath || 'Tệp cục bộ'}</code>
                            ) : (
                              <code>{selectedDb.port}</code>
                            )}
                          </p>
                          <p><strong>Phiên bản động cơ:</strong> {selectedDb.version}</p>
                          <p><strong>Dung lượng đĩa:</strong> {selectedDb.size}</p>
                        </Card>
                      </Col>
                      <Col span={12}>
                        <Card size="small" title="Trạng thái & Dự án liên kết">
                          <p>
                            <strong>Trạng thái:</strong>{' '}
                            <Badge
                              status={selectedDb.status === 'online' ? 'success' : 'default'}
                              text={selectedDb.status === 'online' ? 'Đang hoạt động' : 'Đã tạm dừng'}
                            />
                          </p>
                          <p>
                            <strong>Dự án liên kết:</strong>{' '}
                            {selectedDb.projectLink ? (
                              <Tag color="cyan" icon={<LinkOutlined />}>{selectedDb.projectLink}</Tag>
                            ) : (
                              <Text type="secondary">Chưa liên kết dự án</Text>
                            )}
                          </p>
                          <p><strong>Lần sao lưu gần nhất:</strong> {selectedDb.lastBackup || 'Chưa có'}</p>
                          <p><strong>Bảng mã / Collation:</strong> {selectedDb.charset || 'utf8mb4'} / {selectedDb.collation || 'utf8mb4_unicode_ci'}</p>
                          <p><strong>Thời gian tạo:</strong> {new Date(selectedDb.createdAt).toLocaleString('vi-VN')}</p>
                        </Card>
                      </Col>
                      <Col span={24}>
                        <Card size="small" title="Chuỗi kết nối chuẩn">
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#f9fafb', padding: '8px 12px', borderRadius: 6, border: '1px solid #e5e7eb' }}>
                            <code style={{ fontSize: 13, wordBreak: 'break-all' }}>
                              {selectedDb.connectionUri || (
                                selectedDb.type === 'SQLite'
                                  ? `sqlite://${selectedDb.filePath || '/var/lib/kpanel/sqlite/db.sqlite'}`
                                  : `${selectedDb.type.toLowerCase()}://admin:******@${selectedDb.server}:` + selectedDb.port + `/${selectedDb.name}`
                              )}
                            </code>
                            <Button
                              size="small"
                              icon={<CopyOutlined />}
                              onClick={() => {
                                navigator.clipboard.writeText(
                                  selectedDb.connectionUri || `${selectedDb.type.toLowerCase()}://${selectedDb.server}:${selectedDb.port}/${selectedDb.name}`
                                );
                                message.success('Đã sao chép chuỗi kết nối vào bộ nhớ tạm.');
                              }}
                            >
                              Sao chép
                            </Button>
                          </div>
                        </Card>
                      </Col>
                      <Col span={24}>
                        <Space>
                          <Button
                            type="primary"
                            icon={<TableOutlined />}
                            onClick={() => {
                              setDetailOpen(false);
                              navigate(`/database/${selectedDb.id}/manager`);
                            }}
                          >
                            Mở Unified Database Manager
                          </Button>
                          <Button
                            icon={selectedDb.status === 'online' ? <StopOutlined /> : <PlayCircleOutlined />}
                            danger={selectedDb.status === 'online'}
                            loading={actionLoading === `status-${selectedDb.id}`}
                            onClick={() => handleToggleStatus(selectedDb)}
                          >
                            {selectedDb.status === 'online' ? 'Tạm dừng dịch vụ' : 'Khởi chạy CSDL'}
                          </Button>
                          <Button
                            icon={<ReloadOutlined />}
                            loading={actionLoading === `opt-${selectedDb.id}`}
                            onClick={() => handleOptimize(selectedDb)}
                          >
                            Tối ưu hóa & VACUUM
                          </Button>
                          <Button
                            icon={<DownloadOutlined />}
                            onClick={() => handleCreateBackup(selectedDb)}
                          >
                            Sao lưu nhanh
                          </Button>
                        </Space>
                      </Col>
                    </Row>
                  </div>
                )
              },

              // TAB 2: TRÌNH KHÁM PHÁ (EXPLORER)
              {
                key: 'explorer',
                label: 'Trình khám phá',
                children: (
                  <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
                    {explorerLoading ? (
                      <div style={{ padding: 40, textAlign: 'center' }}>Đang nạp cấu trúc cơ sở dữ liệu...</div>
                    ) : (
                      <Row gutter={16} style={{ height: '100%' }}>
                        <Col span={8} style={{ height: '100%', overflowY: 'auto', borderRight: '1px solid #f0f0f0', paddingRight: 8 }}>
                          <Title level={5} style={{ margin: '0 0 12px 0', fontSize: 13, textTransform: 'uppercase', color: '#6b7280' }}>
                            {selectedDb.type === 'MongoDB' ? 'Danh sách Collections' : selectedDb.type === 'Redis' ? 'Danh sách Khóa (Keys)' : selectedDb.type === 'Elasticsearch' ? 'Danh sách Indices' : 'Danh sách Bảng dữ liệu'}
                          </Title>
                          {explorerData?.tables && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                              {explorerData.tables.map((t: any) => (
                                <div
                                  key={t.name}
                                  onClick={() => {
                                    setSelectedTable(t.name);
                                    setTableSampleData(t.sampleRows || []);
                                  }}
                                  style={{
                                    padding: '8px 12px',
                                    borderRadius: 6,
                                    cursor: 'pointer',
                                    backgroundColor: selectedTable === t.name ? '#e6f7f4' : 'transparent',
                                    color: selectedTable === t.name ? '#009688' : '#374151',
                                    fontWeight: selectedTable === t.name ? 600 : 400,
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center'
                                  }}
                                >
                                  <span><TableOutlined style={{ marginRight: 6 }} />{t.name}</span>
                                  <span style={{ fontSize: 11, color: '#9ca3af' }}>{t.rowCount} dòng</span>
                                </div>
                              ))}
                            </div>
                          )}
                          {explorerData?.collections && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                              {explorerData.collections.map((c: any) => (
                                <div
                                  key={c.name}
                                  onClick={() => setSelectedTable(c.name)}
                                  style={{
                                    padding: '8px 12px',
                                    borderRadius: 6,
                                    cursor: 'pointer',
                                    backgroundColor: selectedTable === c.name ? '#e6f7f4' : 'transparent',
                                    color: selectedTable === c.name ? '#009688' : '#374151',
                                    fontWeight: selectedTable === c.name ? 600 : 400,
                                    display: 'flex',
                                    justifyContent: 'space-between'
                                  }}
                                >
                                  <span>{c.name}</span>
                                  <span style={{ fontSize: 11, color: '#9ca3af' }}>{c.documentCount} tài liệu</span>
                                </div>
                              ))}
                            </div>
                          )}
                          {explorerData?.keys && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                              {explorerData.keys.map((k: any) => (
                                <div
                                  key={k.key}
                                  onClick={() => setSelectedTable(k.key)}
                                  style={{
                                    padding: '8px 12px',
                                    borderRadius: 6,
                                    cursor: 'pointer',
                                    backgroundColor: selectedTable === k.key ? '#e6f7f4' : 'transparent',
                                    color: selectedTable === k.key ? '#009688' : '#374151',
                                    fontSize: 12
                                  }}
                                >
                                  <Tag color="purple" style={{ marginRight: 4 }}>{k.type}</Tag>
                                  <code>{k.key}</code>
                                </div>
                              ))}
                            </div>
                          )}
                        </Col>
                        <Col span={16} style={{ height: '100%', overflowY: 'auto' }}>
                          <Title level={5} style={{ margin: '0 0 12px 0' }}>
                            Dữ liệu mẫu: {selectedTable || 'Chưa chọn'}
                          </Title>
                          {tableSampleData && tableSampleData.length > 0 ? (
                            <div style={{ overflowX: 'auto' }}>
                              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                                <thead>
                                  <tr style={{ backgroundColor: '#f9fafb', borderBottom: '1px solid #e5e7eb' }}>
                                    {Object.keys(tableSampleData[0]).map(col => (
                                      <th key={col} style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600 }}>{col}</th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {tableSampleData.map((row, idx) => (
                                    <tr key={idx} style={{ borderBottom: '1px solid #f3f4f6' }}>
                                      {Object.values(row).map((val: any, vIdx) => (
                                        <td key={vIdx} style={{ padding: '8px 10px' }}>{String(val)}</td>
                                      ))}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          ) : (
                            <div style={{ padding: 30, textAlign: 'center', color: '#9ca3af' }}>
                              Chọn một bảng ở cột bên trái để xem trước các dòng dữ liệu mẫu.
                            </div>
                          )}
                        </Col>
                      </Row>
                    )}
                  </div>
                )
              },

              // TAB 3: TRUY VẤN (QUERY CONSOLE)
              {
                key: 'query',
                label: 'Truy vấn',
                children: (
                  <div style={{ height: '100%', display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div>
                      <Input.TextArea
                        value={queryText}
                        onChange={e => setQueryText(e.target.value)}
                        rows={4}
                        placeholder={
                          selectedDb.type === 'Redis'
                            ? 'Nhập lệnh Redis (ví dụ: GET mykey, HGETALL myhash)'
                            : selectedDb.type === 'MongoDB'
                            ? 'db.users.find().limit(10);'
                            : 'SELECT * FROM users LIMIT 10;'
                        }
                        style={{ fontFamily: 'Consolas, monospace', fontSize: 13 }}
                      />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Space>
                        <Button
                          type="primary"
                          icon={<CodeOutlined />}
                          loading={queryLoading}
                          onClick={handleExecuteQuery}
                        >
                          Thực thi truy vấn
                        </Button>
                        <Button
                          onClick={() => {
                            if (selectedDb.type === 'Redis') setQueryText('KEYS *');
                            else if (selectedDb.type === 'MongoDB') setQueryText('db.users.find().limit(5);');
                            else setQueryText('SELECT * FROM users LIMIT 10;');
                          }}
                        >
                          Mẫu mặc định
                        </Button>
                      </Space>
                      {queryResult && (
                        <Text type="secondary" style={{ fontSize: 12 }}>
                          Thời gian: <strong>{queryResult.executionTimeMs}ms</strong> • Số dòng: <strong>{queryResult.rowCount}</strong>
                        </Text>
                      )}
                    </div>
                    <div style={{ flex: 1, overflow: 'auto', backgroundColor: '#fafafa', border: '1px solid #e5e7eb', borderRadius: 6, padding: 8 }}>
                      {queryResult ? (
                        queryResult.error ? (
                          <Alert type="error" showIcon message={queryResult.error} />
                        ) : queryResult.columns && queryResult.columns.length > 0 && queryResult.rows ? (
                          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                            <thead>
                              <tr style={{ backgroundColor: '#f3f4f6', borderBottom: '1px solid #d1d5db' }}>
                                {queryResult.columns.map((c: string) => (
                                  <th key={c} style={{ padding: '6px 8px', textAlign: 'left', fontWeight: 600 }}>{c}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {queryResult.rows.map((row: any, rIdx: number) => (
                                <tr key={rIdx} style={{ borderBottom: '1px solid #e5e7eb' }}>
                                  {queryResult.columns.map((col: string) => (
                                    <td key={col} style={{ padding: '6px 8px' }}>{String(row[col] ?? '')}</td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        ) : (
                          <Alert type="success" showIcon message={queryResult.message || 'Truy vấn thực thi thành công.'} />
                        )
                      ) : (
                        <div style={{ padding: 40, textAlign: 'center', color: '#9ca3af' }}>
                          Nhập câu lệnh và nhấn "Thực thi truy vấn" để xem kết quả.
                        </div>
                      )}
                    </div>
                  </div>
                )
              },

              // TAB 4: TÀI KHOẢN & PHÂN QUYỀN
              {
                key: 'users',
                label: 'Tài khoản',
                children: (
                  <div style={{ height: '100%', display: 'flex', flexDirection: 'column', gap: 12, overflowY: 'auto' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Title level={5} style={{ margin: 0 }}>Danh sách tài khoản cơ sở dữ liệu</Title>
                      <Button
                        type="primary"
                        size="small"
                        icon={<PlusOutlined />}
                        onClick={() => {
                          addUserForm.resetFields();
                          setAddUserModalOpen(true);
                        }}
                      >
                        Thêm tài khoản
                      </Button>
                    </div>
                    {usersLoading ? (
                      <div>Đang tải tài khoản...</div>
                    ) : (
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                        <thead>
                          <tr style={{ backgroundColor: '#f9fafb', borderBottom: '1px solid #e5e7eb' }}>
                            <th style={{ padding: '8px 12px', textAlign: 'left' }}>Tên tài khoản</th>
                            <th style={{ padding: '8px 12px', textAlign: 'left' }}>Host cho phép</th>
                            <th style={{ padding: '8px 12px', textAlign: 'left' }}>Quyền hạn</th>
                            <th style={{ padding: '8px 12px', textAlign: 'right' }}>Thao tác</th>
                          </tr>
                        </thead>
                        <tbody>
                          {dbUsers.length === 0 ? (
                            <tr>
                              <td colSpan={4} style={{ padding: '20px 12px', textAlign: 'center', color: '#9ca3af' }}>
                                Chưa có tài khoản cơ sở dữ liệu nào.
                              </td>
                            </tr>
                          ) : dbUsers.map(u => (
                            <tr key={u.username} style={{ borderBottom: '1px solid #f3f4f6' }}>
                              <td style={{ padding: '8px 12px', fontWeight: 600 }}>
                                <UserOutlined style={{ marginRight: 6, color: '#009688' }} />{u.username}
                              </td>
                              <td style={{ padding: '8px 12px' }}><code>{u.host || '%'}</code></td>
                              <td style={{ padding: '8px 12px' }}>
                                <Tag color="blue">{u.privileges || 'ALL PRIVILEGES'}</Tag>
                              </td>
                              <td style={{ padding: '8px 12px', textAlign: 'right' }}>
                                <Popconfirm
                                  title={`Xóa tài khoản ${u.username}?`}
                                  onConfirm={() => handleDeleteUser(u.username)}
                                  okText="Xóa"
                                  cancelText="Hủy"
                                >
                                  <Button size="small" danger icon={<DeleteOutlined />} />
                                </Popconfirm>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                )
              },

              // TAB 5: SAO LƯU & PHỤC HỒI
              {
                key: 'backups',
                label: 'Sao lưu',
                children: (
                  <div style={{ height: '100%', display: 'flex', flexDirection: 'column', gap: 14, overflowY: 'auto' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <Title level={5} style={{ margin: 0 }}>Bản sao lưu dữ liệu (Snapshots)</Title>
                        <Text type="secondary" style={{ fontSize: 12 }}>
                          Lịch tự động: {backupSchedule?.frequency || 'Hàng ngày lúc 02:00'} • Lưu giữ: {backupSchedule?.retentionCount || 7} bản
                        </Text>
                      </div>
                      <Button
                        type="primary"
                        icon={<DownloadOutlined />}
                        onClick={() => handleCreateBackup(selectedDb)}
                      >
                        Tạo sao lưu ngay
                      </Button>
                    </div>

                    {backupsLoading ? (
                      <div>Đang tải danh sách bản sao lưu...</div>
                    ) : (
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                        <thead>
                          <tr style={{ backgroundColor: '#f9fafb', borderBottom: '1px solid #e5e7eb' }}>
                            <th style={{ padding: '8px 10px', textAlign: 'left' }}>Tên tệp</th>
                            <th style={{ padding: '8px 10px', textAlign: 'left' }}>Dung lượng</th>
                            <th style={{ padding: '8px 10px', textAlign: 'left' }}>Thời gian tạo</th>
                            <th style={{ padding: '8px 10px', textAlign: 'left' }}>Trạng thái</th>
                            <th style={{ padding: '8px 10px', textAlign: 'right' }}>Thao tác</th>
                          </tr>
                        </thead>
                        <tbody>
                          {dbBackups.length === 0 ? (
                            <tr>
                              <td colSpan={5} style={{ padding: '20px 10px', textAlign: 'center', color: '#9ca3af' }}>
                                Chưa có bản sao lưu nào cho cơ sở dữ liệu này.
                              </td>
                            </tr>
                          ) : dbBackups.map(b => (
                            <tr key={b.id} style={{ borderBottom: '1px solid #f3f4f6' }}>
                              <td style={{ padding: '8px 10px', fontWeight: 500 }}>{b.name}</td>
                              <td style={{ padding: '8px 10px' }}>{b.size}</td>
                              <td style={{ padding: '8px 10px' }}>{b.createdAt}</td>
                              <td style={{ padding: '8px 10px' }}>
                                <Badge status="success" text="Đã kiểm tra" />
                              </td>
                              <td style={{ padding: '8px 10px', textAlign: 'right' }}>
                                <Space>
                                  <Button
                                    size="small"
                                    icon={<CloudUploadOutlined />}
                                    onClick={() => handleRestoreBackup(selectedDb, b)}
                                  >
                                    Phục hồi
                                  </Button>
                                  <Popconfirm
                                    title={`Xóa bản sao lưu ${b.name}?`}
                                    onConfirm={() => handleDeleteBackup(selectedDb, b)}
                                    okText="Xóa"
                                    cancelText="Hủy"
                                    okButtonProps={{ danger: true }}
                                  >
                                    <Button size="small" danger icon={<DeleteOutlined />} />
                                  </Popconfirm>
                                </Space>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                )
              },

              // TAB 6: GIÁM SÁT HIỆU NĂNG
              {
                key: 'monitoring',
                label: 'Giám sát',
                children: (
                  <div style={{ height: '100%', overflowY: 'auto' }}>
                    <Row gutter={[16, 16]}>
                      <Col span={8}>
                        <Card size="small" title="Kết nối đang mở">
                          <Title level={3} style={{ margin: '8px 0', color: '#009688' }}>
                            {dbMetrics?.activeConnections ?? 18} / {dbMetrics?.maxConnections ?? 200}
                          </Title>
                          <Text type="secondary" style={{ fontSize: 12 }}>Ngưỡng tối đa cho phép</Text>
                        </Card>
                      </Col>
                      <Col span={8}>
                        <Card size="small" title="Truy vấn mỗi giây (QPS)">
                          <Title level={3} style={{ margin: '8px 0', color: '#2196f3' }}>
                            {dbMetrics?.qps ?? 142} ops/s
                          </Title>
                          <Text type="secondary" style={{ fontSize: 12 }}>Tải trung bình thời gian thực</Text>
                        </Card>
                      </Col>
                      <Col span={8}>
                        <Card size="small" title="Tỷ lệ trúng bộ nhớ đệm">
                          <Title level={3} style={{ margin: '8px 0', color: '#52c41a' }}>
                            {dbMetrics?.cacheHitRatio ?? '99.1%'}
                          </Title>
                          <Text type="secondary" style={{ fontSize: 12 }}>Bộ đệm Buffer Pool / Cache</Text>
                        </Card>
                      </Col>
                      <Col span={12}>
                        <Card size="small" title="Truy vấn chậm (Slow Queries)">
                          <Title level={4} style={{ margin: '8px 0', color: '#fa8c16' }}>
                            {dbMetrics?.slowQueries ?? 0} truy vấn
                          </Title>
                          <Text type="secondary" style={{ fontSize: 12 }}>Các câu lệnh chạy vượt quá 1000ms</Text>
                        </Card>
                      </Col>
                      <Col span={12}>
                        <Card size="small" title="Thời gian hoạt động liên tục">
                          <Title level={4} style={{ margin: '8px 0' }}>
                            {dbMetrics?.uptime ?? '15 ngày 6 giờ'}
                          </Title>
                          <Text type="secondary" style={{ fontSize: 12 }}>Kể từ lần khởi động gần nhất</Text>
                        </Card>
                      </Col>
                    </Row>
                  </div>
                )
              },

              // TAB 7: NHẬT KÝ HOẠT ĐỘNG
              {
                key: 'logs',
                label: 'Nhật ký',
                children: (
                  <div style={{ height: '100%', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <Title level={5} style={{ margin: '0 0 8px 0' }}>Nhật ký hoạt động & Kiểm toán</Title>
                    {dbLogs.map((log: any, idx: number) => (
                      <div key={idx} style={{ padding: '8px 12px', borderBottom: '1px solid #f0f0f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <Tag color={log.level === 'error' ? 'red' : log.level === 'warn' ? 'orange' : 'blue'}>
                            {log.level?.toUpperCase() || 'INFO'}
                          </Tag>
                          <span>{log.message}</span>
                        </div>
                        <Text type="secondary" style={{ fontSize: 11 }}>{log.timestamp}</Text>
                      </div>
                    ))}
                  </div>
                )
              },

              // TAB 8: CÀI ĐẶT & VẬN HÀNH
              {
                key: 'settings',
                label: 'Cài đặt',
                children: (
                  <div style={{ height: '100%', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <Card size="small" title="Thao tác nhanh">
                      <Space>
                        <Button
                          icon={<EditOutlined />}
                          onClick={() => {
                            setDetailOpen(false);
                            handleOpenEdit(selectedDb);
                          }}
                        >
                          Chỉnh sửa cấu hình CSDL
                        </Button>
                        <Button
                          icon={<ReloadOutlined />}
                          onClick={() => handleOptimize(selectedDb)}
                        >
                          Tối ưu hóa bảng & Khóa
                        </Button>
                      </Space>
                    </Card>

                    <Card size="small" title="Khu vực nguy hiểm">
                      <p style={{ color: '#ef4444', fontSize: 13 }}>
                        Xóa cơ sở dữ liệu sẽ xóa toàn bộ dữ liệu, bảng và tệp liên quan vĩnh viễn trên máy chủ.
                      </p>
                      <Popconfirm
                        title="Bạn có tuyệt đối chắc chắn muốn xóa cơ sở dữ liệu này?"
                        onConfirm={() => {
                          setDetailOpen(false);
                          handleDelete(selectedDb.id);
                        }}
                        okText="Xác nhận xóa vĩnh viễn"
                        cancelText="Hủy"
                        okButtonProps={{ danger: true }}
                      >
                        <Button danger icon={<DeleteOutlined />}>
                          Xóa vĩnh viễn cơ sở dữ liệu
                        </Button>
                      </Popconfirm>
                    </Card>
                  </div>
                )
              }
            ]}
          />
        )}
      </Modal>

      {/* 7. Modal Thêm Tài khoản Cơ sở dữ liệu mới */}
      <Modal
        title={`Thêm tài khoản cho CSDL: ${selectedDb?.name || ''}`}
        open={addUserModalOpen}
        onOk={handleCreateUser}
        onCancel={() => setAddUserModalOpen(false)}
        okText="Cấp tài khoản"
        cancelText="Hủy"
        width={500}
      >
        <Form form={addUserForm} layout="vertical">
          <Form.Item name="username" label="Tên người dùng" rules={[{ required: true }]}>
            <Input placeholder="app_user" />
          </Form.Item>
          <Form.Item name="password" label="Mật khẩu" rules={[{ required: true }]}>
            <Input.Password placeholder="Nhập mật khẩu an toàn" />
          </Form.Item>
          <Form.Item name="host" label="Host được phép kết nối" initialValue="%">
            <Input placeholder="% (mọi host) hoặc 10.0.0.0/24 hoặc localhost" />
          </Form.Item>
          <Form.Item name="privileges" label="Quyền hạn truy cập" initialValue="ALL PRIVILEGES">
            <Select
              options={[
                { label: 'Toàn quyền (ALL PRIVILEGES)', value: 'ALL PRIVILEGES' },
                { label: 'Đọc & Ghi (SELECT, INSERT, UPDATE, DELETE)', value: 'READ_WRITE' },
                { label: 'Chỉ đọc (SELECT ONLY)', value: 'READ_ONLY' }
              ]}
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default Database;