import React, { useState, useEffect } from 'react';
import { Form, Input, Button, Typography, Alert, Space, message, Spin, Table, Tag, Select, Switch, Popconfirm, Card, Row, Col } from '../../custom-ui';
import { SaveOutlined, ReloadOutlined, EyeInvisibleOutlined, EyeOutlined, PlusOutlined, DeleteOutlined, DownloadOutlined, EditOutlined, LockOutlined } from '@ant-design/icons';
import { projectsApi } from '../../api/endpoints';

const { Title, Text } = Typography;

interface EnvConfigProps {
  projectId: string;
}

interface EnvVarItem {
  id: string;
  key: string;
  value: string;
  isSecret?: boolean;
  scope?: string;
}

const EnvConfig: React.FC<EnvConfigProps> = ({ projectId }) => {
  const [vars, setVars] = useState<EnvVarItem[]>([]);
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [viewMode, setViewMode] = useState<'table' | 'raw'>('table');
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [scopeFilter, setScopeFilter] = useState<string>('all');

  // Form fields for adding/editing a structured env var
  const [varKey, setVarKey] = useState('');
  const [varValue, setVarValue] = useState('');
  const [varSecret, setVarSecret] = useState(false);
  const [varScope, setVarScope] = useState('project');

  const loadEnv = async () => {
    try {
      setLoading(true);
      const res = await projectsApi.getEnv(projectId);
      setContent(res.data?.content || '');
      if (Array.isArray(res.data?.vars)) {
        setVars(res.data.vars);
      } else {
        const vRes = await projectsApi.getEnvVars(projectId).catch(() => ({ data: [] }));
        setVars(Array.isArray(vRes.data) ? vRes.data : []);
      }
    } catch {
      message.error('Không thể tải biến môi trường của dự án');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (projectId) loadEnv();
  }, [projectId]);

  const handleSaveVar = async () => {
    const cleanKey = varKey.trim();
    if (!cleanKey) {
      message.warning('Vui lòng nhập tên biến (Key)');
      return;
    }
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(cleanKey)) {
      message.error('Tên biến không hợp lệ: Chỉ dùng chữ cái, số, dấu gạch dưới (_) và không bắt đầu bằng số.');
      return;
    }
    try {
      setSaving(true);
      await projectsApi.saveEnvVar(projectId, {
        key: cleanKey,
        value: varValue,
        isSecret: varSecret,
        scope: varScope,
      });
      message.success(`Đã lưu biến môi trường ${cleanKey} (Scope: ${varScope})`);
      setVarKey('');
      setVarValue('');
      setVarSecret(false);
      loadEnv();
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Lưu biến môi trường thất bại');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteVar = async (key: string, scope?: string) => {
    try {
      await projectsApi.deleteEnvVar(projectId, key, scope);
      message.success(`Đã xóa biến ${key}`);
      loadEnv();
    } catch {
      message.error('Xóa biến môi trường thất bại');
    }
  };

  const handleSaveRaw = async () => {
    try {
      setSaving(true);
      await projectsApi.updateEnv(projectId, content);
      message.success('Đã đồng bộ tệp .env và tự động nạp lại tiến trình dự án!');
      loadEnv();
    } catch {
      message.error('Lưu tệp .env thất bại');
    } finally {
      setSaving(false);
    }
  };

  const handleExportEnv = () => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${projectId}.env`;
    a.click();
    URL.revokeObjectURL(url);
    message.success('Đã xuất tệp .env thành công!');
  };

  const toggleReveal = (id: string) => {
    setRevealedIds(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const filteredVars = vars.filter(v => scopeFilter === 'all' || (v.scope || 'project') === scopeFilter);

  const columns = [
    {
      title: 'Tên biến (Key)',
      dataIndex: 'key',
      key: 'key',
      width: 190,
      render: (k: string) => <Text code strong>{k}</Text>,
    },
    {
      title: 'Giá trị (Value)',
      dataIndex: 'value',
      key: 'value',
      render: (val: string, r: EnvVarItem) => {
        const isMasked = r.isSecret && !revealedIds[r.id || r.key];
        return (
          <Space size={6}>
            <span style={{ fontFamily: 'monospace', fontSize: 12, color: isMasked ? '#9ca3af' : '#0f766e' }}>
              {isMasked ? '••••••••••••••••' : val}
            </span>
            {r.isSecret && (
              <Button
                size="small"
                type="text"
                icon={isMasked ? <EyeOutlined /> : <EyeInvisibleOutlined />}
                onClick={() => toggleReveal(r.id || r.key)}
              />
            )}
          </Space>
        );
      },
    },
    {
      title: 'Phạm vi (Scope)',
      dataIndex: 'scope',
      key: 'scope',
      width: 120,
      render: (s: string) => {
        const sc = s || 'project';
        const color = sc === 'frontend' ? 'green' : sc === 'backend' ? 'blue' : sc === 'worker' ? 'orange' : 'purple';
        return <Tag color={color}>{sc.toUpperCase()}</Tag>;
      },
    },
    {
      title: 'Loại',
      dataIndex: 'isSecret',
      key: 'isSecret',
      width: 100,
      render: (sec: boolean) => sec ? <Tag color="warning" icon={<LockOutlined />}>Secret</Tag> : <Tag color="default">Plain</Tag>,
    },
    {
      title: 'Thao tác',
      key: 'action',
      width: 100,
      align: 'right' as const,
      render: (_: any, r: EnvVarItem) => (
        <Space size={4}>
          <Button
            size="small"
            type="text"
            icon={<EditOutlined />}
            onClick={() => {
              setVarKey(r.key);
              setVarValue(r.value);
              setVarSecret(!!r.isSecret);
              setVarScope(r.scope || 'project');
            }}
          />
          <Popconfirm
            title={`Xóa biến ${r.key}?`}
            onConfirm={() => handleDeleteVar(r.key, r.scope)}
            okText="Xóa"
            cancelText="Hủy"
            okButtonProps={{ danger: true }}
          >
            <Button danger size="small" type="text" icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <Space>
          <Title level={5} style={{ margin: 0 }}>Biến môi trường & Bảo mật (.env)</Title>
          <Select
            size="small"
            value={scopeFilter}
            onChange={v => setScopeFilter(v || 'all')}
            style={{ width: 150 }}
            options={[
              { label: 'Tất cả Scope', value: 'all' },
              { label: 'Project (Toàn cục)', value: 'project' },
              { label: 'Frontend', value: 'frontend' },
              { label: 'Backend', value: 'backend' },
              { label: 'Worker', value: 'worker' },
            ]}
          />
        </Space>
        <Space>
          <Button
            size="small"
            type={viewMode === 'table' ? 'primary' : 'default'}
            onClick={() => setViewMode('table')}
          >
            Dạng Bảng (Structured)
          </Button>
          <Button
            size="small"
            type={viewMode === 'raw' ? 'primary' : 'default'}
            onClick={() => setViewMode('raw')}
          >
            Soạn thảo .env (Import/Raw)
          </Button>
          <Button size="small" icon={<DownloadOutlined />} onClick={handleExportEnv}>Xuất .env</Button>
          <Button size="small" icon={<ReloadOutlined />} onClick={loadEnv} loading={loading}>Tải lại</Button>
        </Space>
      </div>

      <Alert
        message="Các biến đánh dấu Secret (Mật khẩu DB, JWT Secret, API Key) được mã hóa lưu trữ và tự động che giá trị trên giao diện."
        type="info"
        showIcon
        style={{ marginBottom: 12 }}
      />

      {loading ? (
        <div style={{ padding: 40, textAlign: 'center' }}><Spin tip="Đang tải biến môi trường..." /></div>
      ) : viewMode === 'table' ? (
        <div>
          <Card size="small" style={{ marginBottom: 12, borderRadius: 6 }}>
            <Row gutter={[10, 10]} align="middle">
              <Col span={6}>
                <Input
                  placeholder="KEY (vd: DATABASE_URL)"
                  value={varKey}
                  onChange={e => setVarKey(e.target.value.toUpperCase())}
                />
              </Col>
              <Col span={8}>
                {varSecret ? (
                  <Input.Password
                    placeholder="Giá trị bí mật (Secret Value)..."
                    value={varValue}
                    onChange={e => setVarValue(e.target.value)}
                  />
                ) : (
                  <Input
                    placeholder="Giá trị (Value)..."
                    value={varValue}
                    onChange={e => setVarValue(e.target.value)}
                  />
                )}
              </Col>
              <Col span={4}>
                <Select
                  value={varScope}
                  onChange={v => setVarScope(v || 'project')}
                  style={{ width: '100%' }}
                  options={[
                    { label: 'Project', value: 'project' },
                    { label: 'Frontend', value: 'frontend' },
                    { label: 'Backend', value: 'backend' },
                    { label: 'Worker', value: 'worker' },
                  ]}
                />
              </Col>
              <Col span={3}>
                <Space size={4}>
                  <Switch checked={varSecret} onChange={setVarSecret} />
                  <Text style={{ fontSize: 12 }}>Secret</Text>
                </Space>
              </Col>
              <Col span={3} style={{ textAlign: 'right' }}>
                <Button type="primary" icon={<PlusOutlined />} onClick={handleSaveVar} loading={saving} block>
                  Lưu
                </Button>
              </Col>
            </Row>
          </Card>

          <Table
            rowKey={(r: EnvVarItem) => r.id || `${r.scope}-${r.key}`}
            dataSource={filteredVars}
            columns={columns}
            pagination={{ pageSize: 6 }}
            size="small"
          />
        </div>
      ) : (
        <Form layout="vertical">
          <Form.Item label="Nội dung tệp .env (Hỗ trợ dán / Import hàng loạt theo cú pháp KEY=VALUE)">
            <Input.TextArea
              rows={12}
              value={content}
              onChange={e => setContent(e.target.value)}
              placeholder="APP_ENV=production\nAPP_DEBUG=false\nDB_HOST=127.0.0.1\nDB_PASSWORD=secret..."
              style={{
                fontFamily: 'Consolas, Monaco, "Courier New", monospace',
                fontSize: 13,
                background: '#1e1e1e',
                color: '#4ec9b0',
                padding: 12,
                borderRadius: 6,
              }}
            />
          </Form.Item>
          <Button type="primary" icon={<SaveOutlined />} onClick={handleSaveRaw} loading={saving}>
            Lưu & Đồng bộ sang bảng biến môi trường
          </Button>
        </Form>
      )}
    </div>
  );
};

export default EnvConfig;
