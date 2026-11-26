import React, { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import {
  Button,
  Tag,
  Space,
  Typography,
  message,
  Modal,
  Form,
  Input,
  Select,
  Popconfirm,
  Dropdown,
  Segmented,
  Tooltip,
  Upload,
  Checkbox,
  Card,
  AutoComplete,
} from '../custom-ui';
import {
  FolderOutlined,
  FileOutlined,
  UploadOutlined,
  DownloadOutlined,
  DeleteOutlined,
  PlusOutlined,
  EditOutlined,
  CopyOutlined,
  ScissorOutlined,
  FileZipOutlined,
  UnlockOutlined,
  EyeOutlined,
  AppstoreOutlined,
  UnorderedListOutlined,
  ReloadOutlined,
  InfoCircleOutlined,
  ArrowLeftOutlined,
  ArrowRightOutlined,
  SnippetsOutlined,
  CheckOutlined,
  RightOutlined,
  SaveOutlined,
} from '@ant-design/icons';
import { KTable } from '../components/KTable';
import type { UploadProps } from '../custom-ui';
import Selecto from 'react-selecto';
import { useLanguage } from '../context/LanguageContext';
import { filesApi } from '../api/endpoints';

const { Text } = Typography;

interface FileItem {
  key: string;
  name: string;
  type: 'dir' | 'file';
  size: string;
  sizeBytes?: number;
  modified: string;
  owner?: string;
  group?: string;
  permission?: string;
  mime?: string;
}

const Files: React.FC = () => {
  const { t } = useLanguage();
  const [path, setPath] = useState<string[]>(['Root']);
  const [forwardStack, setForwardStack] = useState<string[][]>([]);
  const [showCheckboxes, setShowCheckboxes] = useState(false);
  const [showExtensions, setShowExtensions] = useState(true);

  const isDraggingRef = useRef(false);
  const [boundEl, setBoundEl] = useState<HTMLDivElement | null>(null);

  const formatName = (name: string, type: 'dir' | 'file') => {
    if (type === 'dir' || showExtensions) return name;
    const lastDot = name.lastIndexOf('.');
    return lastDot > 0 ? name.substring(0, lastDot) : name;
  };

  const viewMenuProps = {
    items: [
      {
        key: 'checkboxes',
        label: (
          <span>
            {showCheckboxes ? (
              <CheckOutlined style={{ marginRight: 8 }} />
            ) : (
              <span style={{ width: 22, display: 'inline-block' }} />
            )}
            {t('files.menuCheckboxes')}
          </span>
        ),
        onClick: () => setShowCheckboxes(!showCheckboxes),
      },
      {
        key: 'extensions',
        label: (
          <span>
            {showExtensions ? (
              <CheckOutlined style={{ marginRight: 8 }} />
            ) : (
              <span style={{ width: 22, display: 'inline-block' }} />
            )}
            {t('files.menuExtensions')}
          </span>
        ),
        onClick: () => setShowExtensions(!showExtensions),
      },
    ],
  };

  const [fsCache, setFsCache] = useState<Record<string, FileItem[]>>({});
  const [open, setOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [permOpen, setPermOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewFile, setPreviewFile] = useState<FileItem | null>(null);
  const [previewContent, setPreviewContent] = useState('');
  const [previewSaving, setPreviewSaving] = useState(false);
  const [selectedFile, setSelectedFile] = useState<FileItem | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [search, setSearch] = useState('');
  const [form] = Form.useForm();
  const [renameForm] = Form.useForm();
  const [permForm] = Form.useForm();
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [batchAction, setBatchAction] = useState<string>('');
  const [clipboard, setClipboard] = useState<{ action: 'copy' | 'cut'; paths: string[] } | null>(null);
  const [contextMenuState, setContextMenuState] = useState<{
    visible: boolean;
    x: number;
    y: number;
    isContainer?: boolean;
  } | null>(null);

  const [isEditingPath, setIsEditingPath] = useState(false);
  const [pathInput, setPathInput] = useState('');
  const [recentPaths, setRecentPaths] = useState<string[]>(() => {
    const saved = localStorage.getItem('minepanel_recent_paths');
    return saved ? JSON.parse(saved) : ['/', '/plugins', '/world', '/logs', '/backups'];
  });

  const getCurrentPathString = useCallback(() => {
    return path.length <= 1 ? '/' : '/' + path.slice(1).join('/');
  }, [path]);

  const currentPathStr = getCurrentPathString();

  const loadDirectory = useCallback(
    async (dirPath: string, showToast = false) => {
      try {
        const res = await filesApi.list(dirPath);
        const items: FileItem[] = res.data?.items || [];
        setFsCache((prev) => ({
          ...prev,
          [dirPath]: items,
        }));
        if (showToast) {
          message.success(t('files.msgSuccessRefresh'));
        }
      } catch (err: any) {
        const apiMsg = err?.response?.data?.message;
        message.error(Array.isArray(apiMsg) ? apiMsg.join(', ') : apiMsg || 'Không thể đọc thư mục');
      }
    },
    [t],
  );

  useEffect(() => {
    loadDirectory(currentPathStr);
    if (currentPathStr !== '/') {
      loadDirectory('/');
    }
  }, [currentPathStr, loadDirectory]);

  // Update invisible bound div: top=thead top, bottom=win11-main bottom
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
    if (mainEl) {
      mainEl.addEventListener('scroll', update);
    }
    return () => {
      window.removeEventListener('resize', update);
      if (mainEl) {
        mainEl.removeEventListener('scroll', update);
      }
    };
  }, [boundEl, viewMode]);

  const handlePathInputSubmit = async (val: string) => {
    let cleanPath = (val || '').trim();
    if (!cleanPath.startsWith('/')) cleanPath = '/' + cleanPath;
    if (cleanPath.endsWith('/') && cleanPath !== '/') cleanPath = cleanPath.slice(0, -1);

    try {
      await filesApi.list(cleanPath);
      const parts = cleanPath === '/' ? ['Root'] : ['Root', ...cleanPath.split('/').filter(Boolean)];
      const newRecent = [cleanPath, ...recentPaths.filter((p) => p !== cleanPath)].slice(0, 10);
      setRecentPaths(newRecent);
      localStorage.setItem('minepanel_recent_paths', JSON.stringify(newRecent));
      setForwardStack([]);
      setPath(parts);
      setSelectedRowKeys([]);
      setIsEditingPath(false);
    } catch (err: any) {
      message.error(err?.response?.data?.message || `Thư mục ${cleanPath} không tồn tại`);
    }
  };

  useEffect(() => {
    if (!contextMenuState?.visible) return;
    const closeContextMenu = () => setContextMenuState(null);
    window.addEventListener('click', closeContextMenu);
    return () => window.removeEventListener('click', closeContextMenu);
  }, [contextMenuState?.visible]);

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
        target.closest('.ant-select') ||
        target.closest('.ant-select-dropdown') ||
        target.closest('.ant-checkbox-wrapper') ||
        target.closest('.ant-table-thead') ||
        target.closest('.ant-pagination')
      ) {
        return;
      }

      const mainEl = document.querySelector('.win11-main');
      if (mainEl) {
        const rect = mainEl.getBoundingClientRect();
        const isClickOnScrollbar =
          e.clientX > rect.left + mainEl.clientWidth ||
          e.clientY > rect.top + mainEl.clientHeight;
        if (isClickOnScrollbar && mainEl.contains(target)) return;
      }

      setSelectedRowKeys((prev) => (prev.length > 0 ? [] : prev));
      setLastSelectedKey((prev) => (prev !== null ? null : prev));
    };

    window.addEventListener('mousedown', handleGlobalClick);
    return () => window.removeEventListener('mousedown', handleGlobalClick);
  }, []);

  const currentFiles = useMemo(() => {
    const list = fsCache[currentPathStr] || [];
    if (!search) return list;
    const q = search.toLowerCase();
    return list.filter((f) => f.name.toLowerCase().includes(q));
  }, [fsCache, currentPathStr, search]);

  const [lastSelectedKey, setLastSelectedKey] = useState<React.Key | null>(null);

  const handleRowClick = (e: React.MouseEvent, record: FileItem) => {
    const { ctrlKey, metaKey, shiftKey } = e;

    if (shiftKey && lastSelectedKey) {
      const nodes = document.querySelectorAll('.win11-main .ant-table-row, .win11-main .win11-grid-item');
      const keysInView = Array.from(nodes)
        .map((el) => (el as HTMLElement).dataset.rowKey || (el as HTMLElement).dataset.key)
        .filter(Boolean) as string[];

      const startIndex = keysInView.indexOf(String(lastSelectedKey));
      const endIndex = keysInView.indexOf(String(record.key));

      if (startIndex !== -1 && endIndex !== -1) {
        const min = Math.min(startIndex, endIndex);
        const max = Math.max(startIndex, endIndex);
        const rangeKeys = keysInView.slice(min, max + 1);

        if (ctrlKey || metaKey) {
          const newKeys = new Set([...selectedRowKeys, ...rangeKeys]);
          setSelectedRowKeys(Array.from(newKeys));
        } else {
          setSelectedRowKeys(rangeKeys);
        }
      }
      return;
    }

    if (ctrlKey || metaKey) {
      if (selectedRowKeys.includes(record.key)) {
        setSelectedRowKeys(selectedRowKeys.filter((k) => k !== record.key));
      } else {
        setSelectedRowKeys([...selectedRowKeys, record.key]);
      }
    } else {
      setSelectedRowKeys([record.key]);
    }
    setLastSelectedKey(record.key);
    setSelectedFile(record);
  };

  const handleNavigate = (dirName: string) => {
    setForwardStack([]);
    setSelectedRowKeys([]);
    setPath((prev) => [...prev, dirName]);
  };

  const handleBreadcrumbClick = (index: number) => {
    setForwardStack([]);
    setSelectedRowKeys([]);
    setPath((prev) => prev.slice(0, index + 1));
  };

  const handleGoBack = () => {
    if (path.length > 1) {
      setForwardStack((prev) => [path, ...prev]);
      setSelectedRowKeys([]);
      setPath((prev) => prev.slice(0, -1));
    }
  };

  const handleGoForward = () => {
    if (forwardStack.length > 0) {
      const [nextPath, ...rest] = forwardStack;
      setForwardStack(rest);
      setSelectedRowKeys([]);
      setPath(nextPath);
    }
  };

  const handleDelete = async (key: string) => {
    try {
      await filesApi.deleteItems([key]);
      await loadDirectory(currentPathStr);
      setSelectedRowKeys((prev) => prev.filter((k) => k !== key));
      if (selectedFile?.key === key) setSelectedFile(null);
      message.success(t('files.msgSuccessDelete'));
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Không thể xóa mục đã chọn');
    }
  };

  const handleDeleteBatch = async () => {
    if (!selectedRowKeys.length) return;
    try {
      const count = selectedRowKeys.length;
      await filesApi.deleteItems(selectedRowKeys.map(String));
      await loadDirectory(currentPathStr);
      setSelectedRowKeys([]);
      setSelectedFile(null);
      message.success(t('files.msgSuccessDeleteBatch').replace('{count}', String(count)));
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Không thể xóa hàng loạt');
    }
  };

  const handleDownload = async (file: FileItem) => {
    if (file.type === 'dir') return;
    message.loading({ content: t('files.msgLoadingDownload').replace('{name}', file.name), key: 'dl_file' });
    try {
      await filesApi.downloadBlob(file.key, file.name);
      message.success({
        content: t('files.msgSuccessDownload').replace('{name}', file.name),
        key: 'dl_file',
        duration: 2,
      });
    } catch (err: any) {
      message.error({
        content: err?.response?.data?.message || 'Không thể tải xuống tệp',
        key: 'dl_file',
      });
    }
  };

  const handleCreateNew = async () => {
    const values = await form.validateFields();
    const cleanName = (values.name || '').trim();
    if (!cleanName) {
      message.warning(t('files.validationNameRequired'));
      return;
    }
    try {
      await filesApi.create({
        parentPath: currentPathStr,
        name: cleanName,
        type: values.type === 'dir' ? 'directory' : 'file',
      });
      await loadDirectory(currentPathStr);
      message.success(
        values.type === 'file' ? t('files.msgSuccessCreateFile') : t('files.msgSuccessCreateDir'),
      );
      form.resetFields();
      setOpen(false);
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Không thể tạo mục mới');
    }
  };

  const handleRename = async () => {
    const values = await renameForm.validateFields();
    if (!selectedFile) return;
    const cleanNewName = (values.newName || '').trim();
    if (!cleanNewName) {
      message.warning(t('files.validationNewNameRequired'));
      return;
    }
    try {
      await filesApi.rename(selectedFile.key, cleanNewName);
      await loadDirectory(currentPathStr);
      message.success(t('files.msgSuccessRename'));
      setRenameOpen(false);
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Không thể đổi tên');
    }
  };

  const handlePermission = async () => {
    const values = await permForm.validateFields();
    if (!selectedFile) return;
    const mode = String(values.permission || '644').trim();
    try {
      await filesApi.chmod(selectedFile.key, mode);
      await loadDirectory(currentPathStr);
      message.success(t('files.msgSuccessPermission'));
      setPermOpen(false);
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Không thể cập nhật phân quyền');
    }
  };

  const getTargetKeys = (explicitFile?: FileItem): string[] => {
    if (explicitFile) return [explicitFile.key];
    if (selectedRowKeys.length > 0) return selectedRowKeys.map(String);
    if (selectedFile) return [selectedFile.key];
    return [];
  };

  const handleCompress = async (explicitFile?: FileItem) => {
    const targets = getTargetKeys(explicitFile);
    if (!targets.length) {
      message.warning(t('files.msgSelectAtLeastOne'));
      return;
    }
    message.loading({ content: t('files.msgLoadingCompress'), key: 'compress' });
    try {
      await filesApi.compress(targets, currentPathStr);
      await loadDirectory(currentPathStr);
      message.success({ content: t('files.msgSuccessCompress'), key: 'compress', duration: 2 });
    } catch (err: any) {
      message.error({
        content: err?.response?.data?.message || 'Không thể nén tệp',
        key: 'compress',
      });
    }
  };

  const handleExtract = async (explicitFile?: FileItem) => {
    const target = explicitFile || selectedFile;
    if (!target) return;
    message.loading({
      content: t('files.msgLoadingExtract').replace('{name}', target.name),
      key: 'extract',
    });
    try {
      await filesApi.extract(target.key, currentPathStr);
      await loadDirectory(currentPathStr);
      message.success({ content: t('files.msgSuccessExtract'), key: 'extract', duration: 2 });
    } catch (err: any) {
      message.error({
        content: err?.response?.data?.message || 'Không thể giải nén tệp',
        key: 'extract',
      });
    }
  };

  const handleCopy = (explicitFile?: FileItem) => {
    const targets = getTargetKeys(explicitFile);
    if (targets.length) {
      setClipboard({ action: 'copy', paths: targets });
      message.success(t('files.msgClipboardCopied'));
    }
  };

  const handleCut = (explicitFile?: FileItem) => {
    const targets = getTargetKeys(explicitFile);
    if (targets.length) {
      setClipboard({ action: 'cut', paths: targets });
      message.success(t('files.msgClipboardCut'));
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

  const handlePaste = async () => {
    if (!clipboard || !clipboard.paths.length) return;
    try {
      if (clipboard.action === 'copy') {
        await filesApi.copy(clipboard.paths, currentPathStr);
      } else {
        await filesApi.move(clipboard.paths, currentPathStr);
      }
      await loadDirectory(currentPathStr);
      setClipboard(null);
      message.success(t('files.msgSuccessPaste'));
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Không thể dán vào thư mục này');
    }
  };

  const handlePreview = async (file: FileItem) => {
    if (file.type === 'dir') return;
    try {
      const res = await filesApi.getContent(file.key);
      setPreviewFile(file);
      setPreviewContent(res.data?.content ?? '');
      setPreviewOpen(true);
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Không thể đọc nội dung tệp');
    }
  };

  const handleSavePreview = async () => {
    if (!previewFile) return;
    setPreviewSaving(true);
    try {
      await filesApi.saveContent(previewFile.key, previewContent);
      await loadDirectory(currentPathStr);
      message.success(t('files.msgSuccessSaveFile'));
      setPreviewOpen(false);
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Không thể lưu nội dung tệp');
    } finally {
      setPreviewSaving(false);
    }
  };

  function handleContextMenu(e: React.MouseEvent, record: FileItem) {
    e.preventDefault();
    e.stopPropagation();
    setSelectedFile(record);
    setContextMenuState({ visible: true, x: e.clientX, y: e.clientY, isContainer: false });
  }

  function handleContainerContextMenu(e: React.MouseEvent) {
    e.preventDefault();
    setContextMenuState({ visible: true, x: e.clientX, y: e.clientY, isContainer: true });
    setSelectedFile(null);
  }

  const keyDownHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyDownHandlerRef.current = (e: KeyboardEvent) => {
    if (
      document.activeElement?.tagName === 'INPUT' ||
      document.activeElement?.tagName === 'TEXTAREA' ||
      open ||
      renameOpen ||
      permOpen ||
      previewOpen
    )
      return;
    const cmdOrCtrl =
      navigator.platform.toUpperCase().indexOf('MAC') >= 0 ? e.metaKey : e.ctrlKey;

    if (cmdOrCtrl && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      setSelectedRowKeys(currentFiles.map((f) => f.key));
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
          title: t('files.msgDeleteBatchConfirm').replace(
            '{count}',
            String(selectedRowKeys.length),
          ),
          onOk: handleDeleteBatch,
          okText: t('common.yes'),
          cancelText: t('common.no'),
          okButtonProps: { danger: true },
        });
      } else if (selectedFile) {
        Modal.confirm({
          title: t('files.msgDeleteSingleConfirm').replace('{name}', selectedFile.name),
          onOk: () => handleDelete(selectedFile.key),
          okText: t('common.yes'),
          cancelText: t('common.no'),
          okButtonProps: { danger: true },
        });
      }
    } else if (e.key === 'F2') {
      e.preventDefault();
      const item = selectedFile || currentFiles.find((f) => f.key === selectedRowKeys[0]);
      if (item && selectedRowKeys.length <= 1) {
        setSelectedFile(item);
        renameForm.setFieldsValue({ newName: item.name });
        setRenameOpen(true);
      }
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => keyDownHandlerRef.current(e);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const columns = [
    {
      title: t('files.columnName'),
      dataIndex: 'name',
      key: 'name',
      render: (v: string, r: FileItem) => (
        <Space style={{ cursor: 'default' }} onContextMenu={(e) => handleContextMenu(e, r)}>
          {r.type === 'dir' ? (
            <FolderOutlined style={{ color: '#FF9800', fontSize: 16 }} />
          ) : (
            <FileOutlined style={{ color: '#999', fontSize: 16 }} />
          )}
          <Text
            style={{
              color: r.type === 'dir' ? '#009688' : '#333',
              fontWeight: r.type === 'dir' ? 600 : 400,
            }}
          >
            {formatName(v, r.type)}
          </Text>
        </Space>
      ),
      sorter: (a: FileItem, b: FileItem) => a.name.localeCompare(b.name),
    },
    {
      title: t('files.columnType'),
      dataIndex: 'type',
      key: 'type',
      render: (v: string) => (
        <Tag color={v === 'dir' ? 'orange' : 'default'} style={{ borderRadius: 4 }}>
          {v === 'dir' ? t('files.typeDir') : t('files.typeFile')}
        </Tag>
      ),
    },
    {
      title: t('files.columnSize'),
      dataIndex: 'size',
      key: 'size',
      sorter: (a: FileItem, b: FileItem) => (a.sizeBytes || 0) - (b.sizeBytes || 0),
    },
    {
      title: t('files.columnOwner'),
      dataIndex: 'owner',
      key: 'owner',
      render: (v: string) => <Text style={{ fontSize: 12 }}>{v}</Text>,
    },
    {
      title: t('files.columnGroup'),
      dataIndex: 'group',
      key: 'group',
      render: (v: string) => <Text style={{ fontSize: 12 }}>{v}</Text>,
    },
    {
      title: t('files.columnPermission'),
      dataIndex: 'permission',
      key: 'permission',
      render: (v: string) => (
        <Text code style={{ fontSize: 12 }}>
          {v}
        </Text>
      ),
    },
    {
      title: t('files.columnFormat'),
      dataIndex: 'mime',
      key: 'mime',
      render: (_v: string, r: FileItem) => {
        if (r.type === 'dir')
          return <Text style={{ fontSize: 12, color: '#999' }}>File folder</Text>;
        const lastDot = r.name.lastIndexOf('.');
        let typeStr = 'File';
        if (lastDot >= 0 && r.name.length > lastDot + 1) {
          typeStr = `${r.name.substring(lastDot + 1).toUpperCase()} File`;
        }
        return <Text style={{ fontSize: 12, color: '#999' }}>{typeStr}</Text>;
      },
    },
    {
      title: t('files.columnModified'),
      dataIndex: 'modified',
      key: 'modified',
      sorter: (a: FileItem, b: FileItem) => a.modified.localeCompare(b.modified),
    },
    {
      title: t('files.columnActions'),
      key: 'actions',
      width: 280,
      render: (_: any, r: FileItem) => (
        <Space size="small">
          <Dropdown
            menu={{
              items: [
                {
                  key: 'preview',
                  icon: <EyeOutlined />,
                  label: t('files.preview'),
                  disabled: r.type === 'dir',
                  onClick: () => handlePreview(r),
                },
                {
                  key: 'rename',
                  icon: <EditOutlined />,
                  label: t('files.rename'),
                  onClick: () => {
                    setSelectedFile(r);
                    renameForm.setFieldsValue({ newName: r.name });
                    setRenameOpen(true);
                  },
                },
                {
                  key: 'copy',
                  icon: <CopyOutlined />,
                  label: t('files.copy'),
                  onClick: () => handleCopy(r),
                },
                {
                  key: 'cut',
                  icon: <ScissorOutlined />,
                  label: t('files.cut'),
                  onClick: () => handleCut(r),
                },
                {
                  key: 'compress',
                  icon: <FileZipOutlined />,
                  label: t('files.compress'),
                  onClick: () => handleCompress(r),
                },
                r.name.endsWith('.zip')
                  ? {
                      key: 'extract',
                      icon: <UnlockOutlined />,
                      label: t('files.extract'),
                      onClick: () => handleExtract(r),
                    }
                  : null,
                {
                  key: 'permission',
                  icon: <InfoCircleOutlined />,
                  label: t('files.modalPermTitle'),
                  onClick: () => {
                    setSelectedFile(r);
                    permForm.setFieldsValue({
                      permission: r.permission,
                      owner: r.owner,
                      group: r.group,
                    });
                    setPermOpen(true);
                  },
                },
                {
                  key: 'download',
                  icon: <DownloadOutlined />,
                  label: t('files.download'),
                  onClick: () => handleDownload(r),
                  disabled: r.type === 'dir',
                },
              ].filter(Boolean) as any,
            }}
          >
            <Button size="small">
              {t('common.action')} <span style={{ fontSize: 10 }}>▼</span>
            </Button>
          </Dropdown>
          <Popconfirm
            title={t('files.msgDeleteSingleConfirm').replace('{name}', r.name)}
            placement="left"
            onConfirm={() => handleDelete(r.key)}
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

  const uploadProps: UploadProps = {
    beforeUpload: async (file: File) => {
      try {
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const res = String(reader.result || '');
            const idx = res.indexOf('base64,');
            resolve(idx >= 0 ? res.slice(idx + 7) : res);
          };
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
        await filesApi.upload({
          parentPath: currentPathStr,
          name: file.name,
          contentBase64: base64,
        });
        await loadDirectory(currentPathStr);
        message.success(t('files.msgSuccessUpload').replace('{name}', file.name));
      } catch (err: any) {
        message.error(err?.response?.data?.message || 'Không thể tải tệp lên');
      }
      return false;
    },
    showUploadList: false,
  };

  return (
    <div className="win11-frame">
      {/* Command Bar */}
      <div className="win11-cmd-bar">
        <div className="win11-cmd-group">
          <button
            className="win11-cmd-btn"
            onClick={() => {
              form.resetFields();
              form.setFieldsValue({ type: 'file', name: '' });
              setOpen(true);
            }}
          >
            <PlusOutlined style={{ color: '#0078d4' }} /> {t('files.new')}
          </button>
          <Upload {...uploadProps}>
            <button className="win11-cmd-btn">
              <UploadOutlined style={{ color: '#0078d4' }} /> {t('files.upload')}
            </button>
          </Upload>
        </div>
        <div className="win11-cmd-group">
          <button
            className={`win11-cmd-btn ${!selectedRowKeys.length && !selectedFile ? 'disabled' : ''}`}
            onClick={() => handleCut()}
          >
            <ScissorOutlined /> {t('files.cut')}
          </button>
          <button
            className={`win11-cmd-btn ${!selectedRowKeys.length && !selectedFile ? 'disabled' : ''}`}
            onClick={() => handleCopy()}
          >
            <CopyOutlined /> {t('files.copy')}
          </button>
          <button
            className={`win11-cmd-btn ${!clipboard ? 'disabled' : ''}`}
            onClick={handlePaste}
          >
            <SnippetsOutlined /> {t('files.paste')}
          </button>
        </div>
        <div className="win11-cmd-group">
          <button
            className={`win11-cmd-btn ${selectedRowKeys.length !== 1 && !selectedFile ? 'disabled' : ''}`}
            onClick={() => {
              const item = selectedFile || currentFiles.find((f) => f.key === selectedRowKeys[0]);
              if (item) {
                setSelectedFile(item);
                renameForm.setFieldsValue({ newName: item.name });
                setRenameOpen(true);
              }
            }}
          >
            <EditOutlined /> {t('files.rename')}
          </button>
          <Popconfirm
            title={
              selectedRowKeys.length > 0
                ? t('files.msgDeleteBatchConfirm').replace('{count}', String(selectedRowKeys.length))
                : t('files.msgDeleteSingleConfirm').replace('{name}', selectedFile?.name || '')
            }
            description={t('files.msgDeleteBatchDesc')}
            onConfirm={() => {
              if (selectedRowKeys.length) handleDeleteBatch();
              else if (selectedFile) handleDelete(selectedFile.key);
            }}
            okText={t('common.delete')}
            cancelText={t('common.cancel')}
            okButtonProps={{ danger: true, style: { color: 'black' } }}
            disabled={!selectedRowKeys.length && !selectedFile}
          >
            <button
              className={`win11-cmd-btn ${!selectedRowKeys.length && !selectedFile ? 'disabled' : ''}`}
            >
              <DeleteOutlined style={{ color: '#d13438' }} /> {t('files.delete')}
            </button>
          </Popconfirm>
        </div>
        <div className="win11-cmd-group" style={{ borderRight: 'none', marginLeft: 'auto' }}>
          <Dropdown menu={viewMenuProps} trigger={['click']}>
            <button className="win11-cmd-btn">
              <EyeOutlined style={{ color: '#0078d4' }} /> {t('files.display')}
            </button>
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
        <button className="win11-nav-btn" onClick={handleGoBack} disabled={path.length <= 1}>
          <ArrowLeftOutlined />
        </button>
        <button
          className="win11-nav-btn"
          onClick={handleGoForward}
          disabled={forwardStack.length === 0}
        >
          <ArrowRightOutlined />
        </button>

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
              <AutoComplete
                autoFocus
                value={pathInput}
                options={recentPaths.map((p) => ({ value: p }))}
                onChange={setPathInput}
                onBlur={() => setIsEditingPath(false)}
                onSelect={handlePathInputSubmit}
                style={{ width: '100%' }}
              >
                <Input
                  autoFocus
                  bordered={false}
                  style={{ padding: '4px 0', background: 'transparent' }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handlePathInputSubmit(pathInput);
                    else if (e.key === 'Escape') setIsEditingPath(false);
                  }}
                />
              </AutoComplete>
            </>
          ) : (
            <>
              <FolderOutlined style={{ color: '#FF9800', marginRight: 8 }} />
              <div style={{ display: 'flex', alignItems: 'center', height: '100%' }}>
                {path.map((p, i) => {
                  const stepPathStr = i === 0 ? '/' : '/' + path.slice(1, i + 1).join('/');
                  const subdirs = (fsCache[stepPathStr] || []).filter((f) => f.type === 'dir');
                  const menuItems = subdirs.map((d) => ({
                    key: d.name,
                    label: d.name,
                    onClick: (e: any) => {
                      e.domEvent?.stopPropagation();
                      setForwardStack([]);
                      setPath([...path.slice(0, i + 1), d.name]);
                    },
                  }));

                  return (
                    <React.Fragment key={i}>
                      <span
                        className="win11-breadcrumb-item"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleBreadcrumbClick(i);
                        }}
                      >
                        {i === 0 ? 'Root' : p}
                      </span>
                      {i < path.length - 1 || menuItems.length > 0 ? (
                        <Dropdown
                          menu={{
                            items: menuItems,
                            style: { maxHeight: '300px', overflowY: 'auto' },
                          }}
                          trigger={['click']}
                          disabled={menuItems.length === 0}
                        >
                          <span
                            className="win11-breadcrumb-separator"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <RightOutlined style={{ fontSize: 10, strokeWidth: 4 }} />
                          </span>
                        </Dropdown>
                      ) : null}
                    </React.Fragment>
                  );
                })}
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
          placeholder={t('files.searchPlaceholder').replace(
            '{path}',
            path[path.length - 1] || 'Root',
          )}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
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
            <div style={{ padding: '10px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(13, 1fr)', gap: '12px' }}>
                {currentFiles.map((item) => (
                  <div key={item.key}>
                    <Card
                      size="small"
                      hoverable
                      styles={{ body: { padding: '16px', textAlign: 'center' as const } }}
                      className={`win11-grid-item ${selectedRowKeys.includes(item.key) ? 'selected' : ''}`}
                      data-key={item.key}
                      onMouseDown={(e: React.MouseEvent) => {
                        if (e.button !== 0) return;
                        handleRowClick(e, item);
                      }}
                      onDoubleClick={() =>
                        item.type === 'dir' ? handleNavigate(item.name) : handlePreview(item)
                      }
                      onContextMenu={(e: React.MouseEvent) => handleContextMenu(e, item)}
                    >
                      {item.type === 'dir' ? (
                        <FolderOutlined style={{ fontSize: 32, color: '#FF9800' }} />
                      ) : (
                        <FileOutlined style={{ fontSize: 32, color: '#999' }} />
                      )}
                      <div
                        style={{
                          marginTop: 8,
                          fontSize: 12,
                          fontWeight: 600,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {formatName(item.name, item.type)}
                      </div>
                      <div style={{ fontSize: 11, color: '#999' }}>
                        {item.type === 'dir' ? t('files.typeDir') : item.size}
                      </div>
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
              pagination={false}
              size="middle"
              locale={{ emptyText: t('common.emptyFolder') }}
              rowSelection={
                showCheckboxes
                  ? { selectedRowKeys, onChange: setSelectedRowKeys, columnWidth: 24 }
                  : undefined
              }
              rowClassName={(record: FileItem) =>
                selectedRowKeys.includes(record.key) ? 'ant-table-row-selected' : ''
              }
              onRow={(record: FileItem) => ({
                onMouseDown: (e: React.MouseEvent) => {
                  if (e.button !== 0) return;
                  const target = e.target as HTMLElement;
                  if (
                    target.closest('.ant-checkbox-wrapper') ||
                    target.closest('.ant-checkbox') ||
                    target.closest('button') ||
                    target.closest('.ant-dropdown') ||
                    target.closest('.ant-table-selection-column')
                  ) {
                    return;
                  }
                  handleRowClick(e, record);
                },
                onDoubleClick: () =>
                  record.type === 'dir' ? handleNavigate(record.name) : handlePreview(record),
                onContextMenu: (e: React.MouseEvent) => handleContextMenu(e, record),
              })}
            />
          )}
          <div
            ref={setBoundEl}
            style={{ position: 'fixed', pointerEvents: 'none', opacity: 0, zIndex: -1 }}
          />
          <Selecto
            dragContainer={'.win11-main'}
            boundContainer={viewMode === 'list' ? (boundEl ?? undefined) : '.win11-main'}
            dragCondition={(e) => {
              const target = e.inputEvent.target as HTMLElement;
              if (
                target.closest('.ant-table-thead') ||
                target.closest('button') ||
                target.closest('.ant-select') ||
                target.closest('.ant-dropdown') ||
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
            onDrag={() => {
              isDraggingRef.current = true;
            }}
            onDragEnd={() => {
              document.body.style.overflow = '';
              document.documentElement.style.overflow = '';
              setTimeout(() => {
                isDraggingRef.current = false;
              }, 100);
            }}
            onSelect={(e) => {
              if (!isDraggingRef.current) return;
              const keys = e.selected
                .map((el) => {
                  if (el.classList.contains('win11-grid-item')) return el.getAttribute('data-key');
                  return el.getAttribute('data-row-key');
                })
                .filter(Boolean) as React.Key[];
              setSelectedRowKeys(keys);
            }}
          />
        </div>
      </div>

      {/* Batch Actions Footer always at the bottom */}
      <div
        className="win11-footer"
        style={{
          padding: '12px 16px',
          borderTop: '1px solid #f0f0f0',
          display: 'flex',
          alignItems: 'center',
          background: '#ffffff',
        }}
      >
        <Space size={4}>
          <Checkbox
            style={{ marginLeft: 0, marginRight: 10 }}
            indeterminate={
              selectedRowKeys.length > 0 && selectedRowKeys.length < currentFiles.length
            }
            checked={
              currentFiles.length > 0 && selectedRowKeys.length === currentFiles.length
            }
            onChange={(e) =>
              setSelectedRowKeys(e.target.checked ? currentFiles.map((d) => d.key) : [])
            }
          />
          <Select
            size="small"
            value={batchAction || undefined}
            onChange={setBatchAction}
            style={{ width: 140 }}
            placeholder={t('files.batchPlaceholder')}
            options={[
              { value: 'copy', label: <Space><CopyOutlined /> {t('files.copy')}</Space> },
              { value: 'cut', label: <Space><ScissorOutlined /> {t('files.cut')}</Space> },
              { value: 'compress', label: <Space><FileZipOutlined /> {t('files.compress')}</Space> },
              { value: 'delete', label: <Space><DeleteOutlined /> {t('files.delete')}</Space> },
            ]}
          />
          <Button
            size="small"
            type={batchAction && selectedRowKeys.length > 0 ? 'primary' : 'default'}
            onClick={handleExecuteBatch}
          >
            {t('files.batchExecute')}
          </Button>
        </Space>
      </div>

      <Modal
        title={t('files.modalNewTitle')}
        open={open}
        onOk={handleCreateNew}
        onCancel={() => setOpen(false)}
        okText={t('files.new')}
        cancelText={t('common.cancel')}
      >
        <Form form={form} layout="vertical" style={{ marginTop: 12 }} initialValues={{ type: 'file' }}>
          <Form.Item name="type" label={t('files.modalNewType')} rules={[{ required: true }]}>
            <Select
              options={[
                { label: t('files.modalNewTypeFile'), value: 'file' },
                { label: t('files.modalNewTypeDir'), value: 'dir' },
              ]}
            />
          </Form.Item>
          <Form.Item
            name="name"
            label={t('files.modalNewName')}
            rules={[{ required: true, message: t('files.validationNameRequired') }]}
          >
            <Input placeholder={t('files.modalNewNamePlaceholder')} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={t('files.modalRenameTitle')}
        open={renameOpen}
        onOk={handleRename}
        onCancel={() => setRenameOpen(false)}
        okText={t('common.save')}
        cancelText={t('common.cancel')}
      >
        <Form form={renameForm} layout="vertical" style={{ marginTop: 12 }}>
          <Form.Item
            name="newName"
            label={t('files.modalRenameNewName')}
            rules={[{ required: true, message: t('files.validationNewNameRequired') }]}
          >
            <Input placeholder={t('files.modalRenamePlaceholder')} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={t('files.modalPermTitle')}
        open={permOpen}
        onOk={handlePermission}
        onCancel={() => setPermOpen(false)}
        okText={t('common.save')}
        cancelText={t('common.cancel')}
      >
        <Form form={permForm} layout="vertical" style={{ marginTop: 12 }}>
          <Form.Item name="permission" label={`${t('files.columnPermission')} (ex: 755, 644)`}>
            <Input placeholder="755" />
          </Form.Item>
          <Form.Item name="owner" label={t('common.owner')}>
            <Input placeholder="minepanel" />
          </Form.Item>
          <Form.Item name="group" label={t('common.group')}>
            <Input placeholder="minepanel" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={
          <Space>
            <FileOutlined style={{ color: '#1890ff' }} />{' '}
            <Text strong>{previewFile?.name}</Text>
          </Space>
        }
        open={previewOpen}
        onCancel={() => setPreviewOpen(false)}
        footer={[
          <Button key="close" onClick={() => setPreviewOpen(false)}>
            {t('common.close')}
          </Button>,
          <Button
            key="save"
            type="primary"
            icon={<SaveOutlined />}
            loading={previewSaving}
            onClick={handleSavePreview}
          >
            {t('common.saveChanges')}
          </Button>,
        ]}
        width={900}
        style={{ top: 20 }}
      >
        {previewFile && (
          <div style={{ display: 'flex', flexDirection: 'column', height: '65vh', marginTop: 12 }}>
            <div
              style={{
                flex: 1,
                background: '#1e1e1e',
                borderRadius: 8,
                padding: 2,
                display: 'flex',
                flexDirection: 'column',
                boxShadow: 'inset 0 0 10px rgba(0,0,0,0.5)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  background: '#2d2d2d',
                  padding: '6px 16px',
                  borderTopLeftRadius: 8,
                  borderTopRightRadius: 8,
                  color: '#9cdcfe',
                  fontSize: 13,
                  fontFamily: 'Consolas, Monaco, monospace',
                }}
              >
                {previewFile.key}
              </div>
              <textarea
                style={{
                  flex: 1,
                  padding: 16,
                  border: 'none',
                  outline: 'none',
                  resize: 'none',
                  fontFamily: 'Consolas, Monaco, monospace',
                  fontSize: 14,
                  lineHeight: '1.6',
                  color: '#d4d4d4',
                  background: '#1e1e1e',
                  borderBottomLeftRadius: 8,
                  borderBottomRightRadius: 8,
                }}
                value={previewContent}
                onChange={(e) => setPreviewContent(e.target.value)}
              />
            </div>
          </div>
        )}
      </Modal>

      {contextMenuState?.visible && (contextMenuState.isContainer || selectedFile) && (
        <Dropdown
          key={`${contextMenuState.x}-${contextMenuState.y}-${contextMenuState.isContainer ? 'container' : 'file'}`}
          open={true}
          menu={{
            items: contextMenuState.isContainer
              ? [
                  {
                    key: 'new',
                    icon: <PlusOutlined />,
                    label: t('files.new'),
                    onClick: () => {
                      form.resetFields();
                      form.setFieldsValue({ type: 'file', name: '' });
                      setOpen(true);
                    },
                  },
                  {
                    key: 'paste',
                    icon: <SnippetsOutlined />,
                    label: t('files.paste'),
                    disabled: !clipboard,
                    onClick: handlePaste,
                  },
                  { type: 'divider' },
                  {
                    key: 'refresh',
                    icon: <ReloadOutlined />,
                    label: t('files.refresh'),
                    onClick: () => loadDirectory(currentPathStr, true),
                  },
                ]
              : selectedFile
                ? ([
                    {
                      key: 'preview',
                      icon: <EyeOutlined />,
                      label: t('files.preview'),
                      disabled: selectedFile.type === 'dir',
                      onClick: () => handlePreview(selectedFile),
                    },
                    {
                      key: 'rename',
                      icon: <EditOutlined />,
                      label: t('files.rename'),
                      onClick: () => {
                        renameForm.setFieldsValue({ newName: selectedFile.name });
                        setRenameOpen(true);
                      },
                    },
                    {
                      key: 'copy',
                      icon: <CopyOutlined />,
                      label: t('files.copy'),
                      onClick: () => handleCopy(selectedFile),
                    },
                    {
                      key: 'cut',
                      icon: <ScissorOutlined />,
                      label: t('files.cut'),
                      onClick: () => handleCut(selectedFile),
                    },
                    {
                      key: 'compress',
                      icon: <FileZipOutlined />,
                      label: t('files.compress'),
                      onClick: () => handleCompress(selectedFile),
                    },
                    selectedFile.name.endsWith('.zip')
                      ? {
                          key: 'extract',
                          icon: <UnlockOutlined />,
                          label: t('files.extract'),
                          onClick: () => handleExtract(selectedFile),
                        }
                      : null,
                    {
                      key: 'permission',
                      icon: <InfoCircleOutlined />,
                      label: t('files.modalPermTitle'),
                      onClick: () => {
                        permForm.setFieldsValue({
                          permission: selectedFile.permission,
                          owner: selectedFile.owner,
                          group: selectedFile.group,
                        });
                        setPermOpen(true);
                      },
                    },
                    { type: 'divider' },
                    {
                      key: 'download',
                      icon: <DownloadOutlined />,
                      label: t('files.download'),
                      onClick: () => handleDownload(selectedFile),
                      disabled: selectedFile.type === 'dir',
                    },
                    {
                      key: 'delete',
                      icon: <DeleteOutlined />,
                      danger: true,
                      label: t('files.delete'),
                      onClick: () => {
                        Modal.confirm({
                          title: t('files.msgDeleteSingleConfirm').replace(
                            '{name}',
                            selectedFile.name,
                          ),
                          onOk: () => handleDelete(selectedFile.key),
                          okText: t('common.yes'),
                          cancelText: t('common.no'),
                        });
                      },
                    },
                  ].filter(Boolean) as any)
                : [],
          }}
        >
          <div
            style={{
              position: 'fixed',
              left: contextMenuState.x,
              top: contextMenuState.y,
              width: 1,
              height: 1,
              zIndex: 9999,
            }}
          />
        </Dropdown>
      )}
    </div>
  );
};

export default Files;
