import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  Button, Tag, Space, Typography, message, Modal, Form, Input, Select,
  Popconfirm, Dropdown, Segmented, Tooltip, Upload, Checkbox, Card, Switch, Spin
} from '../custom-ui';
import {
  FolderOutlined, FileOutlined, UploadOutlined, DownloadOutlined, DeleteOutlined,
  PlusOutlined, EditOutlined, CopyOutlined, ScissorOutlined, FileZipOutlined,
  UnlockOutlined, EyeOutlined, AppstoreOutlined, UnorderedListOutlined,
  ReloadOutlined, InfoCircleOutlined, ArrowLeftOutlined, ArrowRightOutlined,
  SnippetsOutlined, CheckOutlined, RightOutlined, SaveOutlined, ShareAltOutlined
} from '@ant-design/icons';
import { KTable } from '../components/KTable';
import type { UploadProps } from '../custom-ui';
import Selecto from 'react-selecto';
import { useLanguage } from '../context/LanguageContext';
import { filesApi, StoredFileNode, FileSharePayload } from '../api/endpoints';
import api from '../api/axios';

const { Text } = Typography;

interface FileItem {
  key: string;
  id: string;
  parentId: string | null;
  name: string;
  type: 'dir' | 'file';
  size: string;
  sizeBytes: number;
  modified: string;
  owner: string;
  group: string;
  permission: string;
  mime?: string;
}

interface PathCrumb {
  id: string | null;
  name: string;
}

const formatBytes = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, i);
  return `${val >= 100 || i === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[i]}`;
};

const formatModified = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString();
};

const mapNode = (n: StoredFileNode): FileItem => ({
  key: n.id,
  id: n.id,
  parentId: n.parentId ?? null,
  name: n.name,
  type: n.type,
  size: n.type === 'dir' ? '—' : formatBytes(n.sizeBytes || 0),
  sizeBytes: n.type === 'dir' ? 0 : (n.sizeBytes || 0),
  modified: formatModified(n.modified),
  owner: n.owner || 'kpanel',
  group: n.group || 'kpanel',
  permission: n.permission || (n.type === 'dir' ? '755' : '644'),
  mime: n.mime,
});

const isArchiveName = (name: string) => {
  const lower = name.toLowerCase();
  return lower.endsWith('.zip') || lower.endsWith('.tar.gz') || lower.endsWith('.tgz');
};

const Files: React.FC = () => {
  const { t } = useLanguage();
  const [crumbs, setCrumbs] = useState<PathCrumb[]>([{ id: null, name: 'Root' }]);
  const [forwardStack, setForwardStack] = useState<PathCrumb[][]>([]);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [loading, setLoading] = useState(false);

  const [showCheckboxes, setShowCheckboxes] = useState(false);
  const [showExtensions, setShowExtensions] = useState(true);
  const isDraggingRef = useRef(false);
  const [boundEl, setBoundEl] = useState<HTMLDivElement | null>(null);

  const [open, setOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [permOpen, setPermOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewFile, setPreviewFile] = useState<FileItem | null>(null);
  const [previewContent, setPreviewContent] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [savingContent, setSavingContent] = useState(false);

  const [shareOpen, setShareOpen] = useState(false);
  const [shareFile, setShareFile] = useState<FileItem | null>(null);
  const [shareData, setShareData] = useState<FileSharePayload | null>(null);
  const [shareLoading, setShareLoading] = useState(false);

  const [selectedFile, setSelectedFile] = useState<FileItem | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [search, setSearch] = useState('');
  const [form] = Form.useForm();
  const [renameForm] = Form.useForm();
  const [permForm] = Form.useForm();
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [lastSelectedKey, setLastSelectedKey] = useState<React.Key | null>(null);
  const [batchAction, setBatchAction] = useState<string>('');
  const [clipboard, setClipboard] = useState<{ action: 'copy' | 'cut'; items: FileItem[] } | null>(null);
  const [contextMenuState, setContextMenuState] = useState<{ visible: boolean; x: number; y: number; isContainer?: boolean } | null>(null);

  const [isEditingPath, setIsEditingPath] = useState(false);
  const [pathInput, setPathInput] = useState('/');

  const currentParentId = crumbs[crumbs.length - 1]?.id ?? null;
  const currentPathStr = crumbs.length <= 1 ? '/' : '/' + crumbs.slice(1).map(c => c.name).join('/');

  const loadFiles = useCallback(async (parentId: string | null = currentParentId) => {
    setLoading(true);
    try {
      const res = await filesApi.list(parentId, true);
      const list = Array.isArray(res.data?.data) ? res.data.data.map(mapNode) : [];
      setFiles(list);
    } catch (err) {
      console.error('Failed to load files:', err);
      message.error('Không thể tải danh sách tệp tin');
    } finally {
      setLoading(false);
    }
  }, [currentParentId]);

  useEffect(() => {
    loadFiles(currentParentId);
    setSelectedRowKeys([]);
    setSelectedFile(null);
    setLastSelectedKey(null);
  }, [currentParentId, loadFiles]);

  const formatName = (name: string, type: 'dir' | 'file') => {
    if (type === 'dir' || showExtensions) return name;
    const lastDot = name.lastIndexOf('.');
    return lastDot > 0 ? name.substring(0, lastDot) : name;
  };

  const viewMenuProps = {
    items: [
      { key: 'checkboxes', label: <span>{showCheckboxes ? <CheckOutlined style={{ marginRight: 8 }} /> : <span style={{ width: 22, display: 'inline-block' }} />}{t('files.menuCheckboxes')}</span>, onClick: () => setShowCheckboxes(!showCheckboxes) },
      { key: 'extensions', label: <span>{showExtensions ? <CheckOutlined style={{ marginRight: 8 }} /> : <span style={{ width: 22, display: 'inline-block' }} />}{t('files.menuExtensions')}</span>, onClick: () => setShowExtensions(!showExtensions) }
    ]
  };

  useEffect(() => {
    if (!boundEl) return;
    const mainEl = document.querySelector('.win11-main');
    const update = () => {
      const thead = document.querySelector('.win11-table .ant-table-thead tr th');
      if (!thead || !mainEl) return;
      const theadRect = thead.getBoundingClientRect();
      const mainRect = mainEl.getBoundingClientRect();
      const top = Math.max(theadRect.bottom, mainRect.top);
      boundEl.style.top = `${top}px`;
      boundEl.style.left = `${mainRect.left}px`;
      boundEl.style.width = `${mainRect.width}px`;
      boundEl.style.height = `${Math.max(0, mainRect.bottom - top)}px`;
    };
    update();
    window.addEventListener('resize', update);
    if (mainEl) mainEl.addEventListener('scroll', update);
    return () => {
      window.removeEventListener('resize', update);
      if (mainEl) mainEl.removeEventListener('scroll', update);
    };
  }, [boundEl, viewMode]);

  useEffect(() => {
    const closeContextMenu = () => setContextMenuState(null);
    window.addEventListener('click', closeContextMenu);
    return () => window.removeEventListener('click', closeContextMenu);
  }, []);

  useEffect(() => {
    const handleGlobalClick = (e: MouseEvent) => {
      if (isDraggingRef.current) return;
      const target = e.target as HTMLElement;
      if (!target) return;
      if (
        target.closest('.ant-table-row') ||
        target.closest('.win11-grid-item') ||
        target.closest('.win11-cmd-bar') ||
        target.closest('.win11-address-bar') ||
        target.closest('.win11-footer') ||
        target.closest('.ant-modal') ||
        target.closest('.ant-popover') ||
        target.closest('.ant-tooltip') ||
        target.closest('.ant-dropdown') ||
        target.closest('.custom-dropdown-menu') ||
        target.closest('.ant-select') ||
        target.closest('.ant-select-dropdown') ||
        target.closest('.ant-checkbox-wrapper') ||
        target.closest('.ant-table-thead') ||
        target.closest('.ant-pagination')
      ) {
        return;
      }
      setSelectedRowKeys([]);
      setSelectedFile(null);
      setLastSelectedKey(null);
    };
    window.addEventListener('mousedown', handleGlobalClick);
    return () => window.removeEventListener('mousedown', handleGlobalClick);
  }, []);

  const currentFiles = files.filter(f => !search || f.name.toLowerCase().includes(search.toLowerCase()));

  const navigateToFolder = (dir: FileItem) => {
    setForwardStack([]);
    setCrumbs(prev => [...prev, { id: dir.id, name: dir.name }]);
  };

  const handleBreadcrumbClick = (index: number) => {
    if (index === crumbs.length - 1) return;
    setForwardStack(prev => [crumbs, ...prev]);
    setCrumbs(prev => prev.slice(0, index + 1));
  };

  const handleGoBack = () => {
    if (crumbs.length <= 1) return;
    setForwardStack(prev => [crumbs, ...prev]);
    setCrumbs(prev => prev.slice(0, -1));
  };

  const handleGoForward = () => {
    if (forwardStack.length === 0) return;
    const [next, ...rest] = forwardStack;
    setForwardStack(rest);
    setCrumbs(next);
  };

  const handlePathInputSubmit = async (val: string) => {
    const clean = val.trim();
    setIsEditingPath(false);
    if (!clean || clean === '/') {
      setCrumbs([{ id: null, name: 'Root' }]);
      return;
    }
    const parts = clean.split('/').filter(Boolean);
    const nextCrumbs: PathCrumb[] = [{ id: null, name: 'Root' }];
    let pid: string | null = null;
    for (const part of parts) {
      try {
        const res = await filesApi.list(pid, true);
        const match = (res.data?.data || []).find(n => n.type === 'dir' && n.name === part);
        if (!match) {
          message.warning(`Không tìm thấy thư mục: ${clean}`);
          return;
        }
        pid = match.id;
        nextCrumbs.push({ id: match.id, name: match.name });
      } catch {
        message.error('Không thể điều hướng đường dẫn');
        return;
      }
    }
    setForwardStack([]);
    setCrumbs(nextCrumbs);
  };

  const handleRowClick = (e: React.MouseEvent, record: FileItem) => {
    const { ctrlKey, metaKey, shiftKey } = e;
    if (shiftKey && lastSelectedKey) {
      const nodes = document.querySelectorAll('.win11-main .ant-table-row, .win11-main .win11-grid-item');
      const keysInView = Array.from(nodes).map(el => (el as HTMLElement).dataset.rowKey || (el as HTMLElement).dataset.key).filter(Boolean) as string[];
      const startIndex = keysInView.indexOf(String(lastSelectedKey));
      const endIndex = keysInView.indexOf(String(record.key));
      if (startIndex !== -1 && endIndex !== -1) {
        const min = Math.min(startIndex, endIndex);
        const max = Math.max(startIndex, endIndex);
        const rangeKeys = keysInView.slice(min, max + 1);
        setSelectedRowKeys(ctrlKey || metaKey ? Array.from(new Set([...selectedRowKeys, ...rangeKeys])) : rangeKeys);
      }
      return;
    }

    if (ctrlKey || metaKey) {
      if (selectedRowKeys.includes(record.key)) {
        setSelectedRowKeys(selectedRowKeys.filter(k => k !== record.key));
      } else {
        setSelectedRowKeys([...selectedRowKeys, record.key]);
      }
    } else {
      setSelectedRowKeys([record.key]);
    }
    setSelectedFile(record);
    setLastSelectedKey(record.key);
  };

  const getTargetItems = (explicit?: FileItem | null): FileItem[] => {
    if (selectedRowKeys.length > 0 && (!explicit || selectedRowKeys.includes(explicit.key))) {
      return selectedRowKeys.map(k => files.find(f => f.key === k)!).filter(Boolean);
    }
    if (explicit) return [explicit];
    if (selectedFile) return [selectedFile];
    return [];
  };

  const handleDelete = async (id: string) => {
    try {
      await filesApi.remove(id);
      setSelectedRowKeys(prev => prev.filter(k => k !== id));
      if (selectedFile?.id === id) setSelectedFile(null);
      message.success(t('files.msgSuccessDelete'));
      await loadFiles(currentParentId);
    } catch {
      message.error('Không thể xóa mục này');
    }
  };

  const handleDeleteBatch = async () => {
    if (!selectedRowKeys.length) return;
    try {
      await Promise.all(selectedRowKeys.map(k => filesApi.remove(String(k))));
      message.success(t('files.msgSuccessDeleteBatch').replace('{count}', String(selectedRowKeys.length)));
      setSelectedRowKeys([]);
      setSelectedFile(null);
      await loadFiles(currentParentId);
    } catch {
      message.error('Xóa hàng loạt thất bại');
    }
  };

  const handleDownload = async (file: FileItem) => {
    if (file.type === 'dir') return;
    message.loading({ content: t('files.msgLoadingDownload').replace('{name}', file.name), key: 'dl_file' });
    try {
      const res = await filesApi.download(file.id);
      const blob = res.data instanceof Blob ? res.data : new Blob([res.data]);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      message.success({ content: t('files.msgSuccessDownload').replace('{name}', file.name), key: 'dl_file', duration: 2 });
    } catch {
      message.error({ content: 'Tải xuống thất bại', key: 'dl_file' });
    }
  };

  const handleCreateNew = async () => {
    try {
      const values = await form.validateFields();
      const name = String(values.name || '').trim();
      if (!name) return;
      if (values.type === 'dir') {
        await filesApi.createFolder(name, currentParentId);
        message.success(t('files.msgSuccessCreateDir'));
      } else {
        await filesApi.upload(new Blob([''], { type: 'text/plain' }), name, currentParentId);
        message.success(t('files.msgSuccessCreateFile'));
      }
      form.resetFields();
      setOpen(false);
      await loadFiles(currentParentId);
    } catch (err: any) {
      if (err?.errorFields) return;
      message.error(err?.response?.data?.error || 'Không thể tạo mới');
    }
  };

  const handleRename = async () => {
    try {
      const values = await renameForm.validateFields();
      if (!selectedFile) return;
      await filesApi.update(selectedFile.id, values.newName.trim());
      message.success(t('files.msgSuccessRename'));
      setRenameOpen(false);
      await loadFiles(currentParentId);
    } catch (err: any) {
      if (err?.errorFields) return;
      message.error(err?.response?.data?.error || 'Đổi tên thất bại');
    }
  };

  const handlePermission = async () => {
    try {
      const values = await permForm.validateFields();
      if (!selectedFile) return;
      await api.patch(`/files/${selectedFile.id}`, {
        permission: values.permission,
        owner: values.owner,
        group: values.group,
      });
      message.success(t('files.msgSuccessPermission'));
      setPermOpen(false);
      await loadFiles(currentParentId);
    } catch (err: any) {
      if (err?.errorFields) return;
      message.error('Cập nhật quyền thất bại');
    }
  };

  const handleCompress = async (explicit?: FileItem | null) => {
    const items = getTargetItems(explicit);
    if (!items.length) {
      message.warning(t('files.msgSelectAtLeastOne'));
      return;
    }
    message.loading({ content: t('files.msgLoadingCompress'), key: 'compress' });
    try {
      await api.patch('/files/batch', {
        action: 'compress',
        itemIds: items.map(i => i.id),
        parentId: currentParentId,
      });
      message.success({ content: t('files.msgSuccessCompress'), key: 'compress', duration: 2 });
      await loadFiles(currentParentId);
    } catch {
      message.error({ content: 'Nén tệp thất bại', key: 'compress' });
    }
  };

  const handleExtract = async (explicit?: FileItem | null) => {
    const target = explicit || selectedFile;
    if (!target) return;
    message.loading({ content: t('files.msgLoadingExtract').replace('{name}', target.name), key: 'extract' });
    try {
      await api.patch(`/files/${target.id}`, { action: 'extract' });
      message.success({ content: t('files.msgSuccessExtract'), key: 'extract', duration: 2 });
      await loadFiles(currentParentId);
    } catch {
      message.error({ content: 'Giải nén thất bại', key: 'extract' });
    }
  };

  const handleCopy = (explicit?: FileItem | null) => {
    const items = getTargetItems(explicit);
    if (!items.length) return;
    setClipboard({ action: 'copy', items });
    message.success(t('files.msgClipboardCopied'));
  };

  const handleCut = (explicit?: FileItem | null) => {
    const items = getTargetItems(explicit);
    if (!items.length) return;
    setClipboard({ action: 'cut', items });
    message.success(t('files.msgClipboardCut'));
  };

  const handlePaste = async () => {
    if (!clipboard || clipboard.items.length === 0) return;
    try {
      for (const item of clipboard.items) {
        if (clipboard.action === 'copy') {
          await api.patch(`/files/${item.id}`, { action: 'copy', targetParentId: currentParentId });
        } else {
          await api.patch(`/files/${item.id}`, { parentId: currentParentId });
        }
      }
      if (clipboard.action === 'cut') {
        setClipboard(null);
      }
      message.success(t('files.msgSuccessPaste'));
      await loadFiles(currentParentId);
    } catch (err: any) {
      message.error(err?.response?.data?.error || 'Dán tệp thất bại');
    }
  };

  const handleExecuteBatch = () => {
    if (!batchAction) {
      message.warning(t('files.msgSelectAction'));
      return;
    }
    if (selectedRowKeys.length === 0) {
      message.warning(t('files.msgSelectAtLeastOne'));
      return;
    }
    if (batchAction === 'copy') handleCopy();
    else if (batchAction === 'cut') handleCut();
    else if (batchAction === 'compress') handleCompress();
    else if (batchAction === 'delete') handleDeleteBatch();
  };

  const handlePreview = async (file: FileItem) => {
    if (file.type === 'dir') return;
    setPreviewFile(file);
    setPreviewOpen(true);
    setPreviewLoading(true);
    setPreviewContent('');
    try {
      const res = await filesApi.download(file.id);
      const blob = res.data instanceof Blob ? res.data : new Blob([res.data]);
      const text = await blob.text();
      setPreviewContent(text);
    } catch {
      message.error('Không thể đọc nội dung tệp');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleSavePreview = async () => {
    if (!previewFile) return;
    setSavingContent(true);
    try {
      const blob = new Blob([previewContent], { type: previewFile.mime || 'text/plain' });
      await filesApi.updateContent(previewFile.id, blob);
      message.success(t('files.msgSuccessSaveFile'));
      setPreviewOpen(false);
      await loadFiles(currentParentId);
    } catch {
      message.error('Lưu tệp thất bại');
    } finally {
      setSavingContent(false);
    }
  };

  const handleOpenShare = async (file: FileItem) => {
    setShareFile(file);
    setShareOpen(true);
    setShareLoading(true);
    setShareData(null);
    try {
      const res = await filesApi.getShare(file.id);
      setShareData(res.data?.share || null);
    } catch {
      message.error('Không thể tải thông tin chia sẻ');
    } finally {
      setShareLoading(false);
    }
  };

  const handleUpdateShare = async (opts: { isActive?: boolean; regenerate?: boolean }) => {
    if (!shareFile) return;
    setShareLoading(true);
    try {
      const res = await filesApi.saveShare(shareFile.id, opts);
      setShareData(res.data?.share || null);
      message.success('Đã cập nhật liên kết chia sẻ');
    } catch {
      message.error('Cập nhật liên kết chia sẻ thất bại');
    } finally {
      setShareLoading(false);
    }
  };

  const handleContextMenu = (e: React.MouseEvent, record: FileItem) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedFile(record);
    setContextMenuState({ visible: true, x: e.clientX, y: e.clientY, isContainer: false });
  };

  const handleContainerContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    setContextMenuState({ visible: true, x: e.clientX, y: e.clientY, isContainer: true });
    setSelectedFile(null);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA' ||
        open || renameOpen || permOpen || previewOpen || shareOpen
      ) return;
      const cmdOrCtrl = navigator.platform.toUpperCase().indexOf('MAC') >= 0 ? e.metaKey : e.ctrlKey;
      if (cmdOrCtrl && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setSelectedRowKeys(currentFiles.map(f => f.key));
      } else if (cmdOrCtrl && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        handleCopy();
      } else if (cmdOrCtrl && e.key.toLowerCase() === 'x') {
        e.preventDefault();
        handleCut();
      } else if (cmdOrCtrl && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        handlePaste();
      } else if (e.key === 'Delete') {
        e.preventDefault();
        if (selectedRowKeys.length) {
          Modal.confirm({
            title: t('files.msgDeleteBatchConfirm').replace('{count}', String(selectedRowKeys.length)),
            onOk: handleDeleteBatch,
            okText: t('common.yes'),
            cancelText: t('common.no'),
            okButtonProps: { danger: true },
          });
        } else if (selectedFile) {
          Modal.confirm({
            title: t('files.msgDeleteSingleConfirm').replace('{name}', selectedFile.name),
            onOk: () => handleDelete(selectedFile.id),
            okText: t('common.yes'),
            cancelText: t('common.no'),
            okButtonProps: { danger: true },
          });
        }
      } else if (e.key === 'F2') {
        e.preventDefault();
        const item = selectedFile || currentFiles.find(f => f.key === selectedRowKeys[0]);
        if (item && selectedRowKeys.length <= 1) {
          setSelectedFile(item);
          renameForm.setFieldsValue({ newName: item.name });
          setRenameOpen(true);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const uploadProps: UploadProps = {
    beforeUpload: async (file) => {
      try {
        await filesApi.upload(file, file.name, currentParentId);
        message.success(t('files.msgSuccessUpload').replace('{name}', file.name));
        await loadFiles(currentParentId);
      } catch {
        message.error('Tải tệp lên thất bại');
      }
      return false;
    },
    showUploadList: false,
  };

  const hasSelection = selectedRowKeys.length > 0 || !!selectedFile;
  const canRename = selectedRowKeys.length === 1 || (selectedRowKeys.length === 0 && !!selectedFile);

  const columns = [
    {
      title: t('files.columnName'), dataIndex: 'name', key: 'name',
      render: (v: string, r: FileItem) => (
        <Space style={{ cursor: 'default' }} onContextMenu={(e) => handleContextMenu(e, r)}>
          {r.type === 'dir' ? <FolderOutlined style={{ color: '#FF9800', fontSize: 16 }} /> : <FileOutlined style={{ color: '#999', fontSize: 16 }} />}
          <Text style={{ color: r.type === 'dir' ? '#009688' : '#333', fontWeight: r.type === 'dir' ? 600 : 400 }}>{formatName(v, r.type)}</Text>
        </Space>
      ),
      sorter: (a: FileItem, b: FileItem) => a.name.localeCompare(b.name),
    },
    {
      title: t('files.columnType'), dataIndex: 'type', key: 'type',
      render: (v: string) => <Tag color={v === 'dir' ? 'orange' : 'default'} style={{ borderRadius: 4 }}>{v === 'dir' ? t('files.typeDir') : t('files.typeFile')}</Tag>,
    },
    {
      title: t('files.columnSize'), dataIndex: 'size', key: 'size',
      sorter: (a: FileItem, b: FileItem) => a.sizeBytes - b.sizeBytes,
    },
    { title: t('files.columnOwner'), dataIndex: 'owner', key: 'owner', render: (v: string) => <Text style={{ fontSize: 12 }}>{v}</Text> },
    { title: t('files.columnGroup'), dataIndex: 'group', key: 'group', render: (v: string) => <Text style={{ fontSize: 12 }}>{v}</Text> },
    { title: t('files.columnPermission'), dataIndex: 'permission', key: 'permission', render: (v: string) => <Text code style={{ fontSize: 12 }}>{v}</Text> },
    {
      title: t('files.columnFormat'), dataIndex: 'mime', key: 'mime',
      render: (_v: string, r: FileItem) => {
        if (r.type === 'dir') return <Text style={{ fontSize: 12, color: '#999' }}>File folder</Text>;
        const lastDot = r.name.lastIndexOf('.');
        const typeStr = lastDot >= 0 && r.name.length > lastDot + 1 ? `${r.name.substring(lastDot + 1).toUpperCase()} File` : 'File';
        return <Text style={{ fontSize: 12, color: '#999' }}>{typeStr}</Text>;
      },
    },
    { title: t('files.columnModified'), dataIndex: 'modified', key: 'modified', sorter: (a: FileItem, b: FileItem) => a.modified.localeCompare(b.modified) },
    {
      title: t('files.columnActions'), key: 'actions', width: 220,
      render: (_: any, r: FileItem) => (
        <Space size="small">
          <Dropdown menu={{
            items: [
              r.type === 'file' ? { key: 'preview', icon: <EyeOutlined />, label: t('files.preview'), onClick: () => handlePreview(r) } : null,
              { key: 'rename', icon: <EditOutlined />, label: t('files.rename'), onClick: () => { setSelectedFile(r); renameForm.setFieldsValue({ newName: r.name }); setRenameOpen(true); } },
              { key: 'copy', icon: <CopyOutlined />, label: t('files.copy'), onClick: () => handleCopy(r) },
              { key: 'cut', icon: <ScissorOutlined />, label: t('files.cut'), onClick: () => handleCut(r) },
              { key: 'compress', icon: <FileZipOutlined />, label: t('files.compress'), onClick: () => handleCompress(r) },
              isArchiveName(r.name) ? { key: 'extract', icon: <UnlockOutlined />, label: t('files.extract'), onClick: () => handleExtract(r) } : null,
              { key: 'permission', icon: <InfoCircleOutlined />, label: t('files.modalPermTitle'), onClick: () => { setSelectedFile(r); permForm.setFieldsValue({ permission: r.permission, owner: r.owner, group: r.group }); setPermOpen(true); } },
              r.type === 'file' ? { key: 'share', icon: <ShareAltOutlined />, label: 'Chia sẻ', onClick: () => handleOpenShare(r) } : null,
              { key: 'download', icon: <DownloadOutlined />, label: t('files.download'), onClick: () => handleDownload(r), disabled: r.type === 'dir' },
            ].filter(Boolean) as any,
          }}>
            <Button size="small">{t('common.action')} <span style={{ fontSize: 10 }}>▼</span></Button>
          </Dropdown>
          <Popconfirm
            title={t('files.msgDeleteSingleConfirm').replace('{name}', r.name)}
            placement="left"
            onConfirm={() => handleDelete(r.id)}
            okText={t('common.yes')}
            cancelText={t('common.no')}
          >
            <Tooltip title={t('common.delete')}>
              <Button size="small" danger icon={<DeleteOutlined />} />
            </Tooltip>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div className="win11-frame">
      {/* Command Bar */}
      <div className="win11-cmd-bar">
        <div className="win11-cmd-group">
          <button className="win11-cmd-btn" onClick={() => { form.resetFields(); form.setFieldsValue({ type: 'file' }); setOpen(true); }}>
            <PlusOutlined style={{ color: '#0078d4' }} /> {t('files.new')}
          </button>
          <Upload {...uploadProps}>
            <button type="button" className="win11-cmd-btn">
              <UploadOutlined style={{ color: '#009688' }} /> Upload
            </button>
          </Upload>
        </div>
        <div className="win11-cmd-group">
          <button className={`win11-cmd-btn ${!hasSelection ? 'disabled' : ''}`} disabled={!hasSelection} onClick={() => handleCut()}>
            <ScissorOutlined /> {t('files.cut')}
          </button>
          <button className={`win11-cmd-btn ${!hasSelection ? 'disabled' : ''}`} disabled={!hasSelection} onClick={() => handleCopy()}>
            <CopyOutlined /> {t('files.copy')}
          </button>
          <button className={`win11-cmd-btn ${!clipboard ? 'disabled' : ''}`} disabled={!clipboard} onClick={handlePaste}>
            <SnippetsOutlined /> {t('files.paste')}
          </button>
        </div>
        <div className="win11-cmd-group">
          <button
            className={`win11-cmd-btn ${!canRename ? 'disabled' : ''}`}
            disabled={!canRename}
            onClick={() => {
              const item = currentFiles.find(f => f.key === selectedRowKeys[0]) || selectedFile;
              if (item) {
                setSelectedFile(item);
                renameForm.setFieldsValue({ newName: item.name });
                setRenameOpen(true);
              }
            }}
          >
            <EditOutlined /> {t('files.rename')}
          </button>
          {hasSelection ? (
            <Popconfirm
              title={selectedRowKeys.length > 0 ? t('files.msgDeleteBatchConfirm').replace('{count}', String(selectedRowKeys.length)) : t('files.msgDeleteSingleConfirm').replace('{name}', selectedFile?.name || '')}
              description={t('files.msgDeleteBatchDesc')}
              onConfirm={() => {
                if (selectedRowKeys.length) handleDeleteBatch();
                else if (selectedFile) handleDelete(selectedFile.id);
              }}
              okText={t('common.delete')}
              cancelText={t('common.cancel')}
              okButtonProps={{ danger: true }}
            >
              <button className="win11-cmd-btn">
                <DeleteOutlined style={{ color: '#d13438' }} /> {t('files.delete')}
              </button>
            </Popconfirm>
          ) : (
            <button className="win11-cmd-btn disabled" disabled>
              <DeleteOutlined style={{ color: '#d13438' }} /> {t('files.delete')}
            </button>
          )}
          <button className="win11-cmd-btn" onClick={() => loadFiles(currentParentId)}>
            <ReloadOutlined /> {t('files.refresh')}
          </button>
        </div>
        <div className="win11-cmd-group" style={{ borderRight: 'none', marginLeft: 'auto' }}>
          <Dropdown menu={viewMenuProps} trigger={['click']}>
            <button className="win11-cmd-btn"><EyeOutlined style={{ color: '#0078d4' }} /> {t('files.display')}</button>
          </Dropdown>
          <Segmented
            options={[
              { label: <><UnorderedListOutlined /> {t('files.viewModeList')}</>, value: 'list' },
              { label: <><AppstoreOutlined /> {t('files.viewModeGrid')}</>, value: 'grid' },
            ]}
            value={viewMode}
            onChange={(v) => setViewMode(v as 'list' | 'grid')}
          />
        </div>
      </div>

      {/* Address Bar */}
      <div className="win11-address-bar">
        <button className="win11-nav-btn" onClick={handleGoBack} disabled={crumbs.length <= 1}><ArrowLeftOutlined /></button>
        <button className="win11-nav-btn" onClick={handleGoForward} disabled={forwardStack.length === 0}><ArrowRightOutlined /></button>

        <div
          className="win11-path-container"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setPathInput(currentPathStr);
              setIsEditingPath(true);
            }
          }}
        >
          {isEditingPath ? (
            <>
              <FolderOutlined style={{ color: '#FF9800', marginRight: 8 }} />
              <input
                autoFocus
                value={pathInput}
                onChange={(e) => setPathInput(e.target.value)}
                onBlur={() => setIsEditingPath(false)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handlePathInputSubmit(pathInput);
                  else if (e.key === 'Escape') setIsEditingPath(false);
                }}
                style={{ width: '100%', border: 'none', outline: 'none', background: 'transparent', fontSize: 13 }}
              />
            </>
          ) : (
            <>
              <FolderOutlined style={{ color: '#FF9800', marginRight: 8 }} />
              <div style={{ display: 'flex', alignItems: 'center', height: '100%' }}>
                {crumbs.map((c, i) => (
                  <React.Fragment key={c.id ?? 'root'}>
                    <span
                      className="win11-breadcrumb-item"
                      onClick={(e) => { e.stopPropagation(); handleBreadcrumbClick(i); }}
                    >
                      {c.name}
                    </span>
                    {i < crumbs.length - 1 && (
                      <span className="win11-breadcrumb-separator">
                        <RightOutlined style={{ fontSize: 10 }} />
                      </span>
                    )}
                  </React.Fragment>
                ))}
              </div>
              <div
                style={{ flex: 1, height: '100%', cursor: 'text' }}
                onClick={() => {
                  setPathInput(currentPathStr);
                  setIsEditingPath(true);
                }}
              />
            </>
          )}
        </div>

        <input
          type="text"
          className="win11-search-input"
          placeholder={t('files.searchPlaceholder').replace('{path}', crumbs[crumbs.length - 1]?.name || 'Root')}
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{ paddingLeft: 8, outline: 'none' }}
        />
      </div>

      {/* Main Area */}
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
        <div
          className="win11-main"
          onDragStart={(e) => e.preventDefault()}
          onContextMenu={handleContainerContextMenu}
        >
          {viewMode === 'grid' ? (
            <div style={{ padding: '12px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: '12px' }}>
                {currentFiles.map(item => (
                  <div key={item.key}>
                    <Card
                      size="small"
                      hoverable
                      styles={{ body: { padding: '14px 10px', textAlign: 'center' as const } }}
                      className={`win11-grid-item ${selectedRowKeys.includes(item.key) ? 'selected' : ''}`}
                      data-key={item.key}
                      onMouseDown={(e) => {
                        if (e.button !== 0) return;
                        handleRowClick(e, item);
                      }}
                      onDoubleClick={() => item.type === 'dir' ? navigateToFolder(item) : handlePreview(item)}
                      onContextMenu={(e) => handleContextMenu(e, item)}
                    >
                      {item.type === 'dir' ? <FolderOutlined style={{ fontSize: 32, color: '#FF9800' }} /> : <FileOutlined style={{ fontSize: 32, color: '#999' }} />}
                      <div style={{ marginTop: 8, fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{formatName(item.name, item.type)}</div>
                      <div style={{ fontSize: 11, color: '#999' }}>{item.type === 'dir' ? t('files.typeDir') : item.size}</div>
                    </Card>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <KTable
              className="win11-table"
              viewKeyPrefix={`files-${currentPathStr}`}
              dataSource={currentFiles}
              columns={columns}
              loading={loading}
              pagination={false}
              size="middle"
              locale={{ emptyText: t('common.emptyFolder') }}
              rowSelection={showCheckboxes ? { selectedRowKeys, onChange: setSelectedRowKeys, columnWidth: 24 } : undefined}
              rowClassName={(record: FileItem) => selectedRowKeys.includes(record.key) ? 'ant-table-row-selected' : ''}
              onRow={(record: FileItem) => ({
                onMouseDown: (e) => {
                  if (e.button !== 0) return;
                  const target = e.target as HTMLElement;
                  if (
                    target.closest('.ant-checkbox-wrapper') ||
                    target.closest('.ant-checkbox') ||
                    target.closest('button') ||
                    target.closest('.ant-dropdown') ||
                    target.closest('.custom-dropdown-menu') ||
                    target.closest('.ant-table-selection-column')
                  ) {
                    return;
                  }
                  handleRowClick(e, record);
                },
                onDoubleClick: () => record.type === 'dir' ? navigateToFolder(record) : handlePreview(record),
                onContextMenu: (e: React.MouseEvent) => handleContextMenu(e, record),
              })}
            />
          )}

          <div ref={setBoundEl} style={{ position: 'fixed', pointerEvents: 'none', opacity: 0, zIndex: -1 }} />
          <Selecto
            dragContainer=".win11-main"
            boundContainer={viewMode === 'list' ? (boundEl ?? undefined) : '.win11-main'}
            dragCondition={(e) => {
              const target = e.inputEvent.target as HTMLElement;
              if (
                target.closest('.ant-table-thead') ||
                target.closest('button') ||
                target.closest('.ant-select') ||
                target.closest('.ant-dropdown') ||
                target.closest('.custom-dropdown-menu') ||
                target.closest('.ant-checkbox-wrapper') ||
                target.closest('.ant-table-selection-column') ||
                target.closest('input')
              ) {
                return false;
              }
              const mainEl = document.querySelector('.win11-main');
              return mainEl ? mainEl.contains(target) : false;
            }}
            scrollOptions={{
              container: () => document.querySelector('.win11-main') as HTMLElement,
              threshold: 30,
              throttleTime: 30,
              getScrollPosition: () => {
                const el = document.querySelector('.win11-main') as HTMLElement;
                return [el?.scrollLeft ?? 0, el?.scrollTop ?? 0];
              },
            }}
            onScroll={({ direction }) => {
              const el = document.querySelector('.win11-main') as HTMLElement;
              if (el) el.scrollBy(direction[0] * 10, direction[1] * 10);
            }}
            selectableTargets={['.ant-table-row', '.win11-grid-item']}
            hitRate={0}
            selectByClick={false}
            selectFromInside={true}
            toggleContinueSelect={['shift']}
            onDragStart={() => {
              isDraggingRef.current = false;
              document.body.style.overflow = 'hidden';
              document.documentElement.style.overflow = 'hidden';
            }}
            onDrag={() => { isDraggingRef.current = true; }}
            onDragEnd={() => {
              document.body.style.overflow = '';
              document.documentElement.style.overflow = '';
              setTimeout(() => { isDraggingRef.current = false; }, 100);
            }}
            onSelect={(e) => {
              if (!isDraggingRef.current) return;
              const keys = e.selected.map(el => (
                el.classList.contains('win11-grid-item') ? el.getAttribute('data-key') : el.getAttribute('data-row-key')
              )).filter(Boolean) as React.Key[];
              setSelectedRowKeys(keys);
            }}
          />
        </div>
      </div>

      {/* Batch Actions Footer */}
      <div className="win11-footer" style={{ padding: '12px 16px', borderTop: '1px solid #f0f0f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#ffffff', flexShrink: 0 }}>
        <Space size={4}>
          <Checkbox
            style={{ marginLeft: 0, marginRight: 10 }}
            indeterminate={selectedRowKeys.length > 0 && selectedRowKeys.length < currentFiles.length}
            checked={currentFiles.length > 0 && selectedRowKeys.length === currentFiles.length}
            onChange={(e) => setSelectedRowKeys(e.target.checked ? currentFiles.map(d => d.key) : [])}
          />
          <Select
            size="small"
            value={batchAction || undefined}
            onChange={(val) => setBatchAction(val || '')}
            style={{ width: 165 }}
            placeholder={t('files.batchPlaceholder')}
            options={[
              { value: 'copy', label: <Space><CopyOutlined /> {t('files.copy')}</Space> },
              { value: 'cut', label: <Space><ScissorOutlined /> {t('files.cut')}</Space> },
              { value: 'compress', label: <Space><FileZipOutlined /> {t('files.compress')}</Space> },
              { value: 'delete', label: <Space><DeleteOutlined /> {t('files.delete')}</Space> },
            ]}
          />
          <Button size="small" type={batchAction && selectedRowKeys.length > 0 ? 'primary' : 'default'} onClick={handleExecuteBatch}>
            {t('files.batchExecute')}
          </Button>
        </Space>
        <Text style={{ fontSize: 12, color: '#64748b' }}>
          {currentFiles.length} items{selectedRowKeys.length > 0 ? ` • ${selectedRowKeys.length} selected` : ''}
        </Text>
      </div>

      {/* New File/Folder Modal */}
      <Modal title={t('files.modalNewTitle')} open={open} onOk={handleCreateNew} onCancel={() => setOpen(false)} okText={t('files.new')} cancelText={t('common.cancel')}>
        <Form form={form} layout="vertical" initialValues={{ type: 'file' }}>
          <Form.Item name="type" label={t('files.modalNewType')} rules={[{ required: true }]}>
            <Select options={[{ label: t('files.modalNewTypeFile'), value: 'file' }, { label: t('files.modalNewTypeDir'), value: 'dir' }]} />
          </Form.Item>
          <Form.Item name="name" label={t('files.modalNewName')} rules={[{ required: true, message: t('files.validationNameRequired') }]}>
            <Input placeholder={t('files.modalNewNamePlaceholder')} />
          </Form.Item>
        </Form>
      </Modal>

      {/* Rename Modal */}
      <Modal title={t('files.modalRenameTitle')} open={renameOpen} onOk={handleRename} onCancel={() => setRenameOpen(false)} okText={t('common.save')} cancelText={t('common.cancel')}>
        <Form form={renameForm} layout="vertical">
          <Form.Item name="newName" label={t('files.modalRenameNewName')} rules={[{ required: true, message: t('files.validationNewNameRequired') }]}>
            <Input placeholder={t('files.modalRenamePlaceholder')} />
          </Form.Item>
        </Form>
      </Modal>

      {/* Permission Modal */}
      <Modal title={t('files.modalPermTitle')} open={permOpen} onOk={handlePermission} onCancel={() => setPermOpen(false)} okText={t('common.save')} cancelText={t('common.cancel')}>
        <Form form={permForm} layout="vertical">
          <Form.Item name="permission" label={`${t('files.columnPermission')} (ex: 755, 644)`}><Input placeholder="755" /></Form.Item>
          <Form.Item name="owner" label={t('common.owner')}><Input placeholder="www-data" /></Form.Item>
          <Form.Item name="group" label={t('common.group')}><Input placeholder="www-data" /></Form.Item>
        </Form>
      </Modal>

      {/* Preview / Editor Modal */}
      <Modal
        title={<Space><FileOutlined style={{ color: '#1890ff' }} /> <Text strong>{previewFile?.name}</Text></Space>}
        open={previewOpen}
        onCancel={() => setPreviewOpen(false)}
        footer={[
          <Button key="close" onClick={() => setPreviewOpen(false)}>{t('common.close')}</Button>,
          <Button key="save" type="primary" loading={savingContent} icon={<SaveOutlined />} onClick={handleSavePreview}>{t('common.saveChanges')}</Button>,
        ]}
        width={900}
        style={{ top: 20 }}
      >
        {previewFile && (
          <div style={{ display: 'flex', flexDirection: 'column', height: '65vh', marginTop: 12 }}>
            <div style={{ flex: 1, background: '#1e1e1e', borderRadius: 8, padding: 2, display: 'flex', flexDirection: 'column', boxShadow: 'inset 0 0 10px rgba(0,0,0,0.5)' }}>
              <div style={{ display: 'flex', background: '#2d2d2d', padding: '6px 16px', borderTopLeftRadius: 8, borderTopRightRadius: 8, color: '#9cdcfe', fontSize: 13, fontFamily: 'Consolas, Monaco, monospace' }}>
                {previewFile.name}
              </div>
              {previewLoading ? (
                <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Spin />
                </div>
              ) : (
                <textarea
                  key={previewFile.id}
                  style={{ flex: 1, padding: 16, border: 'none', outline: 'none', resize: 'none', fontFamily: 'Consolas, Monaco, monospace', fontSize: 14, lineHeight: '1.6', color: '#d4d4d4', background: '#1e1e1e', borderBottomLeftRadius: 8, borderBottomRightRadius: 8 }}
                  value={previewContent}
                  onChange={(e) => setPreviewContent(e.target.value)}
                />
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Share Modal */}
      <Modal
        title={<Space><ShareAltOutlined style={{ color: '#009688' }} /> <Text strong>Chia sẻ: {shareFile?.name}</Text></Space>}
        open={shareOpen}
        onCancel={() => setShareOpen(false)}
        footer={[
          <Button key="close" onClick={() => setShareOpen(false)}>{t('common.close')}</Button>,
        ]}
      >
        <Spin spinning={shareLoading}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text>Kích hoạt liên kết chia sẻ công khai</Text>
              <Switch
                checked={!!shareData?.isActive}
                onChange={(checked) => handleUpdateShare({ isActive: checked })}
              />
            </div>
            {shareData && (
              <>
                <Input value={shareData.url} readOnly />
                <Space>
                  <Button
                    size="small"
                    type="primary"
                    icon={<CopyOutlined />}
                    onClick={() => {
                      navigator.clipboard?.writeText(shareData.url);
                      message.success('Đã sao chép liên kết');
                    }}
                  >
                    Sao chép link
                  </Button>
                  <Button size="small" icon={<ReloadOutlined />} onClick={() => handleUpdateShare({ isActive: shareData.isActive, regenerate: true })}>
                    Tạo lại token
                  </Button>
                </Space>
              </>
            )}
          </div>
        </Spin>
      </Modal>

      {/* Context Menu */}
      {contextMenuState?.visible && (contextMenuState.isContainer || selectedFile) && (
        <Dropdown
          key={`${contextMenuState.x}-${contextMenuState.y}-${contextMenuState.isContainer ? 'container' : 'file'}`}
          open={true}
          menu={{
            items: contextMenuState.isContainer ? [
              { key: 'new', icon: <PlusOutlined />, label: t('files.new'), onClick: () => { form.resetFields(); form.setFieldsValue({ type: 'file' }); setOpen(true); } },
              { key: 'paste', icon: <SnippetsOutlined />, label: t('files.paste'), disabled: !clipboard, onClick: handlePaste },
              { type: 'divider' },
              { key: 'refresh', icon: <ReloadOutlined />, label: t('files.refresh'), onClick: () => loadFiles(currentParentId) },
            ] : selectedFile ? [
              selectedFile.type === 'file' ? { key: 'preview', icon: <EyeOutlined />, label: t('files.preview'), onClick: () => handlePreview(selectedFile) } : null,
              { key: 'rename', icon: <EditOutlined />, label: t('files.rename'), onClick: () => { renameForm.setFieldsValue({ newName: selectedFile.name }); setRenameOpen(true); } },
              { key: 'copy', icon: <CopyOutlined />, label: t('files.copy'), onClick: () => handleCopy(selectedFile) },
              { key: 'cut', icon: <ScissorOutlined />, label: t('files.cut'), onClick: () => handleCut(selectedFile) },
              { key: 'compress', icon: <FileZipOutlined />, label: t('files.compress'), onClick: () => handleCompress(selectedFile) },
              isArchiveName(selectedFile.name) ? { key: 'extract', icon: <UnlockOutlined />, label: t('files.extract'), onClick: () => handleExtract(selectedFile) } : null,
              { key: 'permission', icon: <InfoCircleOutlined />, label: t('files.modalPermTitle'), onClick: () => { permForm.setFieldsValue({ permission: selectedFile.permission, owner: selectedFile.owner, group: selectedFile.group }); setPermOpen(true); } },
              selectedFile.type === 'file' ? { key: 'share', icon: <ShareAltOutlined />, label: 'Chia sẻ', onClick: () => handleOpenShare(selectedFile) } : null,
              { type: 'divider' },
              { key: 'download', icon: <DownloadOutlined />, label: t('files.download'), onClick: () => handleDownload(selectedFile), disabled: selectedFile.type === 'dir' },
              {
                key: 'delete', icon: <DeleteOutlined />, danger: true, label: t('files.delete'),
                onClick: () => {
                  Modal.confirm({
                    title: t('files.msgDeleteSingleConfirm').replace('{name}', selectedFile.name),
                    onOk: () => handleDelete(selectedFile.id),
                    okText: t('common.yes'),
                    cancelText: t('common.no'),
                  });
                },
              },
            ].filter(Boolean) as any : [],
          }}
        >
          <div style={{ position: 'fixed', left: contextMenuState.x, top: contextMenuState.y, width: 1, height: 1, zIndex: 9999 }} />
        </Dropdown>
      )}
    </div>
  );
};

export default Files;
