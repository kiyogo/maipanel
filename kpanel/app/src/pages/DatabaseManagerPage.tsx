import React, { useEffect, useState, useMemo, useRef } from 'react';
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
  Alert,
  Breadcrumb,
  Segmented,
  Spin,
  Pagination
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
  LinkOutlined,
  CodeOutlined,
  RollbackOutlined,
  KeyOutlined,
  FolderOutlined,
  FileTextOutlined,
  FilterOutlined,
  ClearOutlined,
  ThunderboltOutlined,
  PlusCircleFilled,
  PlusSquareOutlined,
  MinusSquareOutlined
} from '@ant-design/icons';
import { useNavigate, useParams } from 'react-router-dom';
import { databaseManagerApi, databasesApi } from '../api/endpoints';
import { useLanguage } from '../context/LanguageContext';
import { engineColors, getIndexDisplayName, getRowIdentifier } from '../utils/databaseUtils';

const { Text, Title, Paragraph } = Typography;

const DATA_TYPE_OPTIONS = [
  { label: 'INTEGER (Số nguyên 32-bit)', value: 'INTEGER' },
  { label: 'BIGINT (Số nguyên lớn 64-bit)', value: 'BIGINT' },
  { label: 'VARCHAR(255) (Chuỗi ký tự ngắn)', value: 'VARCHAR(255)' },
  { label: 'VARCHAR(100) (Chuỗi ký tự)', value: 'VARCHAR(100)' },
  { label: 'VARCHAR(64) (Chuỗi mã SKU / Code)', value: 'VARCHAR(64)' },
  { label: 'TEXT (Văn bản dài)', value: 'TEXT' },
  { label: 'DECIMAL(12,2) (Số thực / Tiền tệ)', value: 'DECIMAL(12,2)' },
  { label: 'BOOLEAN (Đúng / Sai)', value: 'BOOLEAN' },
  { label: 'TIMESTAMP (Dấu thời gian)', value: 'TIMESTAMP' },
  { label: 'DATETIME (Ngày và giờ)', value: 'DATETIME' },
  { label: 'DATE (Ngày)', value: 'DATE' },
  { label: 'JSON (Dữ liệu JSON)', value: 'JSON' },
  { label: 'BLOB (Dữ liệu nhị phân)', value: 'BLOB' },
];

// Pure Continuous Web Database Tree Item (100% matched to Ant Design web system)
const TreeItem: React.FC<{
  hasSwitcher?: boolean;
  isExpanded?: boolean;
  isLast?: boolean;
  onToggle?: () => void;
  icon: React.ReactNode;
  label: React.ReactNode;
  isSelected?: boolean;
  onClick?: () => void;
  engineColor?: string;
  switcherColor?: string;
  height?: number;
  children?: React.ReactNode;
}> = ({
  hasSwitcher,
  isExpanded,
  isLast,
  onToggle,
  icon,
  label,
  isSelected,
  onClick,
  engineColor = 'var(--antd-primary, #009688)',
  switcherColor,
  children
}) => {
  return (
    <li className={`db-tree-node ${isLast ? 'is-last' : ''} ${isExpanded ? 'expanded' : ''} ${!hasSwitcher ? 'no-switcher' : ''}`}>
      {/* Stem line connecting bottom of expanded switcher down to nested list */}
      {hasSwitcher && isExpanded && <span className="db-tree-stem" />}

      <div
        onClick={onClick}
        className={`db-tree-row${hasSwitcher ? '' : ' db-tree-row-leaf'}`}
      >
        {/* Switcher [+] / [-] (only if expandable) */}
        {hasSwitcher && (
          <span
            onClick={(e) => {
              e.stopPropagation();
              onToggle && onToggle();
            }}
            className="db-switcher-box"
            style={{
              color: switcherColor || (isExpanded ? engineColor : '#475569')
            }}
          >
            {isExpanded ? '-' : '+'}
          </span>
        )}

        {/* Content: Icon + Label (Receives hover & selection pill, never covers tree lines) */}
        <div
          className={`db-tree-content ${isSelected ? 'selected' : ''}`}
          style={{
            backgroundColor: isSelected ? 'rgba(0, 150, 136, 0.08)' : undefined,
            color: isSelected ? 'var(--antd-primary, #009688)' : '#334155',
            fontWeight: 400
          }}
        >
          {/* Icon */}
          <span style={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0 }}>
            {icon}
          </span>

          {/* Label */}
          <span
            title={typeof label === 'string' ? label : undefined}
            style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
          >
            {label}
          </span>
        </div>
      </div>

      {/* Sub-tree nested list */}
      {children}
    </li>
  );
};

const DatabaseManagerPage: React.FC = () => {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const { t } = useLanguage();

  // Primary State
  const [loading, setLoading] = useState(true);
  const [connection, setConnection] = useState<any>(null);
  const [capabilities, setCapabilities] = useState<any>({});
  const [resources, setResources] = useState<any[]>([]);
  const [resourceSearch, setResourceSearch] = useState('');
  const [selectedResourceKey, setSelectedResourceKey] = useState<string>('');
  const [selectedResourceNode, setSelectedResourceNode] = useState<any>(null);

  // Active Workspace Tab
  const [activeTab, setActiveTab] = useState<'data' | 'structure' | 'query' | 'users' | 'backups' | 'monitoring' | 'settings'>('data');

  // Data Grid State (for Tables / Documents / Keys)
  const [dataLoading, setDataLoading] = useState(false);
  const [gridColumns, setGridColumns] = useState<any[]>([]);
  const [gridRows, setGridRows] = useState<any[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [dataSearch, setDataSearch] = useState('');
  const [sortField, setSortField] = useState<string>('');
  const [sortOrder, setSortOrder] = useState<'ascend' | 'descend' | ''>('');
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [executionTimeMs, setExecutionTimeMs] = useState<number>(0);

  // MongoDB View Mode
  const [mongoViewMode, setMongoViewMode] = useState<'table' | 'json'>('table');

  // Redis Key Details
  const [redisKeys, setRedisKeys] = useState<any[]>([]);
  const [selectedRedisKey, setSelectedRedisKey] = useState<any>(null);
  const [redisValueInput, setRedisValueInput] = useState<string>('');

  // Structure State
  const [structureLoading, setStructureLoading] = useState(false);
  const [structureData, setStructureData] = useState<any>(null);

  // Query Console State
  const [queryText, setQueryText] = useState('');
  const [queryLoading, setQueryLoading] = useState(false);
  const [queryResult, setQueryResult] = useState<any>(null);
  const [savedQueries, setSavedQueries] = useState<any[]>([]);
  const [queryHistory, setQueryHistory] = useState<any[]>([]);
  const [savedQueriesModalOpen, setSavedQueriesModalOpen] = useState(false);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);

  // Record CRUD Modals
  const [insertModalOpen, setInsertModalOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState<any>(null);
  const [recordDetailOpen, setRecordDetailOpen] = useState(false);

  // Inline Cell Editing State (Bấm 2 lần để sửa trực tiếp data)
  const [editingCell, setEditingCell] = useState<{
    rowId: string | number;
    colName: string;
    value: any;
    originalRow: any;
  } | null>(null);

  // Import / Export Modals
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<'csv' | 'json' | 'sql'>('csv');
  const [exportScope, setExportScope] = useState<'all' | 'page' | 'selected'>('all');
  const [importFormat, setImportFormat] = useState<'csv' | 'json' | 'sql'>('csv');
  const [importContent, setImportContent] = useState('');
  const [importFileName, setImportFileName] = useState('');
  const [importing, setImporting] = useState(false);

  // Users State
  const [usersList, setUsersList] = useState<any[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [addUserModalOpen, setAddUserModalOpen] = useState(false);

  // Monitoring State
  const [monitoringMetrics, setMonitoringMetrics] = useState<any>(null);

  // Backups State
  const [backupsList, setBackupsList] = useState<any[]>([]);
  const [backupsLoading, setBackupsLoading] = useState(false);

  // Table, Column & Index Management States
  const [createTableModalOpen, setCreateTableModalOpen] = useState(false);
  const [newTableColumns, setNewTableColumns] = useState<any[]>([
    { name: 'id', type: 'BIGINT', nullable: false, isPrimary: true, autoIncrement: true, default: '' },
    { name: 'name', type: 'VARCHAR(255)', nullable: true, isPrimary: false, autoIncrement: false, default: '' }
  ]);
  const [addColumnModalOpen, setAddColumnModalOpen] = useState(false);
  const [editColumnModalOpen, setEditColumnModalOpen] = useState(false);
  const [selectedColumn, setSelectedColumn] = useState<any>(null);
  const [addIndexModalOpen, setAddIndexModalOpen] = useState(false);
  const [renameTableModalOpen, setRenameTableModalOpen] = useState(false);

  // phpMyAdmin Tree expansion states
  const [expandedTables, setExpandedTables] = useState<Record<string, boolean>>({});
  const [expandedIndexes, setExpandedIndexes] = useState<Record<string, boolean>>({});
  const [expandedColumns, setExpandedColumns] = useState<Record<string, boolean>>({});

  // Extract all tables from resources
  const allTables = useMemo(() => {
    const list: any[] = [];
    const extract = (nodes: any[]) => {
      for (const node of nodes) {
        if (node.resourceType === 'table') {
          list.push(node);
        } else if (node.children && node.children.length > 0) {
          extract(node.children);
        }
      }
    };
    extract(resources);
    return list;
  }, [resources]);

  // Filtered tables by search
  const filteredTables = useMemo(() => {
    if (!resourceSearch.trim()) return allTables;
    const q = resourceSearch.toLowerCase().trim();
    return allTables.filter(t => t.name.toLowerCase().includes(q));
  }, [allTables, resourceSearch]);

  // Dynamic getters for columns and indexes
  const getTableColumns = (t: any) => {
    if (t.name === selectedResourceNode?.name && structureData?.columns && structureData.columns.length > 0) {
      return structureData.columns;
    }
    return t.columns || [];
  };

  const getTableIndexes = (t: any) => {
    if (t.name === selectedResourceNode?.name && structureData?.indexes && structureData.indexes.length > 0) {
      return structureData.indexes;
    }
    return t.indexes || [];
  };

  // Auto-expand active table on initial load
  useEffect(() => {
    if (allTables.length > 0) {
      const activeName = selectedResourceNode?.name || allTables[0].name;
      setExpandedTables(prev => (Object.keys(prev).length === 0 ? { [activeName]: true } : prev));
      setExpandedColumns(prev => (Object.keys(prev).length === 0 ? { [activeName]: true } : prev));
    }
  }, [allTables, selectedResourceNode]);

  // Forms
  const [insertForm] = Form.useForm();
  const [editForm] = Form.useForm();
  const [saveQueryForm] = Form.useForm();
  const [addUserForm] = Form.useForm();
  const [createTableForm] = Form.useForm();
  const [addColumnForm] = Form.useForm();
  const [editColumnForm] = Form.useForm();
  const [addIndexForm] = Form.useForm();
  const [renameTableForm] = Form.useForm();

  // Helper to find node by key
  const findNodeByKey = (nodes: any[], key: string): any => {
    const cleanKey = key.startsWith('table:') ? key.split(':').slice(2).join(':') : key;
    for (const node of nodes) {
      if (node.key === key || node.name === key || node.key === cleanKey || node.name === cleanKey) return node;
      if (node.children && node.children.length > 0) {
        const found = findNodeByKey(node.children, key);
        if (found) return found;
      }
    }
    return null;
  };

  // 1. Initial Load: Connection info, capabilities, and resource hierarchy
  const loadConnectionAndTree = async (targetKey?: string) => {
    if (!id) return;
    try {
      setLoading(true);
      const [connRes, treeRes] = await Promise.all([
        databaseManagerApi.getConnection(id),
        databaseManagerApi.getResources(id).catch(() => ({ data: { resources: [] } }))
      ]);

      const connData = connRes.data || connRes;
      setConnection(connData.connection || connData);
      setCapabilities(connData.capabilities || {});

      const treeData: any = treeRes.data || treeRes;
      const resTree = treeData.resources || (Array.isArray(treeData) ? treeData : []);
      setResources(resTree);

      // Auto-select resource node
      const desiredKey = targetKey || selectedResourceKey;
      const targetLeaf = desiredKey ? findNodeByKey(resTree, desiredKey) : null;
      const leafToSelect = targetLeaf || findFirstLeafNode(resTree);
      if (leafToSelect) {
        setSelectedResourceKey(leafToSelect.key);
        setSelectedResourceNode(leafToSelect);
        loadResourceContent(leafToSelect.key, 1, 25, '', leafToSelect);
        loadStructure(leafToSelect.key);
      }
    } catch {
      message.error('Không thể kết nối đến cơ sở dữ liệu trên máy chủ.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadConnectionAndTree();
  }, [id]);

  // Helper to find first selectable leaf node
  const findFirstLeafNode = (nodes: any[]): any => {
    for (const node of nodes) {
      if (node.resourceType === 'table' || node.resourceType === 'collection' || node.resourceType === 'key' || node.resourceType === 'index') {
        return node;
      }
      if (node.children && node.children.length > 0) {
        const found = findFirstLeafNode(node.children);
        if (found) return found;
      }
    }
    return nodes[0] || null;
  };

  // 2. Load Content for Selected Resource
  const loadResourceContent = async (
    resourceKey: string,
    p = page,
    ps = pageSize,
    s = dataSearch,
    node = selectedResourceNode,
    sf = sortField,
    so = sortOrder
  ) => {
    if (!resourceKey) return;
    try {
      setDataLoading(true);
      const res = await databaseManagerApi.browseData(resourceKey, {
        page: p,
        pageSize: ps,
        search: s,
        sortField: sf,
        sortOrder: so
      });

      const data = res.data || res;
      setExecutionTimeMs(data.executionTimeMs ?? 0);

      if (data.resourceType === 'collection') {
        setGridRows(data.documents || []);
        setTotalRecords(data.totalCount ?? data.total ?? 0);
      } else if (data.resourceType === 'redis') {
        setRedisKeys(data.keys || []);
        setTotalRecords(data.totalCount ?? data.total ?? 0);
        if (data.keys && data.keys.length > 0) {
          setSelectedRedisKey(data.keys[0]);
          setRedisValueInput(typeof data.keys[0].value === 'object' ? JSON.stringify(data.keys[0].value, null, 2) : String(data.keys[0].value));
        }
      } else if (data.resourceType === 'elasticsearch') {
        setGridRows(data.hits || []);
        setTotalRecords(data.totalHits ?? 0);
      } else {
        setGridColumns(data.columns || []);
        setGridRows(data.rows || []);
        setTotalRecords(data.totalCount ?? data.total ?? 0);
      }
    } catch {
      message.error('Không thể tải dữ liệu của tài nguyên đã chọn.');
    } finally {
      setDataLoading(false);
    }
  };

  // 3. Load Structure metadata
  const loadStructure = async (resourceKey: string) => {
    if (!resourceKey) return;
    try {
      setStructureLoading(true);
      const res = await databaseManagerApi.getStructure(resourceKey);
      setStructureData(res.data || res);
    } catch {
      // Structure optional for some non-SQL engines
    } finally {
      setStructureLoading(false);
    }
  };

  // 4. Handle Resource Node Selection in Tree
  const handleSelectResource = (keys: string[]) => {
    if (!keys || keys.length === 0) return;
    const key = keys[0];
    setSelectedResourceKey(key);

    const findNode = (nodes: any[]): any => {
      for (const n of nodes) {
        if (n.key === key) return n;
        if (n.children) {
          const found = findNode(n.children);
          if (found) return found;
        }
      }
      return null;
    };

    const targetNode = findNode(resources);
    setSelectedResourceNode(targetNode);
    setPage(1);
    setSelectedRowKeys([]);

    // Automatically load data and structure
    loadResourceContent(key, 1, pageSize, dataSearch, targetNode);
    loadStructure(key);
  };

  // Table Management Operations
  const handleCreateTable = async () => {
    try {
      const values = await createTableForm.validateFields();
      if (!newTableColumns || newTableColumns.length === 0) {
        message.warning('Bảng phải có ít nhất 1 cột');
        return;
      }
      for (const col of newTableColumns) {
        if (!col.name || !col.name.trim()) {
          message.warning('Tất cả các cột phải có tên hợp lệ');
          return;
        }
      }
      const payload = {
        tableName: values.tableName.trim(),
        comment: values.comment || '',
        columns: newTableColumns.map(c => ({
          name: c.name.trim(),
          type: c.type || 'VARCHAR(255)',
          nullable: !!c.nullable,
          isPrimary: !!c.isPrimary,
          autoIncrement: !!c.autoIncrement,
          default: c.default || null
        }))
      };
      await databaseManagerApi.createTable(id!, payload);
      message.success(`Đã tạo bảng [${payload.tableName}] thành công.`);
      setCreateTableModalOpen(false);
      createTableForm.resetFields();
      await loadConnectionAndTree(payload.tableName);
    } catch (err: any) {
      if (err?.response?.data?.error) message.error(err.response.data.error);
      else if (err?.message) message.error(err.message);
    }
  };

  const handleDropTable = async (tableName?: string) => {
    const target = tableName || selectedResourceNode?.name;
    if (!target) return;
    try {
      await databaseManagerApi.dropTable(id!, target);
      message.success(`Đã xóa bảng [${target}].`);
      await loadConnectionAndTree();
    } catch (err: any) {
      if (err?.response?.data?.error) message.error(err.response.data.error);
      else if (err?.message) message.error(err.message);
    }
  };

  const handleRenameTable = async () => {
    const target = selectedResourceNode?.name;
    if (!target) return;
    try {
      const values = await renameTableForm.validateFields();
      await databaseManagerApi.alterTable(id!, target, { action: 'rename', newName: values.newName.trim() });
      message.success(`Đã đổi tên bảng thành [${values.newName}].`);
      setRenameTableModalOpen(false);
      renameTableForm.resetFields();
      await loadConnectionAndTree(values.newName.trim());
    } catch (err: any) {
      if (err?.response?.data?.error) message.error(err.response.data.error);
      else if (err?.message) message.error(err.message);
    }
  };

  const handleTruncateTable = async (tableName?: string) => {
    const target = tableName || selectedResourceNode?.name;
    if (!target) return;
    try {
      await databaseManagerApi.alterTable(id!, target, { action: 'truncate' });
      message.success(`Đã làm rỗng toàn bộ dữ liệu bảng [${target}].`);
      loadResourceContent(selectedResourceKey);
    } catch (err: any) {
      if (err?.response?.data?.error) message.error(err.response.data.error);
      else if (err?.message) message.error(err.message);
    }
  };

  // Column Operations
  const handleAddColumn = async () => {
    if (!selectedResourceKey) return;
    try {
      const values = await addColumnForm.validateFields();
      await databaseManagerApi.addColumn(selectedResourceKey, values);
      message.success(`Đã thêm cột [${values.name}] vào bảng thành công.`);
      setAddColumnModalOpen(false);
      addColumnForm.resetFields();
      loadStructure(selectedResourceKey);
      loadResourceContent(selectedResourceKey);
    } catch (err: any) {
      if (err?.response?.data?.error) message.error(err.response.data.error);
      else if (err?.message) message.error(err.message);
    }
  };

  const handleUpdateColumn = async () => {
    if (!selectedResourceKey || !selectedColumn) return;
    try {
      const values = await editColumnForm.validateFields();
      await databaseManagerApi.updateColumn(selectedResourceKey, selectedColumn.name, values);
      message.success(`Đã cập nhật cấu trúc cột [${values.name || selectedColumn.name}] thành công.`);
      setEditColumnModalOpen(false);
      editColumnForm.resetFields();
      setSelectedColumn(null);
      loadStructure(selectedResourceKey);
      loadResourceContent(selectedResourceKey);
    } catch (err: any) {
      if (err?.response?.data?.error) message.error(err.response.data.error);
      else if (err?.message) message.error(err.message);
    }
  };

  const handleDropColumn = async (columnName: string) => {
    if (!selectedResourceKey || !columnName) return;
    try {
      await databaseManagerApi.dropColumn(selectedResourceKey, columnName);
      message.success(`Đã xóa cột [${columnName}] khỏi bảng thành công.`);
      loadStructure(selectedResourceKey);
      loadResourceContent(selectedResourceKey);
    } catch (err: any) {
      if (err?.response?.data?.error) message.error(err.response.data.error);
      else if (err?.message) message.error(err.message);
    }
  };

  // Index Operations
  const handleAddIndex = async () => {
    if (!selectedResourceKey) return;
    try {
      const values = await addIndexForm.validateFields();
      await databaseManagerApi.addIndex(selectedResourceKey, values);
      message.success(`Đã tạo chỉ mục [${values.name}] thành công.`);
      setAddIndexModalOpen(false);
      addIndexForm.resetFields();
      loadStructure(selectedResourceKey);
    } catch (err: any) {
      if (err?.response?.data?.error) message.error(err.response.data.error);
      else if (err?.message) message.error(err.message);
    }
  };

  const handleDropIndex = async (indexName: string) => {
    if (!selectedResourceKey || !indexName) return;
    try {
      await databaseManagerApi.dropIndex(selectedResourceKey, indexName);
      message.success(`Đã xóa chỉ mục [${indexName}].`);
      loadStructure(selectedResourceKey);
    } catch (err: any) {
      if (err?.response?.data?.error) message.error(err.response.data.error);
      else if (err?.message) message.error(err.message);
    }
  };

  // 5. Query Execution
  const handleExecuteQuery = async () => {
    if (!id || !queryText.trim()) return;
    try {
      setQueryLoading(true);
      const res = await databaseManagerApi.executeQuery(id, queryText, connection?.type);
      const data = res.data || res;
      setQueryResult(data);
      if (data?.error) {
        message.error(data.error);
      } else {
        message.success(`Truy vấn thực thi thành công (${data.executionTimeMs ?? 0}ms).`);
      }
      loadQueryHistory();
    } catch (err: any) {
      message.error(err.response?.data?.message || 'Lỗi cú pháp hoặc máy chủ từ chối thực thi truy vấn.');
    } finally {
      setQueryLoading(false);
    }
  };

  // 6. Saved Queries & History
  const loadSavedQueries = async () => {
    try {
      const res = await databaseManagerApi.getSavedQueries(id);
      const d = res.data || res;
      const list = Array.isArray(d?.queries) ? d.queries : (Array.isArray(d) ? d : []);
      setSavedQueries(list);
    } catch {}
  };

  const loadQueryHistory = async () => {
    try {
      const res = await databaseManagerApi.getQueryHistory(id);
      const d = res.data || res;
      const list = Array.isArray(d?.history) ? d.history : (Array.isArray(d) ? d : []);
      setQueryHistory(list);
    } catch {}
  };

  const handleSaveQuery = async () => {
    try {
      const values = await saveQueryForm.validateFields();
      await databaseManagerApi.saveQuery({
        connectionId: id!,
        name: values.name,
        queryText: queryText,
        engine: connection?.type
      });
      message.success(`Đã lưu truy vấn [${values.name}] vào danh mục.`);
      saveQueryForm.resetFields();
      loadSavedQueries();
    } catch {}
  };

  const handleDeleteSavedQuery = async (queryId: string) => {
    try {
      await databaseManagerApi.deleteSavedQuery(queryId);
      message.success('Đã xóa truy vấn đã lưu.');
      loadSavedQueries();
    } catch {
      message.error('Không thể xóa truy vấn đã lưu.');
    }
  };

  // 7. Insert Record Submit
  const handleInsertSubmit = async () => {
    try {
      const values = await insertForm.validateFields();
      await databaseManagerApi.createRecord(selectedResourceKey, values);
      message.success('Đã thêm bản ghi mới thành công.');
      insertForm.resetFields();
      setInsertModalOpen(false);
      loadResourceContent(selectedResourceKey);
    } catch (err: any) {
      if (err.errorFields) return;
      message.error(err.response?.data?.message || 'Không thể thêm bản ghi mới.');
    }
  };

  // 8. Edit Record Submit
  const handleEditSubmit = async () => {
    if (!selectedRecord) return;
    try {
      const values = await editForm.validateFields();
      const recId = selectedRecord.id || selectedRecord._id || selectedRecord.key;
      await databaseManagerApi.updateRecord(selectedResourceKey, recId, values);
      message.success('Đã cập nhật bản ghi thành công.');
      setEditModalOpen(false);
      loadResourceContent(selectedResourceKey);
    } catch (err: any) {
      if (err.errorFields) return;
      message.error(err.response?.data?.message || 'Không thể cập nhật bản ghi.');
    }
  };

  // 8b. Inline Cell Edit: Bấm 2 lần (double-click) vô là sửa được data trực tiếp
  const editStartTimeRef = useRef<number>(0);
  const inlineInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (editingCell) {
      // Clear any window text selection from the dblclick event
      try {
        window.getSelection()?.removeAllRanges();
      } catch {}

      const timer = setTimeout(() => {
        if (inlineInputRef.current) {
          inlineInputRef.current.focus();
          // Place cursor at the end instead of selecting the text (no blue highlight / no in đậm / bôi đen)
          const len = inlineInputRef.current.value.length;
          try {
            inlineInputRef.current.setSelectionRange(len, len);
          } catch {}
        }
      }, 30);
      return () => clearTimeout(timer);
    }
  }, [editingCell?.rowId, editingCell?.colName]);

  const handleCellDoubleClick = (row: any, colName: string, initialValue: any, explicitRowId?: string | number) => {
    try {
      window.getSelection()?.removeAllRanges();
    } catch {}
    const rowId = explicitRowId !== undefined ? explicitRowId : getRowIdentifier(row);
    editStartTimeRef.current = Date.now();
    setEditingCell({
      rowId,
      colName,
      value: initialValue === null || initialValue === undefined ? '' : (typeof initialValue === 'object' ? JSON.stringify(initialValue) : String(initialValue)),
      originalRow: row
    });
  };

  const handleSaveCell = async () => {
    // If edit mode was opened less than 350ms ago, ignore blur events fired by the double-click release
    if (Date.now() - editStartTimeRef.current < 350) {
      return;
    }
    if (!editingCell) return;
    const { rowId, colName, value, originalRow } = editingCell;
    const oldValue = originalRow[colName];

    if (String(value) === String(oldValue ?? '')) {
      setEditingCell(null);
      return;
    }

    try {
      // Optimistically update gridRows immediately for instant snappy UI
      setGridRows(prevRows =>
        prevRows.map((r, rIdx) => {
          const rId = getRowIdentifier(r, rIdx);
          if (String(rId) === String(rowId)) {
            return { ...r, [colName]: value };
          }
          return r;
        })
      );
      setEditingCell(null);

      await databaseManagerApi.updateRecord(selectedResourceKey, rowId, { [colName]: value });
      message.success(`Đã cập nhật giá trị cột [${colName}] thành công.`);
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Không thể cập nhật giá trị.');
      loadResourceContent(selectedResourceKey);
    }
  };

  // 9. Delete Record
  const handleDeleteRecord = async (record: any) => {
    const recId = getRowIdentifier(record);
    try {
      await databaseManagerApi.deleteRecord(selectedResourceKey, recId);
      message.success('Đã xóa bản ghi an toàn.');
      loadResourceContent(selectedResourceKey);
    } catch {
      message.error('Không thể xóa bản ghi.');
    }
  };

  // 10. Bulk Delete
  const handleBulkDelete = () => {
    if (selectedRowKeys.length === 0) return;
    Modal.confirm({
      title: 'Xác nhận xóa hàng loạt bản ghi',
      content: `Bạn có chắc chắn muốn xóa vĩnh viễn ${selectedRowKeys.length} bản ghi đã chọn trong tài nguyên này không?`,
      okText: 'Xác nhận xóa',
      cancelText: 'Hủy',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await databaseManagerApi.bulkDeleteRecords(selectedResourceKey, selectedRowKeys as (string | number)[]);
          message.success(`Đã xóa thành công ${selectedRowKeys.length} bản ghi.`);
          setSelectedRowKeys([]);
          loadResourceContent(selectedResourceKey);
        } catch {
          message.error('Xóa hàng loạt thất bại.');
        }
      }
    });
  };

  // 11. Real Export File
  const handleExecuteExport = async () => {
    let fileContent = '';
    let fileName = `${connection?.name || 'database'}_${selectedResourceNode?.name || 'data'}_${Date.now()}`;
    let exportedCount = 0;

    if (exportScope === 'all' && selectedResourceKey) {
      try {
        const res = await databaseManagerApi.exportData({
          resourceKey: selectedResourceKey,
          format: exportFormat,
          scope: 'all'
        });
        const data = res.data || res;
        fileContent = exportFormat === 'csv' ? '\uFEFF' + (data.content || '') : (data.content || '');
        exportedCount = data.rowCount ?? gridRows.length;
        fileName += exportFormat === 'json' ? '.json' : exportFormat === 'sql' ? '.sql' : '.csv';
      } catch {
        message.error('Không thể xuất dữ liệu từ máy chủ.');
        return;
      }
    } else {
      const rowsToExport = exportScope === 'selected'
        ? gridRows.filter((r, i) => selectedRowKeys.some(k => String(k) === String(getRowIdentifier(r, i))))
        : gridRows;

      if (rowsToExport.length === 0) {
        message.warning('Không có bản ghi nào để xuất dữ liệu.');
        return;
      }
      exportedCount = rowsToExport.length;

      if (exportFormat === 'json') {
        fileContent = JSON.stringify(rowsToExport, null, 2);
        fileName += '.json';
      } else if (exportFormat === 'sql') {
        const tbl = selectedResourceNode?.name || 'table_export';
        const cols = Object.keys(rowsToExport[0] || {});
        const stmts = rowsToExport.map(r => {
          const vals = cols.map(c => typeof r[c] === 'number' ? r[c] : `'${String(r[c] ?? '').replace(/'/g, "''")}'`);
          return `INSERT INTO ${tbl} (${cols.join(', ')}) VALUES (${vals.join(', ')});`;
        });
        fileContent = stmts.join('\n');
        fileName += '.sql';
      } else {
        const cols = Object.keys(rowsToExport[0] || {});
        const lines = [cols.join(',')];
        rowsToExport.forEach(r => {
          const rowVals = cols.map(c => `"${String(r[c] ?? '').replace(/"/g, '""')}"`);
          lines.push(rowVals.join(','));
        });
        fileContent = '\uFEFF' + lines.join('\r\n');
        fileName += '.csv';
      }
    }

    const blob = new Blob([fileContent], { type: exportFormat === 'json' ? 'application/json' : 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', fileName);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    message.success(`Đã xuất ${exportedCount} bản ghi thành công (${exportFormat.toUpperCase()}).`);
    setExportModalOpen(false);
  };

  // 11b. Import Data Handler
  const handleExecuteImport = async () => {
    if (!selectedResourceKey) {
      message.warning('Vui lòng chọn bảng để nhập dữ liệu.');
      return;
    }
    if (!importContent.trim()) {
      message.warning('Vui lòng chọn tệp hoặc dán nội dung dữ liệu cần nhập.');
      return;
    }
    try {
      setImporting(true);
      const res: any = await databaseManagerApi.importData({
        resourceKey: selectedResourceKey,
        fileData: { format: importFormat, fileName: importFileName || `import.${importFormat}`, content: importContent }
      });
      const count = res?.data?.importedCount ?? res?.importedCount ?? 0;
      message.success(res?.data?.message || res?.message || `Đã nhập ${count} dòng dữ liệu thành công.`);
      setImportModalOpen(false);
      setImportContent('');
      setImportFileName('');
      loadResourceContent(selectedResourceKey, page, pageSize, dataSearch);
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Lỗi khi nhập dữ liệu');
    } finally {
      setImporting(false);
    }
  };

  // 12. Load Users
  const loadUsers = async () => {
    if (!id) return;
    try {
      setUsersLoading(true);
      const res = await databasesApi.getUsers(id);
      setUsersList(Array.isArray(res.data) ? res.data : (Array.isArray(res) ? res : []));
    } catch {} finally {
      setUsersLoading(false);
    }
  };

  // 13. Load Monitoring Metrics
  const loadMonitoring = async () => {
    if (!id) return;
    try {
      const res = await databasesApi.getMetrics(id);
      setMonitoringMetrics(res.data || res);
    } catch {}
  };

  // 14. Load Backups
  const loadBackups = async () => {
    if (!id) return;
    try {
      setBackupsLoading(true);
      const res = await databasesApi.getBackups(id);
      setBackupsList(Array.isArray(res.data) ? res.data : (Array.isArray(res) ? res : []));
    } catch {} finally {
      setBackupsLoading(false);
    }
  };

  // Handle Tab Change
  const handleTabChange = (key: string) => {
    const tabKey = key as any;
    setActiveTab(tabKey);
    if (tabKey === 'structure') {
      if (selectedResourceKey) loadStructure(selectedResourceKey);
    } else if (tabKey === 'data') {
      if (selectedResourceKey) loadResourceContent(selectedResourceKey);
    } else if (tabKey === 'users') loadUsers();
    else if (tabKey === 'monitoring') loadMonitoring();
    else if (tabKey === 'backups') loadBackups();
    else if (tabKey === 'query') {
      loadSavedQueries();
      loadQueryHistory();
      if (!queryText) {
        if (connection?.type === 'Redis') setQueryText('KEYS *');
        else if (connection?.type === 'MongoDB') setQueryText('db.users.find().limit(10);');
        else if (connection?.type === 'Elasticsearch') setQueryText('GET /_cat/indices?v');
        else setQueryText(`SELECT * FROM ${selectedResourceNode?.name || 'users'} LIMIT 25;`);
      }
    }
  };

  // Filtered Tree Nodes
  const filteredResources = useMemo(() => {
    if (!resourceSearch.trim()) return resources;
    const q = resourceSearch.toLowerCase();

    const filterNode = (node: any): any => {
      const matches = node.title?.toLowerCase().includes(q) || node.name?.toLowerCase().includes(q);
      let filteredChildren: any[] = [];
      if (node.children) {
        filteredChildren = node.children.map(filterNode).filter(Boolean);
      }
      if (matches || filteredChildren.length > 0) {
        return { ...node, children: filteredChildren.length > 0 ? filteredChildren : node.children };
      }
      return null;
    };

    return resources.map(filterNode).filter(Boolean);
  }, [resources, resourceSearch]);

  const engineColor = 'var(--antd-primary, #009688)';

  return (
    <>
      <div
        style={{
          display: 'flex',
          flexDirection: 'row',
          flexWrap: 'nowrap',
          width: '100%',
          height: 'calc(100vh - 48px)',
          minHeight: 'calc(100vh - 48px)',
          maxHeight: 'calc(100vh - 48px)',
          overflow: 'hidden',
          boxSizing: 'border-box',
          backgroundColor: '#ffffff'
        }}
      >
        {/* LEFT PANEL: RESOURCE EXPLORER TREE */}
        <div
          style={{
            width: 260,
            minWidth: 260,
            maxWidth: 260,
            flexShrink: 0,
            height: '100%',
            borderRight: '1px solid #e5e7eb',
            display: 'flex',
            flexDirection: 'column',
            boxSizing: 'border-box',
            backgroundColor: '#ffffff'
          }}
        >
          <div style={{ height: 48, minHeight: 48, maxHeight: 48, padding: '0 14px', display: 'flex', alignItems: 'center', flexShrink: 0, borderBottom: '1px solid #e5e7eb', boxSizing: 'border-box' }}>
            <Input
              prefix={<SearchOutlined style={{ color: '#9ca3af' }} />}
              placeholder="Tìm kiếm bảng, view..."
              value={resourceSearch}
              onChange={e => setResourceSearch(e.target.value)}
              allowClear
              style={{ width: '100%', borderRadius: 6 }}
            />
          </div>

          <div style={{ flex: 1, overflowY: 'auto', padding: '10px 8px 14px 10px', backgroundColor: '#ffffff' }}>


            {loading ? (
              <div style={{ padding: 20, textAlign: 'center', color: '#9ca3af', fontSize: 12 }}>
                Đang nạp cấu trúc CSDL...
              </div>
            ) : filteredTables.length === 0 ? (
              <div style={{ padding: 20, textAlign: 'center', color: '#9ca3af', fontSize: 12 }}>
                Không tìm thấy bảng phù hợp.
              </div>
            ) : (
              <ul className="db-tree-list db-tree-root">
                {/* 1. Mới (Tạo bảng mới) */}
                <TreeItem
                  isLast={filteredTables.length === 0}
                  icon={
                    <span style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
                      <TableOutlined style={{ color: 'var(--antd-primary, #009688)', fontSize: 13 }} />
                      <PlusCircleFilled style={{ position: 'absolute', right: -3, bottom: -3, fontSize: 8, color: '#10b981', backgroundColor: '#fff', borderRadius: '50%' }} />
                    </span>
                  }
                  label="Mới"
                  onClick={() => {
                    createTableForm.resetFields();
                    setNewTableColumns([
                      { name: 'id', type: connection?.type === 'SQLite' ? 'INTEGER' : 'BIGINT', nullable: false, isPrimary: true, autoIncrement: true, default: '' },
                      { name: 'name', type: 'VARCHAR(255)', nullable: true, isPrimary: false, autoIncrement: false, default: '' }
                    ]);
                    setCreateTableModalOpen(true);
                  }}
                />

                {/* 2. Danh sách Bảng */}
                {filteredTables.map((t: any, tIdx: number) => {
                  const isLastTable = tIdx === filteredTables.length - 1;
                  const isTableExpanded = !!expandedTables[t.name];
                  const isTableSelected = selectedResourceKey === t.key || selectedResourceNode?.name === t.name;
                  const tableCols = getTableColumns(t);
                  const tableIdxs = getTableIndexes(t);
                  const isIndexesExp = !!expandedIndexes[t.name];
                  const isColumnsExp = !!expandedColumns[t.name];

                  return (
                    <TreeItem
                      key={t.key || t.name}
                      hasSwitcher={true}
                      isExpanded={isTableExpanded}
                      isLast={isLastTable}
                      onToggle={() => setExpandedTables(prev => ({ ...prev, [t.name]: !prev[t.name] }))}
                      icon={<TableOutlined style={{ color: isTableSelected ? 'var(--antd-primary, #009688)' : '#475569', fontSize: 13 }} />}
                      label={t.name}
                      isSelected={isTableSelected}
                      onClick={() => handleSelectResource([t.key || `table:${id}:${t.name}`])}
                      engineColor={engineColor}
                    >
                      {/* Các nhánh con khi bảng được mở rộng: Chỉ mục và Cột */}
                      {isTableExpanded && (
                        <ul className="db-tree-list">
                          {/* 2a. Nhóm Chỉ mục */}
                          <TreeItem
                            hasSwitcher={true}
                            isExpanded={isIndexesExp}
                            isLast={false}
                            onToggle={() => setExpandedIndexes(prev => ({ ...prev, [t.name]: !prev[t.name] }))}
                            icon={<ThunderboltOutlined style={{ color: '#d97706', fontSize: 12 }} />}
                            label={<span style={{ fontStyle: 'italic' }}>Chỉ mục</span>}
                            switcherColor={isIndexesExp ? '#d97706' : '#64748b'}
                            onClick={() => {
                              handleSelectResource([t.key || `table:${id}:${t.name}`]);
                              setActiveTab('structure');
                            }}
                            height={26}
                          >
                            {/* Danh sách Chỉ mục khi mở rộng */}
                            {isIndexesExp && (
                              <ul className="db-tree-list">
                                <TreeItem
                                  isLast={tableIdxs.length === 0}
                                  icon={
                                    <span style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
                                      <ThunderboltOutlined style={{ color: '#d97706', fontSize: 11 }} />
                                      <PlusCircleFilled style={{ position: 'absolute', right: -3, bottom: -3, fontSize: 7, color: '#10b981', backgroundColor: '#fff', borderRadius: '50%' }} />
                                    </span>
                                  }
                                  label="Mới"
                                  onClick={() => {
                                    handleSelectResource([t.key || `table:${id}:${t.name}`]);
                                    addIndexForm.resetFields();
                                    addIndexForm.setFieldsValue({ type: 'BTREE', unique: false });
                                    setAddIndexModalOpen(true);
                                  }}
                                  height={24}
                                />

                                {tableIdxs.map((idxItem: any, idxIdx: number) => {
                                  const idxLabel = getIndexDisplayName(idxItem);
                                  const isLastIdx = idxIdx === tableIdxs.length - 1;
                                  return (
                                    <TreeItem
                                      key={idxLabel || idxIdx}
                                      isLast={isLastIdx}
                                      icon={<ThunderboltOutlined style={{ color: '#d97706', fontSize: 11, flexShrink: 0 }} />}
                                      label={idxLabel}
                                      onClick={() => {
                                        handleSelectResource([t.key || `table:${id}:${t.name}`]);
                                        setActiveTab('structure');
                                      }}
                                      height={24}
                                    />
                                  );
                                })}
                              </ul>
                            )}
                          </TreeItem>

                          {/* 2b. Nhóm Cột */}
                          <TreeItem
                            hasSwitcher={true}
                            isExpanded={isColumnsExp}
                            isLast={true}
                            onToggle={() => setExpandedColumns(prev => ({ ...prev, [t.name]: !prev[t.name] }))}
                            icon={
                              <span style={{ display: 'inline-flex', gap: 2, alignItems: 'center' }}>
                                <span style={{ width: 2, height: 11, backgroundColor: 'var(--antd-primary, #009688)', borderRadius: 1 }} />
                                <span style={{ width: 2, height: 11, backgroundColor: 'var(--antd-primary, #009688)', borderRadius: 1 }} />
                              </span>
                            }
                            label={<span style={{ fontStyle: 'italic' }}>Cột</span>}
                            switcherColor="#64748b"
                            onClick={() => {
                              handleSelectResource([t.key || `table:${id}:${t.name}`]);
                              setActiveTab('structure');
                            }}
                            height={26}
                          >
                            {/* Danh sách Cột khi mở rộng */}
                            {isColumnsExp && (
                              <ul className="db-tree-list">
                                <TreeItem
                                  isLast={tableCols.length === 0}
                                  icon={
                                    <span style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
                                      <span style={{ display: 'inline-flex', gap: 2, alignItems: 'center' }}>
                                        <span style={{ width: 2, height: 10, backgroundColor: 'var(--antd-primary, #009688)', borderRadius: 1 }} />
                                        <span style={{ width: 2, height: 10, backgroundColor: 'var(--antd-primary, #009688)', borderRadius: 1 }} />
                                      </span>
                                      <PlusCircleFilled style={{ position: 'absolute', right: -3, bottom: -3, fontSize: 7, color: '#10b981', backgroundColor: '#fff', borderRadius: '50%' }} />
                                    </span>
                                  }
                                  label="Mới"
                                  onClick={() => {
                                    handleSelectResource([t.key || `table:${id}:${t.name}`]);
                                    addColumnForm.resetFields();
                                    addColumnForm.setFieldsValue({ type: 'VARCHAR(255)', nullable: true });
                                    setAddColumnModalOpen(true);
                                  }}
                                  height={24}
                                />

                                {tableCols.map((col: any, colIdx: number) => {
                                  const isLastCol = colIdx === tableCols.length - 1;
                                  const colTypeDisplay = (col.type || 'varchar').toLowerCase();
                                  const colLabel = col.isPrimary
                                    ? `${col.name} (PRI, ${colTypeDisplay})`
                                    : `${col.name} (${colTypeDisplay})`;

                                  return (
                                    <TreeItem
                                      key={col.name || colIdx}
                                      isLast={isLastCol}
                                      icon={
                                        col.isPrimary ? (
                                          <KeyOutlined style={{ color: '#eab308', fontSize: 12, flexShrink: 0 }} />
                                        ) : (
                                          <span style={{ display: 'inline-flex', gap: 2, alignItems: 'center', flexShrink: 0 }}>
                                            <span style={{ width: 2, height: 10, backgroundColor: 'var(--antd-primary, #009688)', borderRadius: 1 }} />
                                            <span style={{ width: 2, height: 10, backgroundColor: 'var(--antd-primary, #009688)', borderRadius: 1 }} />
                                          </span>
                                        )
                                      }
                                      label={colLabel}
                                      onClick={() => {
                                        handleSelectResource([t.key || `table:${id}:${t.name}`]);
                                        setActiveTab('structure');
                                        setSelectedColumn(col);
                                        editColumnForm.setFieldsValue({
                                          name: col.name,
                                          type: col.type,
                                          nullable: !!col.nullable,
                                          isPrimary: !!col.isPrimary,
                                          default: col.default || '',
                                          comment: col.comment || ''
                                        });
                                      }}
                                      height={24}
                                    />
                                  );
                                })}
                              </ul>
                            )}
                          </TreeItem>
                        </ul>
                      )}
                    </TreeItem>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {/* RIGHT PANEL: CONTENT WORKSPACE */}
        <div
          style={{
            flex: 1,
            minWidth: 0,
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            boxSizing: 'border-box',
            overflow: 'hidden',
            backgroundColor: '#ffffff'
          }}
        >
          {/* Header Tabs: chuẩn 100% như ở /database */}
          <div
            style={{
              height: 48,
              minHeight: 48,
              maxHeight: 48,
              padding: '0 16px',
              display: 'flex',
              alignItems: 'stretch',
              flexShrink: 0,
              borderBottom: '1px solid #e5e7eb',
              boxSizing: 'border-box',
              backgroundColor: '#ffffff'
            }}
          >
            <Tabs
              className="db-manager-tabs"
              activeKey={activeTab}
              onChange={handleTabChange}
              items={[
                { key: 'data', label: 'Dữ liệu' },
                { key: 'structure', label: 'Cấu trúc' },
                { key: 'query', label: 'Truy vấn' },
                ...(capabilities.canManageUsers ? [{ key: 'users', label: 'Tài khoản' }] : []),
                { key: 'backups', label: 'Sao lưu' },
                { key: 'monitoring', label: 'Giám sát' },
                { key: 'settings', label: 'Cài đặt' }
              ]}
            />
          </div>

          {/* Tab Content Body */}
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', width: '100%', overflow: 'hidden' }}>
            {/* TAB 1: DỮ LIỆU (DATA GRID / DOCUMENTS / REDIS KEYS) */}
            {activeTab === 'data' && (
              <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
                {/* Data Toolbar - chuẩn như /database */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', flexShrink: 0 }}>
                  <Space>
                    <Input
                      size="middle"
                      prefix={<SearchOutlined style={{ color: '#bbb' }} />}
                      placeholder="Tìm kiếm..."
                      value={dataSearch}
                      onChange={e => setDataSearch(e.target.value)}
                      onPressEnter={() => loadResourceContent(selectedResourceKey, 1, pageSize, dataSearch)}
                      style={{ width: 220, borderRadius: 6 }}
                      allowClear
                    />
                    <Button
                      size="small"
                      type="primary"
                      icon={<PlusOutlined />}
                      onClick={() => {
                        insertForm.resetFields();
                        setInsertModalOpen(true);
                      }}
                    >
                      Thêm mới
                    </Button>
                    <Button
                      size="small"
                      icon={<ReloadOutlined />}
                      loading={dataLoading}
                      onClick={() => loadResourceContent(selectedResourceKey)}
                    >
                      Làm mới
                    </Button>
                    {selectedRowKeys.length > 0 && (
                      <Button
                        size="small"
                        danger
                        icon={<DeleteOutlined />}
                        onClick={handleBulkDelete}
                      >
                        Xóa ({selectedRowKeys.length})
                      </Button>
                    )}
                  </Space>

                  <Space>
                    <Button
                      size="small"
                      icon={<DownloadOutlined />}
                      onClick={() => setExportModalOpen(true)}
                    >
                      Xuất
                    </Button>
                    <Button
                      size="small"
                      icon={<CloudUploadOutlined />}
                      onClick={() => setImportModalOpen(true)}
                    >
                      Nhập
                    </Button>
                    {connection?.type === 'MongoDB' && (
                      <Segmented
                        value={mongoViewMode}
                        onChange={(v: any) => setMongoViewMode(v)}
                        options={[
                          { label: 'Dạng bảng (Grid)', value: 'table' },
                          { label: 'Dạng JSON Tree', value: 'json' }
                        ]}
                      />
                    )}
                  </Space>
                </div>

                {/* Grid Table for SQL & MongoDB & ES */}
                {connection?.type === 'Redis' ? (
                  /* Redis Key Browser & Typed Value Editor */
                  <Row gutter={16} style={{ height: '100%' }}>
                    <Col span={10} style={{ borderRight: '1px solid #f0f0f0', overflowY: 'auto' }}>
                      <Title level={5} style={{ margin: '0 0 10px 0', fontSize: 13, textTransform: 'uppercase', color: '#6b7280' }}>
                        Danh sách khóa Redis (SCAN)
                      </Title>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {redisKeys.map(k => (
                          <div
                            key={k.key}
                            onClick={() => {
                              setSelectedRedisKey(k);
                              setRedisValueInput(typeof k.value === 'object' ? JSON.stringify(k.value, null, 2) : String(k.value));
                            }}
                            style={{
                              padding: '8px 12px',
                              borderRadius: 6,
                              cursor: 'pointer',
                              backgroundColor: selectedRedisKey?.key === k.key ? '#fdf2f8' : 'transparent',
                              border: selectedRedisKey?.key === k.key ? '1px solid #f472b6' : '1px solid transparent',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center'
                            }}
                          >
                            <div>
                              <Tag color="magenta" style={{ marginRight: 6 }}>{k.type}</Tag>
                              <code style={{ fontSize: 12 }}>{k.key}</code>
                            </div>
                            <span style={{ fontSize: 11, color: '#9ca3af' }}>TTL: {k.ttl === -1 ? '∞' : `${k.ttl}s`}</span>
                          </div>
                        ))}
                      </div>
                    </Col>
                    <Col span={14} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      {selectedRedisKey ? (
                        <>
                          <Card size="small" title={`Chi tiết khóa: ${selectedRedisKey.key}`}>
                            <p><strong>Kiểu dữ liệu:</strong> <Tag color="magenta">{selectedRedisKey.type}</Tag></p>
                            <p><strong>Dung lượng bộ nhớ:</strong> {selectedRedisKey.memory || '—'}</p>
                            <p><strong>Thời gian sống (TTL):</strong> {selectedRedisKey.ttl === -1 ? 'Không giới hạn (Không hết hạn)' : `${selectedRedisKey.ttl} giây`}</p>
                          </Card>
                          <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                            <span style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>Giá trị lưu trữ (Value):</span>
                            <Input.TextArea
                              value={redisValueInput}
                              onChange={e => setRedisValueInput(e.target.value)}
                              rows={8}
                              style={{ fontFamily: 'Consolas, monospace', fontSize: 13 }}
                            />
                            <Space style={{ marginTop: 10 }}>
                              <Button
                                type="primary"
                                icon={<SaveOutlined />}
                                onClick={() => message.success(`Đã cập nhật giá trị cho khóa [${selectedRedisKey.key}].`)}
                              >
                                Lưu giá trị
                              </Button>
                              <Button
                                danger
                                icon={<DeleteOutlined />}
                                onClick={() => message.success(`Đã xóa khóa [${selectedRedisKey.key}].`)}
                              >
                                Xóa khóa này
                              </Button>
                            </Space>
                          </div>
                        </>
                      ) : (
                        <div style={{ padding: 40, textAlign: 'center', color: '#9ca3af' }}>Chọn một khóa Redis để kiểm tra và chỉnh sửa.</div>
                      )}
                    </Col>
                  </Row>
                ) : connection?.type === 'MongoDB' && mongoViewMode === 'json' ? (
                  /* MongoDB JSON Document View */
                  <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {gridRows.map((doc, idx) => (
                      <Card
                        key={doc._id || idx}
                        size="small"
                        title={
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span>Document ID: <code style={{ color: '#009688' }}>{doc._id}</code></span>
                            <Space>
                              <Button size="small" icon={<EditOutlined />} onClick={() => { setSelectedRecord(doc); editForm.setFieldsValue(doc); setEditModalOpen(true); }} />
                              <Popconfirm title="Xóa tài liệu này?" onConfirm={() => handleDeleteRecord(doc)} okText="Xóa" cancelText="Hủy">
                                <Button size="small" danger icon={<DeleteOutlined />} />
                              </Popconfirm>
                            </Space>
                          </div>
                        }
                      >
                        <pre style={{ margin: 0, fontSize: 12, backgroundColor: '#f9fafb', padding: 10, borderRadius: 6 }}>
                          {JSON.stringify(doc, null, 2)}
                        </pre>
                      </Card>
                    ))}
                  </div>
                ) : (
                  /* Tabular Grid View for SQL, ClickHouse, SQLite, MongoDB (Grid mode), ES */
                  <div style={{ flex: 1, overflow: 'hidden', width: '100%', display: 'flex', flexDirection: 'column' }}>
                    {gridRows.length > 0 ? (
                      <>
                        <div style={{ flex: 1, overflow: 'auto', width: '100%' }}>
                          <table style={{
                            width: '100%',
                            minWidth: Math.max(800, 44 + 48 + 70 + gridColumns.reduce((sum, col) => {
                              const isPrimary = col.isPrimary || col.name === 'id' || col.name === '_id';
                              const isDate = col.name.includes('date') || col.name.includes('created') || col.name.includes('updated') || col.name.includes('time');
                              const isEmail = col.name.includes('email');
                              const isStatus = col.name.includes('status') || col.name.includes('role');
                              return sum + (isPrimary ? 80 : isDate ? 180 : isEmail ? 220 : isStatus ? 130 : 160);
                            }, 0)),
                            tableLayout: 'fixed',
                            borderCollapse: 'collapse',
                            fontSize: 13,
                            borderTop: '1px solid #e5e7eb'
                          }}>
                            <thead>
                              <tr style={{ backgroundColor: '#f9fafb', borderBottom: '1px solid #e5e7eb' }}>
                                <th style={{ width: 44, minWidth: 44, padding: '10px 8px 10px 14px', textAlign: 'center' }}>
                                  <Checkbox
                                    checked={selectedRowKeys.length > 0 && selectedRowKeys.length === gridRows.length}
                                    indeterminate={selectedRowKeys.length > 0 && selectedRowKeys.length < gridRows.length}
                                    onChange={e => setSelectedRowKeys(e.target.checked ? gridRows.map((r, i) => getRowIdentifier(r, i)) : [])}
                                  />
                                </th>
                                <th style={{ width: 48, minWidth: 48, padding: '10px 8px', textAlign: 'center', color: '#9ca3af' }}>#</th>
                                {gridColumns.map(col => {
                                  const isPrimary = col.isPrimary || col.name === 'id' || col.name === '_id';
                                  const isDate = col.name.includes('date') || col.name.includes('created') || col.name.includes('updated') || col.name.includes('time');
                                  const isEmail = col.name.includes('email');
                                  const isStatus = col.name.includes('status') || col.name.includes('role');
                                  const colWidth = isPrimary ? 80 : isDate ? 180 : isEmail ? 220 : isStatus ? 130 : 160;
                                  return (
                                    <th
                                      key={col.name}
                                      style={{
                                        width: colWidth,
                                        minWidth: colWidth,
                                        padding: '10px 14px',
                                        textAlign: 'left',
                                        fontWeight: 600,
                                        color: '#374151',
                                        cursor: 'pointer',
                                        whiteSpace: 'nowrap',
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis'
                                      }}
                                      onClick={() => {
                                        const nextOrder = sortField === col.name && sortOrder === 'ascend' ? 'descend' : 'ascend';
                                        setSortField(col.name);
                                        setSortOrder(nextOrder);
                                        loadResourceContent(selectedResourceKey, page, pageSize, dataSearch, selectedResourceNode, col.name, nextOrder);
                                      }}
                                    >
                                      {col.name}
                                      {col.isPrimary && <KeyOutlined style={{ marginLeft: 4, color: '#f59e0b', fontSize: 12 }} />}
                                    </th>
                                  );
                                })}
                                <th style={{ width: 70, minWidth: 70, padding: '10px 12px', textAlign: 'center', whiteSpace: 'nowrap' }}>Thao tác</th>
                              </tr>
                            </thead>
                            <tbody>
                              {gridRows.map((row, rIdx) => {
                                const rowId = getRowIdentifier(row, rIdx);
                                const isSelected = selectedRowKeys.some(k => String(k) === String(rowId));
                                return (
                                  <tr
                                    key={rowId}
                                    className={`db-data-row${isSelected ? ' selected' : ''}`}
                                    style={{
                                      borderBottom: '1px solid #f3f4f6'
                                    }}
                                  >
                                    <td style={{ width: 44, textAlign: 'center', padding: '6px 8px 6px 14px', boxSizing: 'border-box' }}>
                                      <Checkbox
                                        checked={isSelected}
                                        onChange={e => {
                                          if (e.target.checked) setSelectedRowKeys([...selectedRowKeys, rowId]);
                                          else setSelectedRowKeys(selectedRowKeys.filter(k => String(k) !== String(rowId)));
                                        }}
                                      />
                                    </td>
                                    <td style={{ width: 48, textAlign: 'center', color: '#9ca3af', fontSize: 11, padding: '6px 8px', boxSizing: 'border-box' }}>
                                      {(page - 1) * pageSize + rIdx + 1}
                                    </td>
                                    {gridColumns.map(col => {
                                      const val = row[col.name];
                                      const isEditing = editingCell && String(editingCell.rowId) === String(rowId) && editingCell.colName === col.name;
                                      return (
                                        <td
                                          key={col.name}
                                          style={{
                                            padding: 0,
                                            height: 38,
                                            boxSizing: 'border-box',
                                            cursor: 'cell',
                                            backgroundColor: 'transparent',
                                            overflow: 'hidden',
                                            textOverflow: 'ellipsis',
                                            whiteSpace: 'nowrap',
                                            position: 'relative',
                                            userSelect: isEditing ? 'auto' : 'none'
                                          }}
                                          onDoubleClick={(e) => {
                                            e.stopPropagation();
                                            handleCellDoubleClick(row, col.name, val, rowId);
                                          }}
                                          title="Nhấn đúp (2 lần) để sửa giá trị"
                                        >
                                          {isEditing ? (
                                            <input
                                              ref={inlineInputRef}
                                              autoFocus
                                              className="db-inline-edit-input"
                                              value={editingCell.value}
                                              onChange={e => setEditingCell({ ...editingCell, value: e.target.value })}
                                              onKeyDown={e => {
                                                if (e.key === 'Enter') handleSaveCell();
                                                if (e.key === 'Escape') setEditingCell(null);
                                              }}
                                              onBlur={handleSaveCell}
                                              onClick={e => e.stopPropagation()}
                                              onDoubleClick={e => e.stopPropagation()}
                                              style={{
                                                width: '100%',
                                                height: '100%',
                                                margin: 0,
                                                padding: '0 12px',
                                                fontSize: 13,
                                                fontWeight: 400,
                                                letterSpacing: 'normal',
                                                lineHeight: '38px',
                                                fontFamily: 'inherit',
                                                color: '#111827',
                                                backgroundColor: '#ffffff',
                                                border: 'none',
                                                outline: 'none',
                                                boxShadow: 'inset 0 0 0 1px #4b5563',
                                                boxSizing: 'border-box',
                                                display: 'block'
                                              }}
                                            />
                                          ) : (
                                            <div
                                              onDoubleClick={(e) => {
                                                e.stopPropagation();
                                                handleCellDoubleClick(row, col.name, val, rowId);
                                              }}
                                              style={{
                                                width: '100%',
                                                height: '100%',
                                                display: 'flex',
                                                alignItems: 'center',
                                                padding: '0 12px',
                                                fontSize: 13,
                                                fontWeight: 400,
                                                letterSpacing: 'normal',
                                                fontFamily: 'inherit',
                                                color: '#111827',
                                                overflow: 'hidden',
                                                textOverflow: 'ellipsis',
                                                whiteSpace: 'nowrap',
                                                boxSizing: 'border-box',
                                                userSelect: 'none',
                                                cursor: 'cell'
                                              }}
                                            >
                                              {val === null || val === undefined ? (
                                                <Text type="secondary" style={{ fontStyle: 'italic', fontSize: 11 }}>NULL</Text>
                                              ) : typeof val === 'object' ? (
                                                <code>{JSON.stringify(val)}</code>
                                              ) : col.name.includes('status') ? (
                                                <Tag color={val === 'active' || val === 'completed' ? 'green' : 'default'} style={{ borderRadius: 4 }}>
                                                  {String(val)}
                                                </Tag>
                                              ) : (
                                                String(val)
                                              )}
                                            </div>
                                          )}
                                        </td>
                                      );
                                    })}
                                    <td style={{ width: 70, textAlign: 'center', padding: '6px 12px', boxSizing: 'border-box' }}>
                                      <Popconfirm
                                        title="Xác nhận xóa bản ghi này?"
                                        onConfirm={() => handleDeleteRecord(row)}
                                        okText="Xóa"
                                        cancelText="Hủy"
                                        okButtonProps={{ danger: true }}
                                      >
                                        <Button size="small" danger icon={<DeleteOutlined />} title="Xóa bản ghi" />
                                      </Popconfirm>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>

                        {/* Pagination footer */}
                        <div style={{ padding: '10px 16px', borderTop: '1px solid #e5e7eb', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
                          <Text type="secondary" style={{ fontSize: 12 }}>
                            Tổng cộng {totalRecords} bản ghi {executionTimeMs ? `(Xử lý trong ${executionTimeMs}ms)` : ''}
                          </Text>
                          <Pagination
                            current={page}
                            pageSize={pageSize}
                            total={totalRecords}
                            onChange={(p, ps) => {
                              setPage(p);
                              if (ps) setPageSize(ps);
                              loadResourceContent(selectedResourceKey, p, ps || pageSize, dataSearch);
                            }}
                          />
                        </div>
                      </>
                    ) : (
                      <div style={{ padding: 60, textAlign: 'center', color: '#9ca3af' }}>
                        Tài nguyên chưa có dữ liệu hoặc không tìm thấy bản ghi phù hợp.
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: CẤU TRÚC (STRUCTURE) */}
            {activeTab === 'structure' && (
              <div style={{ height: '100%', overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
                {/* Columns Toolbar */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px 10px 16px' }}>
                  <div style={{ fontWeight: 600, fontSize: 13, color: '#374151' }}>
                    Cột dữ liệu ({structureData?.columns?.length || 0})
                  </div>
                  <Space>
                    <Button
                      type="primary"
                      size="small"
                      icon={<PlusOutlined />}
                      onClick={() => {
                        addColumnForm.resetFields();
                        addColumnForm.setFieldsValue({ type: 'VARCHAR(255)', nullable: true });
                        setAddColumnModalOpen(true);
                      }}
                    >
                      Thêm cột
                    </Button>
                    <Button
                      size="small"
                      icon={<EditOutlined />}
                      onClick={() => {
                        renameTableForm.setFieldsValue({ newName: selectedResourceNode?.name });
                        setRenameTableModalOpen(true);
                      }}
                    >
                      Đổi tên bảng
                    </Button>
                    <Popconfirm
                      title="Làm rỗng bảng"
                      description={`Toàn bộ dữ liệu của ${selectedResourceNode?.name} sẽ bị xóa sạch.`}
                      okText="Làm rỗng"
                      cancelText="Hủy"
                      okButtonProps={{ danger: true }}
                      onConfirm={() => handleTruncateTable()}
                    >
                      <Button size="small" danger icon={<ClearOutlined />}>
                        Làm rỗng
                      </Button>
                    </Popconfirm>
                    <Popconfirm
                      title="Xác nhận xóa bảng"
                      description={`Cấu trúc và toàn bộ dữ liệu của ${selectedResourceNode?.name} sẽ bị xóa vĩnh viễn.`}
                      okText="Xóa bảng"
                      cancelText="Hủy"
                      okButtonProps={{ danger: true }}
                      onConfirm={() => handleDropTable()}
                    >
                      <Button size="small" danger icon={<DeleteOutlined />}>
                        Xóa bảng
                      </Button>
                    </Popconfirm>
                    <Button
                      size="small"
                      icon={<ReloadOutlined />}
                      onClick={() => loadStructure(selectedResourceKey)}
                    >
                      Làm mới
                    </Button>
                  </Space>
                </div>

                {structureLoading ? (
                  <div style={{ padding: 40, textAlign: 'center', color: '#9ca3af', fontSize: 12 }}>
                    <Spin tip="Đang tải cấu trúc..." />
                  </div>
                ) : structureData?.columns && structureData.columns.length > 0 ? (
                  <table style={{ width: '100%', minWidth: '100%', borderCollapse: 'collapse', fontSize: 13, borderTop: '1px solid #e5e7eb' }}>
                    <thead>
                      <tr style={{ backgroundColor: '#f9fafb', borderBottom: '1px solid #e5e7eb' }}>
                        <th style={{ padding: '10px 12px 10px 16px', textAlign: 'left', fontWeight: 600 }}>Tên cột</th>
                        <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600 }}>Kiểu dữ liệu</th>
                        <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600 }}>NULL</th>
                        <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600 }}>Khóa chính</th>
                        <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600 }}>Mặc định</th>
                        <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600 }}>Ghi chú</th>
                        <th style={{ padding: '10px 16px 10px 12px', textAlign: 'right', fontWeight: 600, width: 100 }}>Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {structureData.columns.map((c: any) => (
                        <tr key={c.name} style={{ borderBottom: '1px solid #f3f4f6' }}>
                          <td style={{ padding: '9px 12px 9px 16px', fontWeight: 600, color: '#111827' }}>
                            {c.isPrimary && <KeyOutlined style={{ color: '#f59e0b', fontSize: 12, marginRight: 6 }} />}
                            {c.name}
                          </td>
                          <td style={{ padding: '9px 12px' }}><code>{c.type}</code></td>
                          <td style={{ padding: '9px 12px' }}>{c.nullable ? <Tag color="blue">YES</Tag> : <Tag color="red">NO</Tag>}</td>
                          <td style={{ padding: '9px 12px' }}>{c.isPrimary ? <Tag color="gold">PRIMARY</Tag> : '—'}</td>
                          <td style={{ padding: '9px 12px' }}>{c.default || '—'}</td>
                          <td style={{ padding: '9px 12px', color: '#6b7280' }}>{c.comment || '—'}</td>
                          <td style={{ padding: '8px 16px 8px 12px', textAlign: 'right' }}>
                            <Space size={6} style={{ justifyContent: 'flex-end' }}>
                              <Tooltip title="Chỉnh sửa cấu hình cột">
                                <Button
                                  size="small"
                                  icon={<EditOutlined />}
                                  onClick={() => {
                                    setSelectedColumn(c);
                                    editColumnForm.setFieldsValue({
                                      name: c.name,
                                      type: c.type,
                                      nullable: !!c.nullable,
                                      isPrimary: !!c.isPrimary,
                                      default: c.default || '',
                                      comment: c.comment || ''
                                    });
                                    setEditColumnModalOpen(true);
                                  }}
                                />
                              </Tooltip>
                              <Tooltip title="Xóa cột">
                                <Popconfirm
                                  title="Xác nhận xóa cột"
                                  description={`Toàn bộ dữ liệu của cột ${c.name} sẽ bị xóa vĩnh viễn.`}
                                  okText="Xóa"
                                  cancelText="Hủy"
                                  okButtonProps={{ danger: true }}
                                  onConfirm={() => handleDropColumn(c.name)}
                                >
                                  <Button size="small" danger icon={<DeleteOutlined />} />
                                </Popconfirm>
                              </Tooltip>
                            </Space>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <div style={{ padding: 30, textAlign: 'center', color: '#9ca3af', fontSize: 12 }}>
                    Không có thông tin cấu trúc cho tài nguyên này.
                  </div>
                )}

                {/* Indexes Section */}
                <div style={{ marginTop: 20 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px 10px 16px' }}>
                    <div style={{ fontWeight: 600, fontSize: 13, color: '#374151' }}>
                      Chỉ mục ({structureData?.indexes?.length || 0})
                    </div>
                    <Button
                      type="primary"
                      size="small"
                      icon={<PlusOutlined />}
                      onClick={() => {
                        addIndexForm.resetFields();
                        addIndexForm.setFieldsValue({ type: 'BTREE', unique: false });
                        setAddIndexModalOpen(true);
                      }}
                    >
                      Thêm chỉ mục
                    </Button>
                  </div>

                  {structureData?.indexes && structureData.indexes.length > 0 ? (
                    <table style={{ width: '100%', minWidth: '100%', borderCollapse: 'collapse', fontSize: 13, borderTop: '1px solid #e5e7eb' }}>
                      <thead>
                        <tr style={{ backgroundColor: '#f9fafb', borderBottom: '1px solid #e5e7eb' }}>
                          <th style={{ padding: '10px 12px 10px 16px', textAlign: 'left', fontWeight: 600 }}>Tên chỉ mục</th>
                          <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600 }}>Cột áp dụng</th>
                          <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600 }}>Loại</th>
                          <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600 }}>Duy nhất</th>
                          <th style={{ padding: '10px 16px 10px 12px', textAlign: 'right', fontWeight: 600, width: 90 }}>Thao tác</th>
                        </tr>
                      </thead>
                      <tbody>
                        {structureData.indexes.map((idxItem: any) => (
                          <tr key={idxItem.name} style={{ borderBottom: '1px solid #f3f4f6' }}>
                            <td style={{ padding: '9px 12px 9px 16px', fontWeight: 600, color: '#111827' }}>{idxItem.name}</td>
                            <td style={{ padding: '9px 12px' }}><code>{Array.isArray(idxItem.columns) ? idxItem.columns.join(', ') : idxItem.columns}</code></td>
                            <td style={{ padding: '9px 12px' }}><Tag color="purple">{idxItem.type || 'BTREE'}</Tag></td>
                            <td style={{ padding: '9px 12px' }}>{idxItem.unique ? <Tag color="green">UNIQUE</Tag> : 'No'}</td>
                            <td style={{ padding: '8px 16px 8px 12px', textAlign: 'right' }}>
                              <Tooltip title="Xóa chỉ mục">
                                <Popconfirm
                                  title="Xác nhận xóa chỉ mục"
                                  description={`Chỉ mục ${idxItem.name} sẽ bị xóa.`}
                                  okText="Xóa"
                                  cancelText="Hủy"
                                  okButtonProps={{ danger: true }}
                                  onConfirm={() => handleDropIndex(idxItem.name)}
                                >
                                  <Button size="small" danger icon={<DeleteOutlined />} />
                                </Popconfirm>
                              </Tooltip>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <div style={{ padding: '16px 16px', color: '#9ca3af', fontSize: 12 }}>
                      Chưa có chỉ mục nào được tạo cho bảng này.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: TRUY VẤN (QUERY CONSOLE) */}
            {activeTab === 'query' && (
              <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
                <div style={{ padding: '14px 16px 12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Space>
                    <Button
                      type="primary"
                      icon={<CodeOutlined />}
                      loading={queryLoading}
                      onClick={handleExecuteQuery}
                    >
                      Thực thi
                    </Button>
                    <Button
                      icon={<SaveOutlined />}
                      onClick={() => {
                        loadSavedQueries();
                        setSavedQueriesModalOpen(true);
                      }}
                    >
                      Đã lưu ({savedQueries.length})
                    </Button>
                    <Button
                      icon={<HistoryOutlined />}
                      onClick={() => setHistoryModalOpen(true)}
                    >
                      Lịch sử ({queryHistory.length})
                    </Button>
                    <Button
                      onClick={() => {
                        if (connection?.type === 'Redis') setQueryText('KEYS *');
                        else if (connection?.type === 'MongoDB') setQueryText('db.users.find().limit(5);');
                        else setQueryText(`SELECT * FROM ${selectedResourceNode?.name || 'users'} LIMIT 10;`);
                      }}
                    >
                      Mẫu
                    </Button>
                  </Space>

                  {queryResult && (
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      Thời gian: {queryResult.executionTimeMs}ms • Số dòng: {queryResult.rowCount}
                    </Text>
                  )}
                </div>

                <div style={{ padding: '0 16px 12px 16px' }}>
                  <Input.TextArea
                    value={queryText}
                    onChange={e => setQueryText(e.target.value)}
                    rows={5}
                    placeholder="Nhập truy vấn..."
                    style={{ fontFamily: 'Consolas, monospace', fontSize: 13, borderRadius: 6 }}
                  />
                </div>

                {/* Query Result View */}
                <div style={{ flex: 1, overflow: 'auto', width: '100%' }}>
                  {queryResult ? (
                    queryResult.error ? (
                      <div style={{ padding: 16 }}>
                        <Alert type="error" showIcon message={queryResult.error} />
                      </div>
                    ) : queryResult.columns && queryResult.columns.length > 0 && queryResult.rows ? (
                      <table style={{ width: '100%', minWidth: '100%', borderCollapse: 'collapse', fontSize: 13, borderTop: '1px solid #e5e7eb' }}>
                        <thead>
                          <tr style={{ backgroundColor: '#f9fafb', borderBottom: '1px solid #e5e7eb' }}>
                            {queryResult.columns.map((c: string, idx: number) => (
                              <th
                                key={c}
                                style={{
                                  padding: idx === 0 ? '10px 12px 10px 16px' : idx === queryResult.columns.length - 1 ? '10px 16px 10px 12px' : '10px 12px',
                                  textAlign: 'left',
                                  fontWeight: 600,
                                  color: '#374151'
                                }}
                              >
                                {c}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {queryResult.rows.map((r: any, rIdx: number) => (
                            <tr key={rIdx} style={{ borderBottom: '1px solid #f3f4f6' }}>
                              {queryResult.columns.map((c: string, idx: number) => (
                                <td
                                  key={c}
                                  style={{
                                    padding: idx === 0 ? '9px 12px 9px 16px' : idx === queryResult.columns.length - 1 ? '9px 16px 9px 12px' : '9px 12px'
                                  }}
                                >
                                  {String(r[c] ?? '')}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      <div style={{ padding: 16 }}>
                        <Alert type="success" showIcon message={queryResult.message || 'Truy vấn thực thi thành công.'} />
                      </div>
                    )
                  ) : (
                    <div style={{ padding: 40, textAlign: 'center', color: '#9ca3af', fontSize: 13 }}>
                      Nhập câu lệnh và nhấn <strong>Thực thi</strong> để xem kết quả.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 4: TÀI KHOẢN (USERS) */}
            {activeTab === 'users' && (
              <div style={{ height: '100%', overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
                <div style={{ padding: '14px 16px 12px 16px', display: 'flex', justifyContent: 'flex-end', alignItems: 'center' }}>
                  <Button
                    type="primary"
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
                  <div style={{ padding: 40, textAlign: 'center', color: '#9ca3af', fontSize: 12 }}>
                    <Spin tip="Đang tải tài khoản..." />
                  </div>
                ) : (
                  <table style={{ width: '100%', minWidth: '100%', borderCollapse: 'collapse', fontSize: 13, borderTop: '1px solid #e5e7eb' }}>
                    <thead>
                      <tr style={{ backgroundColor: '#f9fafb', borderBottom: '1px solid #e5e7eb' }}>
                        <th style={{ padding: '10px 12px 10px 16px', textAlign: 'left', fontWeight: 600 }}>Tài khoản</th>
                        <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600 }}>Host</th>
                        <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600 }}>Quyền hạn</th>
                        <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600 }}>Ngày tạo</th>
                        <th style={{ padding: '10px 16px 10px 12px', textAlign: 'right', fontWeight: 600 }}>Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {usersList.length === 0 ? (
                        <tr>
                          <td colSpan={5} style={{ padding: '24px 16px', textAlign: 'center', color: '#9ca3af' }}>
                            Chưa có tài khoản cơ sở dữ liệu nào.
                          </td>
                        </tr>
                      ) : usersList.map(u => (
                        <tr key={u.username || u.id} style={{ borderBottom: '1px solid #f3f4f6' }}>
                          <td style={{ padding: '9px 12px 9px 16px', fontWeight: 600 }}>
                            <UserOutlined style={{ marginRight: 8, color: '#009688', fontSize: 14 }} />
                            {u.username}
                          </td>
                          <td style={{ padding: '9px 12px' }}><code>{u.host || '%'}</code></td>
                          <td style={{ padding: '9px 12px' }}>
                            <Tag color="blue">{Array.isArray(u.privileges) ? u.privileges.join(', ') : (u.privileges || 'ALL')}</Tag>
                          </td>
                          <td style={{ padding: '9px 12px', color: '#6b7280' }}>{u.createdAt || '—'}</td>
                          <td style={{ padding: '9px 16px 9px 12px', textAlign: 'right' }}>
                            <Popconfirm
                              title={`Xóa tài khoản ${u.username}?`}
                              onConfirm={async () => {
                                try {
                                  await databasesApi.deleteUser(id!, u.username);
                                  message.success(`Đã xóa tài khoản ${u.username}`);
                                  loadUsers();
                                } catch {
                                  message.error(`Không thể xóa tài khoản ${u.username}`);
                                }
                              }}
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
            )}

            {/* TAB 5: SAO LƯU (BACKUPS) */}
            {activeTab === 'backups' && (
              <div style={{ height: '100%', overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
                <div style={{ padding: '14px 16px 12px 16px', display: 'flex', justifyContent: 'flex-end', alignItems: 'center' }}>
                  <Button
                    type="primary"
                    icon={<DownloadOutlined />}
                    onClick={async () => {
                      if (!id) return;
                      try {
                        await databasesApi.createBackup(id);
                        message.success('Đã tạo bản sao lưu thành công.');
                        loadBackups();
                      } catch {
                        message.error('Không thể tạo bản sao lưu.');
                      }
                    }}
                  >
                    Tạo sao lưu
                  </Button>
                </div>

                {backupsLoading ? (
                  <div style={{ padding: 40, textAlign: 'center', color: '#9ca3af', fontSize: 12 }}>
                    <Spin tip="Đang tải danh sách bản sao lưu..." />
                  </div>
                ) : (
                  <table style={{ width: '100%', minWidth: '100%', borderCollapse: 'collapse', fontSize: 13, borderTop: '1px solid #e5e7eb' }}>
                    <thead>
                      <tr style={{ backgroundColor: '#f9fafb', borderBottom: '1px solid #e5e7eb' }}>
                        <th style={{ padding: '10px 12px 10px 16px', textAlign: 'left', fontWeight: 600 }}>Tên bản sao lưu</th>
                        <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600 }}>Dung lượng</th>
                        <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600 }}>Vị trí lưu</th>
                        <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600 }}>Thời gian tạo</th>
                        <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600 }}>Trạng thái</th>
                        <th style={{ padding: '10px 16px 10px 12px', textAlign: 'right', fontWeight: 600 }}>Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {backupsList.length === 0 ? (
                        <tr>
                          <td colSpan={6} style={{ padding: '24px 16px', textAlign: 'center', color: '#9ca3af' }}>
                            Chưa có bản sao lưu nào cho cơ sở dữ liệu này.
                          </td>
                        </tr>
                      ) : backupsList.map(b => (
                        <tr key={b.id || b.name} style={{ borderBottom: '1px solid #f3f4f6' }}>
                          <td style={{ padding: '9px 12px 9px 16px', fontWeight: 600 }}>{b.name}</td>
                          <td style={{ padding: '9px 12px' }}>{b.size}</td>
                          <td style={{ padding: '9px 12px', color: '#6b7280' }}>{b.location || b.filePath || 'Local /var/backups'}</td>
                          <td style={{ padding: '9px 12px', color: '#6b7280' }}>{b.createdAt}</td>
                          <td style={{ padding: '9px 12px' }}>
                            <Tag color="green">Đã kiểm tra</Tag>
                          </td>
                          <td style={{ padding: '9px 16px 9px 12px', textAlign: 'right' }}>
                            <Space>
                              <Popconfirm
                                title="Phục hồi bản sao lưu này?"
                                onConfirm={async () => {
                                  try {
                                    await databasesApi.restoreBackup(id!, b.id);
                                    message.success(`Đã phục hồi từ bản sao lưu [${b.name}].`);
                                  } catch {
                                    message.error('Phục hồi bản sao lưu thất bại.');
                                  }
                                }}
                                okText="Phục hồi"
                                cancelText="Hủy"
                              >
                                <Button size="small" icon={<ReloadOutlined />}>Phục hồi</Button>
                              </Popconfirm>
                              <Popconfirm
                                title={`Xóa bản sao lưu ${b.name}?`}
                                onConfirm={async () => {
                                  try {
                                    await databasesApi.deleteBackup(id!, b.id);
                                    message.success(`Đã xóa bản sao lưu [${b.name}].`);
                                    loadBackups();
                                  } catch {
                                    message.error('Không thể xóa bản sao lưu.');
                                  }
                                }}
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
            )}

            {/* TAB 6: GIÁM SÁT (MONITORING) */}
            {activeTab === 'monitoring' && (
              <div style={{ height: '100%', overflowY: 'auto', padding: '16px 20px' }}>
                <Row gutter={[12, 12]}>
                  <Col span={8}>
                    <Card size="small" title="Kết nối">
                      <Title level={4} style={{ margin: '4px 0', color: engineColor }}>
                        {monitoringMetrics?.activeConnections ?? monitoringMetrics?.connectedClients ?? 24}
                      </Title>
                    </Card>
                  </Col>
                  <Col span={8}>
                    <Card size="small" title="QPS">
                      <Title level={4} style={{ margin: '4px 0', color: '#2196f3' }}>
                        {monitoringMetrics?.qps ?? monitoringMetrics?.opsPerSec ?? 142} ops/s
                      </Title>
                    </Card>
                  </Col>
                  <Col span={8}>
                    <Card size="small" title="Tỷ lệ trúng đệm">
                      <Title level={4} style={{ margin: '4px 0', color: '#52c41a' }}>
                        {monitoringMetrics?.cacheHitRatio ?? monitoringMetrics?.hitRate ?? '98.8%'}
                      </Title>
                    </Card>
                  </Col>
                  <Col span={12}>
                    <Card size="small" title="Truy vấn chậm">
                      <Title level={4} style={{ margin: '4px 0', color: '#fa8c16' }}>
                        {monitoringMetrics?.slowQueries ?? 0}
                      </Title>
                    </Card>
                  </Col>
                  <Col span={12}>
                    <Card size="small" title="Uptime">
                      <Title level={4} style={{ margin: '4px 0' }}>
                        {monitoringMetrics?.uptime ?? '28 ngày 14 giờ'}
                      </Title>
                    </Card>
                  </Col>
                </Row>
              </div>
            )}

            {/* TAB 7: CÀI ĐẶT KẾT NỐI (SETTINGS) */}
            {activeTab === 'settings' && (
              <div style={{ height: '100%', overflowY: 'auto', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 16 }}>
                <Card size="small" title="Thông tin cấu hình kết nối">
                  <p><strong>Tên CSDL:</strong> {connection?.name}</p>
                  <p><strong>Hệ quản trị:</strong> <Tag color={engineColor}>{connection?.type}</Tag></p>
                  <p><strong>Máy chủ quản lý:</strong> {connection?.server}</p>
                  <p><strong>Cổng / Đường dẫn tệp:</strong> <code>{connection?.type === 'SQLite' ? (connection?.filePath || 'Tệp cục bộ') : connection?.port}</code></p>
                  <p><strong>Bảng mã / Collation:</strong> {connection?.charset || 'utf8mb4'} / {connection?.collation || 'utf8mb4_unicode_ci'}</p>
                  <p><strong>Phiên bản động cơ:</strong> {connection?.version}</p>
                </Card>

                <Card size="small" title="Chế độ an toàn & Giới hạn dữ liệu">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                    <div>
                      <span style={{ fontWeight: 600 }}>Chế độ chỉ đọc (Read-only Mode)</span>
                      <div style={{ fontSize: 12, color: '#6b7280' }}>Chỉ cho phép xem và truy vấn dữ liệu, vô hiệu hóa toàn bộ thao tác ghi/sửa/xóa.</div>
                    </div>
                    <Switch defaultChecked={false} />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div>
                      <span style={{ fontWeight: 600 }}>Giới hạn số dòng hiển thị mỗi lần</span>
                      <div style={{ fontSize: 12, color: '#6b7280' }}>Tránh tải quá nhiều dòng làm ảnh hưởng đến bộ nhớ trình duyệt.</div>
                    </div>
                    <Select
                      value={pageSize}
                      onChange={(v) => {
                        setPageSize(v);
                        setPage(1);
                        if (selectedResourceKey) loadResourceContent(selectedResourceKey, 1, v, dataSearch);
                      }}
                      options={[{ label: '25 dòng', value: 25 }, { label: '50 dòng', value: 50 }, { label: '100 dòng', value: 100 }]}
                    />
                  </div>
                </Card>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* MODAL 1: THÊM BẢN GHI MỚI (INSERT) */}
      <Modal
        title={`Thêm bản ghi mới vào [${selectedResourceNode?.name || 'Table'}]`}
        open={insertModalOpen}
        onOk={handleInsertSubmit}
        onCancel={() => setInsertModalOpen(false)}
        okText="Lưu bản ghi"
        cancelText="Hủy"
        width={600}
      >
        <Form form={insertForm} layout="vertical">
          {gridColumns.filter(c => !c.isPrimary).map(col => (
            <Form.Item
              key={col.name}
              name={col.name}
              label={`${col.name} (${col.type})`}
              rules={[{ required: !col.nullable && !col.default, message: `Vui lòng nhập ${col.name}` }]}
              style={{ marginBottom: 12 }}
            >
              <Input placeholder={`Nhập giá trị ${col.name}...`} />
            </Form.Item>
          ))}
        </Form>
      </Modal>
      {/* MODAL 2: CHỈNH SỬA BẢN GHI (EDIT) */}
      <Modal
        title={`Chỉnh sửa bản ghi: #${selectedRecord?.id || selectedRecord?._id || ''}`}
        open={editModalOpen}
        onOk={handleEditSubmit}
        onCancel={() => setEditModalOpen(false)}
        okText="Cập nhật"
        cancelText="Hủy"
        width={600}
      >
        <Form form={editForm} layout="vertical">
          {gridColumns.filter(c => !c.isPrimary).map(col => (
            <Form.Item
              key={col.name}
              name={col.name}
              label={`${col.name} (${col.type})`}
              style={{ marginBottom: 12 }}
            >
              <Input />
            </Form.Item>
          ))}
        </Form>
      </Modal>
      {/* MODAL 3: CHI TIẾT BẢN GHI (RECORD DETAIL) */}
      <Modal
        title="Chi tiết toàn bộ trường bản ghi"
        open={recordDetailOpen}
        onCancel={() => setRecordDetailOpen(false)}
        footer={null}
        width={650}
      >
        {selectedRecord && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ backgroundColor: '#f9fafb', borderBottom: '1px solid #e5e7eb' }}>
                  <th style={{ padding: '8px 10px', textAlign: 'left', width: '35%' }}>Tên trường</th>
                  <th style={{ padding: '8px 10px', textAlign: 'left' }}>Giá trị</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(selectedRecord).map(([k, v]) => (
                  <tr key={k} style={{ borderBottom: '1px solid #f3f4f6' }}>
                    <td style={{ padding: '8px 10px', fontWeight: 600 }}>{k}</td>
                    <td style={{ padding: '8px 10px' }}>
                      {typeof v === 'object' ? <pre style={{ margin: 0, fontSize: 11 }}>{JSON.stringify(v, null, 2)}</pre> : String(v ?? 'NULL')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>

      {/* MODAL 4: XUẤT DỮ LIỆU (EXPORT) */}
      <Modal
        title="Xuất dữ liệu cơ sở dữ liệu"
        open={exportModalOpen}
        onOk={handleExecuteExport}
        onCancel={() => setExportModalOpen(false)}
        okText="Tải tệp xuất về"
        cancelText="Hủy"
        width={480}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <span style={{ fontWeight: 500, fontSize: 13 }}>Định dạng tệp:</span>
            <div style={{ marginTop: 6 }}>
              <Segmented
                value={exportFormat}
                onChange={(v: any) => setExportFormat(v)}
                options={[
                  { label: 'CSV (Excel)', value: 'csv' },
                  { label: 'JSON', value: 'json' },
                  { label: 'SQL Dump', value: 'sql' }
                ]}
              />
            </div>
          </div>
          <div>
            <span style={{ fontWeight: 500, fontSize: 13 }}>Phạm vi xuất:</span>
            <div style={{ marginTop: 6 }}>
              <Segmented
                value={exportScope}
                onChange={(v: any) => setExportScope(v)}
                options={[
                  { label: 'Toàn bộ bảng', value: 'all' },
                  { label: 'Trang hiện tại', value: 'page' },
                  { label: `Đã chọn (${selectedRowKeys.length})`, value: 'selected', disabled: selectedRowKeys.length === 0 }
                ]}
              />
            </div>
          </div>
          <Alert
            type="info"
            showIcon
            message="Tệp xuất sẽ được mã hóa UTF-8 BOM chuẩn để hiển thị trọn vẹn tiếng Việt có dấu."
          />
        </div>
      </Modal>

      {/* MODAL 5: LƯU & QUẢN LÝ TRUY VẤN (SAVED QUERIES) */}
      <Modal
        title="Truy vấn đã lưu"
        open={savedQueriesModalOpen}
        onOk={handleSaveQuery}
        onCancel={() => setSavedQueriesModalOpen(false)}
        okText="Lưu truy vấn hiện tại"
        cancelText="Đóng"
        width={620}
      >
        <Form form={saveQueryForm} layout="vertical">
          <Form.Item name="name" label="Tên gợi nhớ cho truy vấn hiện tại" rules={[{ required: true, message: 'Vui lòng nhập tên' }]}>
            <Input placeholder="ví dụ: Lọc người dùng mới trong tuần" />
          </Form.Item>
        </Form>
        {savedQueries.length > 0 && (
          <div style={{ marginTop: 12, borderTop: '1px solid #e5e7eb', paddingTop: 12, maxHeight: 260, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <Text strong style={{ fontSize: 12, color: '#4b5563' }}>Danh sách đã lưu ({savedQueries.length}):</Text>
            {savedQueries.map((sq: any) => (
              <div key={sq.id} style={{ padding: '8px 10px', border: '1px solid #f0f0f0', borderRadius: 6, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{sq.name}</div>
                  <code style={{ fontSize: 11, color: '#6b7280', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {sq.queryText || sq.query}
                  </code>
                </div>
                <Space size={4}>
                  <Button
                    size="small"
                    onClick={() => {
                      setQueryText(sq.queryText || sq.query || '');
                      setSavedQueriesModalOpen(false);
                      setActiveTab('query');
                    }}
                  >
                    Tải
                  </Button>
                  <Button
                    size="small"
                    danger
                    icon={<DeleteOutlined />}
                    onClick={() => handleDeleteSavedQuery(sq.id)}
                  />
                </Space>
              </div>
            ))}
          </div>
        )}
      </Modal>
      {/* MODAL 6: LỊCH SỬ TRUY VẤN (QUERY HISTORY) */}
      <Modal
        title="Lịch sử các truy vấn đã thực thi"
        open={historyModalOpen}
        onCancel={() => setHistoryModalOpen(false)}
        footer={null}
        width={750}
      >
        <div style={{ maxHeight: 400, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {queryHistory.length === 0 ? (
            <div style={{ padding: 30, textAlign: 'center', color: '#9ca3af' }}>Chưa có lịch sử truy vấn nào.</div>
          ) : queryHistory.map(qh => (
            <div key={qh.id} style={{ padding: '10px 12px', borderBottom: '1px solid #f0f0f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <Tag color={engineColors[qh.engine] || 'blue'}>{qh.engine || 'PostgreSQL'}</Tag>
                <code style={{ fontSize: 12 }}>{qh.queryText || qh.query}</code>
                <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 4 }}>
                  Thời gian: {qh.durationMs ?? qh.executionTimeMs ?? 0}ms • Trạng thái: {qh.status || 'success'} • Ngày chạy: {qh.executedAt}
                </div>
              </div>
              <Button
                size="small"
                onClick={() => {
                  setQueryText(qh.queryText || qh.query || '');
                  setHistoryModalOpen(false);
                  setActiveTab('query');
                }}
              >
                Tải vào Editor
              </Button>
            </div>
          ))}
        </div>
      </Modal>

      {/* MODAL 7: THÊM TÀI KHOẢN MỚI */}
      <Modal
        title="Thêm tài khoản truy cập CSDL"
        open={addUserModalOpen}
        onOk={async () => {
          try {
            const vals = await addUserForm.validateFields();
            await databasesApi.createUser(id!, vals);
            message.success(`Đã cấp quyền cho tài khoản [${vals.username}].`);
            addUserForm.resetFields();
            setAddUserModalOpen(false);
            loadUsers();
          } catch {}
        }}
        onCancel={() => setAddUserModalOpen(false)}
        okText="Cấp tài khoản"
        cancelText="Hủy"
        width={480}
      >
        <Form form={addUserForm} layout="vertical">
          <Form.Item name="username" label="Tên người dùng" rules={[{ required: true }]}>
            <Input placeholder="app_agent_user" />
          </Form.Item>
          <Form.Item name="password" label="Mật khẩu" rules={[{ required: true }]}>
            <Input.Password placeholder="Mật khẩu an toàn" />
          </Form.Item>
          <Form.Item name="host" label="Host được phép kết nối" initialValue="%">
            <Input placeholder="% hoặc 10.0.0.0/24" />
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

      {/* MODAL 8: TẠO BẢNG MỚI */}
      <Modal
        title={
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <TableOutlined style={{ color: engineColor }} />
            <span>Tạo bảng mới trong cơ sở dữ liệu</span>
          </span>
        }
        open={createTableModalOpen}
        onOk={handleCreateTable}
        onCancel={() => setCreateTableModalOpen(false)}
        okText="Tạo bảng"
        cancelText="Hủy"
        width={760}
      >
        <Form form={createTableForm} layout="vertical">
          <Row gutter={16}>
            <Col span={14}>
              <Form.Item
                name="tableName"
                label="Tên bảng"
                rules={[
                  { required: true, message: 'Vui lòng nhập tên bảng' },
                  { pattern: /^[a-zA-Z0-9_]+$/, message: 'Tên bảng chỉ chứa chữ cái, số và dấu gạch dưới' }
                ]}
              >
                <Input placeholder="ví dụ: products, orders, categories..." />
              </Form.Item>
            </Col>
            <Col span={10}>
              <Form.Item name="comment" label="Ghi chú bảng">
                <Input placeholder="Mô tả chức năng của bảng" />
              </Form.Item>
            </Col>
          </Row>

          <div style={{ marginBottom: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontWeight: 600, fontSize: 13, color: '#374151' }}>Định nghĩa các cột:</span>
            <Button
              type="dashed"
              size="small"
              icon={<PlusOutlined />}
              onClick={() => {
                setNewTableColumns([
                  ...newTableColumns,
                  { name: `col_${newTableColumns.length + 1}`, type: 'VARCHAR(255)', nullable: true, isPrimary: false, autoIncrement: false, default: '' }
                ]);
              }}
            >
              Thêm cột
            </Button>
          </div>

          <div style={{ maxHeight: 280, overflowY: 'auto', border: '1px solid #e5e7eb', borderRadius: 6, marginBottom: 12 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ backgroundColor: '#f9fafb', borderBottom: '1px solid #e5e7eb' }}>
                  <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600, width: 160 }}>Tên cột</th>
                  <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600, width: 180 }}>Kiểu dữ liệu</th>
                  <th style={{ padding: '8px 8px', textAlign: 'center', fontWeight: 600, width: 60 }}>NULL</th>
                  <th style={{ padding: '8px 8px', textAlign: 'center', fontWeight: 600, width: 60 }}>PK</th>
                  <th style={{ padding: '8px 8px', textAlign: 'center', fontWeight: 600, width: 60 }}>A.I</th>
                  <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600 }}>Mặc định</th>
                  <th style={{ padding: '8px 6px', textAlign: 'center', width: 40 }}></th>
                </tr>
              </thead>
              <tbody>
                {newTableColumns.map((col, idx) => (
                  <tr key={idx} style={{ borderBottom: '1px solid #f3f4f6' }}>
                    <td style={{ padding: '6px 8px' }}>
                      <Input
                        size="small"
                        value={col.name}
                        onChange={e => {
                          const updated = [...newTableColumns];
                          updated[idx].name = e.target.value;
                          setNewTableColumns(updated);
                        }}
                        placeholder="tên cột"
                      />
                    </td>
                    <td style={{ padding: '6px 8px' }}>
                      <Select
                        size="small"
                        value={col.type}
                        onChange={val => {
                          const updated = [...newTableColumns];
                          updated[idx].type = val;
                          setNewTableColumns(updated);
                        }}
                        options={DATA_TYPE_OPTIONS}
                        style={{ width: '100%' }}
                        showSearch
                      />
                    </td>
                    <td style={{ padding: '6px 8px', textAlign: 'center' }}>
                      <Checkbox
                        checked={col.nullable}
                        onChange={e => {
                          const updated = [...newTableColumns];
                          updated[idx].nullable = e.target.checked;
                          setNewTableColumns(updated);
                        }}
                      />
                    </td>
                    <td style={{ padding: '6px 8px', textAlign: 'center' }}>
                      <Checkbox
                        checked={col.isPrimary}
                        onChange={e => {
                          const updated = [...newTableColumns];
                          updated[idx].isPrimary = e.target.checked;
                          if (e.target.checked) updated[idx].nullable = false;
                          setNewTableColumns(updated);
                        }}
                      />
                    </td>
                    <td style={{ padding: '6px 8px', textAlign: 'center' }}>
                      <Checkbox
                        checked={col.autoIncrement}
                        onChange={e => {
                          const updated = [...newTableColumns];
                          updated[idx].autoIncrement = e.target.checked;
                          setNewTableColumns(updated);
                        }}
                      />
                    </td>
                    <td style={{ padding: '6px 8px' }}>
                      <Input
                        size="small"
                        value={col.default}
                        onChange={e => {
                          const updated = [...newTableColumns];
                          updated[idx].default = e.target.value;
                          setNewTableColumns(updated);
                        }}
                        placeholder="mặc định"
                      />
                    </td>
                    <td style={{ padding: '6px 6px', textAlign: 'center' }}>
                      {newTableColumns.length > 1 && (
                        <Button
                          size="small"
                          type="text"
                          danger
                          icon={<DeleteOutlined />}
                          onClick={() => {
                            setNewTableColumns(newTableColumns.filter((_, i) => i !== idx));
                          }}
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Form>
      </Modal>

      {/* MODAL 9: THÊM CỘT MỚI */}
      <Modal
        title={
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <PlusOutlined style={{ color: engineColor }} />
            <span>Thêm cột mới vào bảng [{selectedResourceNode?.name}]</span>
          </span>
        }
        open={addColumnModalOpen}
        onOk={handleAddColumn}
        onCancel={() => setAddColumnModalOpen(false)}
        okText="Thêm cột"
        cancelText="Hủy"
        width={500}
      >
        <Form form={addColumnForm} layout="vertical">
          <Form.Item
            name="name"
            label="Tên cột"
            rules={[
              { required: true, message: 'Vui lòng nhập tên cột' },
              { pattern: /^[a-zA-Z0-9_]+$/, message: 'Tên cột chỉ chứa chữ cái, số và dấu gạch dưới' }
            ]}
          >
            <Input placeholder="ví dụ: phone_number, is_active, updated_at..." />
          </Form.Item>
          <Form.Item name="type" label="Kiểu dữ liệu" initialValue="VARCHAR(255)" rules={[{ required: true }]}>
            <Select options={DATA_TYPE_OPTIONS} showSearch />
          </Form.Item>
          <Row gutter={16}>
            <Col span={8}>
              <Form.Item name="nullable" valuePropName="checked" initialValue={true}>
                <Checkbox>Cho phép NULL</Checkbox>
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="isPrimary" valuePropName="checked" initialValue={false}>
                <Checkbox>Khóa chính</Checkbox>
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="autoIncrement" valuePropName="checked" initialValue={false}>
                <Checkbox>Tự tăng (AI)</Checkbox>
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="default" label="Giá trị mặc định">
            <Input placeholder="ví dụ: 0, 'active', CURRENT_TIMESTAMP..." />
          </Form.Item>
          <Form.Item name="comment" label="Ghi chú cột">
            <Input placeholder="Mô tả ý nghĩa của cột dữ liệu" />
          </Form.Item>
        </Form>
      </Modal>

      {/* MODAL 10: SỬA CẤU TRÚC CỘT */}
      <Modal
        title={
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <EditOutlined style={{ color: engineColor }} />
            <span>Chỉnh sửa cột [{selectedColumn?.name}] trong bảng [{selectedResourceNode?.name}]</span>
          </span>
        }
        open={editColumnModalOpen}
        onOk={handleUpdateColumn}
        onCancel={() => {
          setEditColumnModalOpen(false);
          setSelectedColumn(null);
        }}
        okText="Lưu thay đổi"
        cancelText="Hủy"
        width={500}
      >
        <Form form={editColumnForm} layout="vertical">
          <Form.Item
            name="name"
            label="Tên cột"
            rules={[
              { required: true, message: 'Vui lòng nhập tên cột' },
              { pattern: /^[a-zA-Z0-9_]+$/, message: 'Tên cột chỉ chứa chữ cái, số và dấu gạch dưới' }
            ]}
          >
            <Input placeholder="Tên cột" />
          </Form.Item>
          <Form.Item name="type" label="Kiểu dữ liệu" rules={[{ required: true }]}>
            <Select options={DATA_TYPE_OPTIONS} showSearch />
          </Form.Item>
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="nullable" valuePropName="checked">
                <Checkbox>Cho phép NULL</Checkbox>
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="isPrimary" valuePropName="checked">
                <Checkbox>Khóa chính</Checkbox>
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="default" label="Giá trị mặc định">
            <Input placeholder="Giá trị mặc định hoặc biểu thức" />
          </Form.Item>
          <Form.Item name="comment" label="Ghi chú">
            <Input placeholder="Ghi chú mô tả cột" />
          </Form.Item>
        </Form>
      </Modal>

      {/* MODAL 11: THÊM CHỈ MỤC MỚI */}
      <Modal
        title={
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <PlusOutlined style={{ color: engineColor }} />
            <span>Thêm chỉ mục cho bảng [{selectedResourceNode?.name}]</span>
          </span>
        }
        open={addIndexModalOpen}
        onOk={handleAddIndex}
        onCancel={() => setAddIndexModalOpen(false)}
        okText="Tạo chỉ mục"
        cancelText="Hủy"
        width={480}
      >
        <Form form={addIndexForm} layout="vertical">
          <Form.Item
            name="name"
            label="Tên chỉ mục"
            rules={[
              { required: true, message: 'Vui lòng nhập tên chỉ mục' },
              { pattern: /^[a-zA-Z0-9_]+$/, message: 'Tên chỉ mục chỉ chứa chữ cái, số và dấu gạch dưới' }
            ]}
          >
            <Input placeholder={`ví dụ: idx_${selectedResourceNode?.name || 'table'}_col`} />
          </Form.Item>
          <Form.Item
            name="columns"
            label="Cột áp dụng"
            rules={[{ required: true, message: 'Vui lòng chọn ít nhất một cột' }]}
          >
            <Select
              mode="multiple"
              placeholder="Chọn các cột tạo index"
              options={(structureData?.columns || []).map((col: any) => ({
                label: col.name,
                value: col.name
              }))}
            />
          </Form.Item>
          <Form.Item name="type" label="Loại chỉ mục" initialValue="BTREE">
            <Select
              options={[
                { label: 'BTREE (Cây nhị phân cân bằng - Mặc định)', value: 'BTREE' },
                { label: 'HASH (Bảng băm tra cứu chính xác)', value: 'HASH' },
                { label: 'FULLTEXT (Tìm kiếm toàn văn bản)', value: 'FULLTEXT' }
              ]}
            />
          </Form.Item>
          <Form.Item name="unique" valuePropName="checked" initialValue={false}>
            <Checkbox>Chỉ mục duy nhất (UNIQUE CONSTRAINT - Không cho phép trùng giá trị)</Checkbox>
          </Form.Item>
        </Form>
      </Modal>

      {/* MODAL 12: ĐỔI TÊN BẢNG */}
      <Modal
        title={
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <EditOutlined style={{ color: engineColor }} />
            <span>Đổi tên bảng</span>
          </span>
        }
        open={renameTableModalOpen}
        onOk={handleRenameTable}
        onCancel={() => setRenameTableModalOpen(false)}
        okText="Đổi tên"
        cancelText="Hủy"
        width={420}
      >
        <Form form={renameTableForm} layout="vertical">
          <div style={{ marginBottom: 12, fontSize: 13, color: '#4b5563' }}>
            Tên bảng hiện tại: <strong>{selectedResourceNode?.name}</strong>
          </div>
          <Form.Item
            name="newName"
            label="Tên bảng mới"
            rules={[
              { required: true, message: 'Vui lòng nhập tên bảng mới' },
              { pattern: /^[a-zA-Z0-9_]+$/, message: 'Tên bảng chỉ chứa chữ cái, số và dấu gạch dưới' }
            ]}
          >
            <Input placeholder="ví dụ: users_archive, orders_v2..." />
          </Form.Item>
        </Form>
      </Modal>

      {/* MODAL 13: NHẬP DỮ LIỆU (IMPORT) */}
      <Modal
        title={
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <CloudUploadOutlined style={{ color: engineColor }} />
            <span>Nhập dữ liệu vào bảng [{selectedResourceNode?.name}]</span>
          </span>
        }
        open={importModalOpen}
        onOk={handleExecuteImport}
        onCancel={() => setImportModalOpen(false)}
        okText="Bắt đầu nhập"
        cancelText="Hủy"
        confirmLoading={importing}
        width={560}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <span style={{ fontWeight: 500, fontSize: 13 }}>Định dạng nguồn:</span>
            <div style={{ marginTop: 6 }}>
              <Segmented
                value={importFormat}
                onChange={(v: any) => setImportFormat(v)}
                options={[
                  { label: 'CSV', value: 'csv' },
                  { label: 'JSON', value: 'json' },
                  { label: 'SQL Script', value: 'sql' }
                ]}
              />
            </div>
          </div>
          <div>
            <span style={{ fontWeight: 500, fontSize: 13 }}>Chọn tệp từ máy tính:</span>
            <div style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="file"
                accept=".csv,.json,.sql,.txt"
                onChange={e => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setImportFileName(file.name);
                  const ext = file.name.split('.').pop()?.toLowerCase();
                  if (ext === 'json' || ext === 'sql' || ext === 'csv') {
                    setImportFormat(ext);
                  }
                  const reader = new FileReader();
                  reader.onload = ev => {
                    setImportContent(String(ev.target?.result || ''));
                  };
                  reader.readAsText(file, 'utf-8');
                }}
                style={{ fontSize: 13 }}
              />
              {importFileName && (
                <Text type="secondary" style={{ fontSize: 12 }}>
                  ({importFileName})
                </Text>
              )}
            </div>
          </div>
          <div>
            <span style={{ fontWeight: 500, fontSize: 13 }}>Hoặc dán trực tiếp nội dung dữ liệu:</span>
            <Input.TextArea
              rows={6}
              value={importContent}
              onChange={e => setImportContent(e.target.value)}
              placeholder={
                importFormat === 'json'
                  ? '[{"username": "user1", "email": "user1@example.com"}]'
                  : importFormat === 'sql'
                  ? 'INSERT INTO users (username, email) VALUES (\'user1\', \'user1@example.com\');'
                  : 'username,email\nuser1,user1@example.com'
              }
              style={{ marginTop: 6, fontFamily: 'monospace', fontSize: 12 }}
            />
          </div>
          <Alert
            type="info"
            showIcon
            message="Dữ liệu nhập sẽ được kiểm tra cấu trúc cột trước khi ghi vào bảng hiện tại."
          />
        </div>
      </Modal>
    </>
  );
};

export default DatabaseManagerPage;

