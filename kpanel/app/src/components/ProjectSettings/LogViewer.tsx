import React, { useState, useEffect } from 'react';
import { Button, Typography, Space, Select, Input, Switch, message, Spin, Tag } from '../../custom-ui';
import { ReloadOutlined, DownloadOutlined, ClearOutlined, SearchOutlined } from '@ant-design/icons';
import { projectsApi } from '../../api/endpoints';

const { Title, Text } = Typography;

interface LogViewerProps {
  projectId: string;
}

interface LogEntry {
  id?: string;
  time?: string;
  timestamp?: string;
  level: string;
  service?: string;
  type?: string;
  message: string;
}

const LogViewer: React.FC<LogViewerProps> = ({ projectId }) => {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(false);

  // Filters
  const [filterType, setFilterType] = useState<string>('all');
  const [filterLevel, setFilterLevel] = useState<string>('all');
  const [filterService, setFilterService] = useState<string>('all');
  const [keyword, setKeyword] = useState<string>('');
  const [autoRefresh, setAutoRefresh] = useState<boolean>(false);

  const serviceOptions = [
    { label: 'Tất cả Dịch vụ', value: 'all' },
    { label: 'Main App', value: 'main' },
    { label: 'Worker / Queue', value: 'worker' },
    { label: 'Nginx Proxy', value: 'proxy' },
  ];

  const loadLogs = async () => {
    try {
      setLoading(true);
      const [logRes, projRes] = await Promise.all([
        projectsApi.getLogs(projectId, {
          type: filterType !== 'all' ? filterType : undefined,
          level: filterLevel !== 'all' ? filterLevel : undefined,
        }),
        projectsApi.getOne(projectId).catch(() => ({ data: null }))
      ]);
      setLogs(Array.isArray(logRes.data) ? logRes.data : []);

    } catch {
      message.error('Không thể tải nhật ký dự án');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (projectId) loadLogs();
  }, [projectId, filterType, filterLevel]);

  useEffect(() => {
    if (!autoRefresh || !projectId) return;
    const timer = setInterval(() => {
      loadLogs();
    }, 5000);
    return () => clearInterval(timer);
  }, [autoRefresh, projectId, filterType, filterLevel]);

  const handleClear = async () => {
    try {
      await projectsApi.clearLogs(projectId).catch(() => {});
      setLogs([]);
      message.success('Đã xóa bộ nhớ đệm nhật ký của dự án');
    } catch {
      setLogs([]);
    }
  };

  const formatLogTime = (l: LogEntry) => {
    if (l.time) return l.time;
    if (l.timestamp) {
      const d = new Date(l.timestamp);
      return isNaN(d.getTime()) ? l.timestamp : d.toLocaleTimeString('vi-VN', { hour12: false });
    }
    return '—';
  };

  const handleDownload = () => {
    const text = filtered.map(l => `[${formatLogTime(l)}] [${l.level}] [${l.type || 'runtime'}] [${l.service || 'main'}] ${l.message}`).join('\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `project-${projectId}-logs.txt`;
    a.click();
    URL.revokeObjectURL(url);
    message.success('Đã tải xuống tệp nhật ký');
  };

  const filtered = logs.filter(l => {
    if (filterService !== 'all' && l.service && l.service !== filterService) return false;
    if (filterLevel !== 'all' && l.level !== filterLevel) return false;
    if (filterType !== 'all' && l.type && l.type !== filterType) return false;
    if (keyword.trim()) {
      const q = keyword.toLowerCase();
      if (!String(l.message || '').toLowerCase().includes(q)) return false;
    }
    return true;
  });

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        <Title level={5} style={{ margin: 0 }}>Nhật ký hoạt động (Realtime & Pipeline Logs)</Title>
        <Space>
          <Space size={4}>
            <Switch checked={autoRefresh} onChange={setAutoRefresh} />
            <Text style={{ fontSize: 12 }}>Tự làm mới (5s)</Text>
          </Space>
          <Button size="small" icon={<ReloadOutlined />} onClick={loadLogs} loading={loading}>Tải lại</Button>
          <Button size="small" icon={<ClearOutlined />} danger onClick={handleClear}>Xóa logs</Button>
          <Button size="small" icon={<DownloadOutlined />} onClick={handleDownload}>Tải về</Button>
        </Space>
      </div>

      {/* Filter Bar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        <Input
          size="small"
          prefix={<SearchOutlined style={{ color: '#999' }} />}
          placeholder="Lọc nội dung log..."
          value={keyword}
          onChange={e => setKeyword(e.target.value)}
          style={{ width: 200 }}
          allowClear
        />
        <Select
          size="small"
          value={filterService}
          onChange={v => setFilterService(v || 'all')}
          style={{ width: 165 }}
          options={serviceOptions}
        />
        <Select
          size="small"
          value={filterType}
          onChange={v => setFilterType(v || 'all')}
          style={{ width: 145 }}
          options={[
            { label: 'Tất cả loại Log', value: 'all' },
            { label: 'Runtime Log', value: 'runtime' },
            { label: 'Build Log', value: 'build' },
            { label: 'Deployment Log', value: 'deployment' },
            { label: 'Access / Proxy Log', value: 'access' },
            { label: 'Error Log', value: 'error' },
          ]}
        />
        <Select
          size="small"
          value={filterLevel}
          onChange={v => setFilterLevel(v || 'all')}
          style={{ width: 125 }}
          options={[
            { label: 'Tất cả mức', value: 'all' },
            { label: 'INFO', value: 'INFO' },
            { label: 'WARN', value: 'WARN' },
            { label: 'ERROR', value: 'ERROR' },
          ]}
        />
      </div>

      <div style={{ background: '#0F172A', borderRadius: 8, padding: 14, height: 340, overflowY: 'auto', border: '1px solid #1E293B' }}>
        {loading ? (
          <div style={{ padding: 40, textAlign: 'center' }}><Spin tip="Đang tải luồng nhật ký..." /></div>
        ) : filtered.length === 0 ? (
          <div style={{ color: '#64748B', fontFamily: 'monospace', padding: 20, textAlign: 'center' }}>
            Không tìm thấy bản ghi nhật ký phù hợp với bộ lọc hiện tại.
          </div>
        ) : (
          <div style={{ fontFamily: 'Consolas, Monaco, "Courier New", monospace', fontSize: 12.5, lineHeight: '1.65' }}>
            {filtered.map((l, idx) => (
              <div key={l.id || `${l.timestamp || idx}-${idx}`} style={{ display: 'flex', gap: 8, padding: '3px 0', borderBottom: '1px solid #1E293B55' }}>
                <span style={{ color: '#64748B', whiteSpace: 'nowrap' }}>[{formatLogTime(l)}]</span>
                <span style={{
                  color: l.level === 'ERROR' ? '#EF4444' : l.level === 'WARN' ? '#F59E0B' : '#10B981',
                  fontWeight: 600,
                  minWidth: 52
                }}>
                  [{l.level}]
                </span>
                {l.service && (
                  <span style={{ color: '#38BDF8', minWidth: 65 }}>[{l.service}]</span>
                )}
                <span style={{ color: '#E2E8F0', flex: 1, wordBreak: 'break-word' }}>{l.message}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default LogViewer;
