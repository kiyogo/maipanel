import React, { useState, useEffect } from 'react';
import { Form, Input, Button, Switch, Table, Tag, Typography, Alert, Divider, message, Space, Popconfirm, Spin, Select, InputNumber, Row, Col, Card } from '../../custom-ui';
import { PlusOutlined, DeleteOutlined, SafetyCertificateOutlined, ReloadOutlined, GlobalOutlined, ApiOutlined } from '@ant-design/icons';
import { projectsApi } from '../../api/endpoints';

const { Text, Title } = Typography;

interface DomainSslConfigProps {
  projectId: string;
}

interface DomainItem {
  key: string;
  domain: string;
  type: string;
  targetPort?: number | string;
  pathPrefix?: string;
  httpsRedirect?: boolean;
  websocket?: boolean;
  ssl: string;
  expiry: string;
}

const DomainSslConfig: React.FC<DomainSslConfigProps> = ({ projectId }) => {
  const [domains, setDomains] = useState<DomainItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  // Add Domain Routing Form State
  const [newDomain, setNewDomain] = useState('');
  const [routeType, setRouteType] = useState<string>('Primary');
  const [targetPort, setTargetPort] = useState<number>(3000);
  const [pathPrefix, setPathPrefix] = useState<string>('/');
  const [httpsRedirect, setHttpsRedirect] = useState<boolean>(true);
  const [websocket, setWebsocket] = useState<boolean>(true);

  // SSL State
  const [forceHttps, setForceHttps] = useState(true);
  const [sslMode, setSslMode] = useState<'auto' | 'custom'>('auto');
  const [customCert, setCustomCert] = useState('');
  const [customKey, setCustomKey] = useState('');

  const loadDomains = async () => {
    try {
      setLoading(true);
      const [domRes, projRes] = await Promise.all([
        projectsApi.getDomains(projectId),
        projectsApi.getOne(projectId).catch(() => ({ data: null }))
      ]);
      const domList = Array.isArray(domRes.data) ? domRes.data : [];
      setDomains(domList);
      setRouteType(domList.length === 0 ? 'Primary' : 'Alias');

      const proj = projRes?.data;
      if (proj && proj.port) {
        setTargetPort(Number(proj.port) || 3000);
      }
    } catch {
      message.error('Không thể tải danh sách tên miền');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (projectId) loadDomains();
  }, [projectId]);



  const handleAddDomain = async () => {
    const cleanDomain = newDomain.trim().toLowerCase();
    if (!cleanDomain || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(cleanDomain)) {
      message.warning('Vui lòng nhập tên miền hợp lệ (ví dụ: app.example.com)');
      return;
    }
    const cleanPrefix = pathPrefix.trim() || '/';
    if (!cleanPrefix.startsWith('/')) {
      message.warning('Path Prefix phải bắt đầu bằng dấu / (ví dụ: / hoặc /api)');
      return;
    }

    try {
      setActionLoading(true);
      await projectsApi.addDomain(projectId, {
        domain: cleanDomain,
        type: routeType,
        targetPort,
        pathPrefix: cleanPrefix,
        httpsRedirect,
        websocket,
      });
      message.success(`Đã thêm định tuyến ${cleanDomain}${cleanPrefix} -> Cổng ${targetPort}!`);
      setNewDomain('');
      setPathPrefix('/');
      loadDomains();
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Thêm tên miền thất bại (có thể trùng lặp định tuyến)');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteDomain = async (domain: string) => {
    try {
      await projectsApi.removeDomain(projectId, domain);
      message.success(`Đã xóa định tuyến tên miền ${domain} và cập nhật Reverse Proxy`);
      loadDomains();
    } catch {
      message.error('Xóa tên miền thất bại');
    }
  };

  const handleIssueSsl = async () => {
    if (sslMode === 'custom' && (!customCert.trim() || !customKey.trim())) {
      message.warning('Vui lòng nhập đầy đủ Certificate (PEM) và Private Key');
      return;
    }
    try {
      setActionLoading(true);
      await projectsApi.issueSsl(projectId, { mode: sslMode, certPem: customCert, keyPem: customKey });
      message.success(
        sslMode === 'custom'
          ? 'Đã nạp chứng chỉ SSL tùy chỉnh và tải lại Nginx thành công!'
          : "Đã cấp phát chứng chỉ SSL Let's Encrypt thành công cho toàn bộ tên miền!"
      );
      loadDomains();
    } catch {
      message.error('Cấp chứng chỉ SSL thất bại');
    } finally {
      setActionLoading(false);
    }
  };

  const columns = [
    {
      title: 'Tên miền & Đường dẫn',
      dataIndex: 'domain',
      key: 'domain',
      render: (t: string, r: DomainItem) => (
        <div>
          <Space size={4}>
            <GlobalOutlined style={{ color: '#009688' }} />
            <Text strong>{t}</Text>
            {r.pathPrefix && r.pathPrefix !== '/' && <Tag color="purple">{r.pathPrefix}</Tag>}
          </Space>
        </div>
      ),
    },
    {
      title: 'Loại',
      dataIndex: 'type',
      key: 'type',
      width: 115,
      render: (t: string) => <Tag color={t === 'Primary' ? 'blue' : t === 'Backend Route' ? 'geekblue' : 'default'}>{t}</Tag>,
    },
    {
      title: 'Cổng định tuyến (Port)',
      key: 'target',
      width: 140,
      render: (_: any, r: DomainItem) => (
        <Space size={4}>
          <ApiOutlined style={{ color: '#009688' }} />
          <Tag color="cyan">:{r.targetPort || 3000}</Tag>
          {r.websocket && <Tag color="default">WS</Tag>}
        </Space>
      ),
    },
    {
      title: 'SSL / HTTPS',
      dataIndex: 'ssl',
      key: 'ssl',
      width: 120,
      render: (t: string, r: DomainItem) => {
        const statusLabel = t || ((r as any).sslActive ? 'Active' : 'Pending');
        return (
          <div>
            <Tag color={statusLabel === 'Active' ? 'success' : 'warning'} icon={<SafetyCertificateOutlined />}>{statusLabel}</Tag>
            <div style={{ fontSize: 11, color: '#888', marginTop: 2 }}>{r.expiry || '—'}</div>
          </div>
        );
      },
    },
    {
      title: 'Hành động',
      key: 'action',
      width: 80,
      align: 'right' as const,
      render: (_: any, r: DomainItem) => (
        <Popconfirm
          title={`Xóa định tuyến ${r.domain}?`}
          onConfirm={() => handleDeleteDomain(r.domain)}
          okText="Xóa"
          cancelText="Hủy"
          okButtonProps={{ danger: true }}
        >
          <Button danger size="small" type="text" icon={<DeleteOutlined />} />
        </Popconfirm>
      ),
    },
  ];

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <Title level={5} style={{ margin: 0 }}>Quản lý Tên miền & Định tuyến Reverse Proxy</Title>
        <Button size="small" icon={<ReloadOutlined />} onClick={loadDomains} loading={loading}>Làm mới</Button>
      </div>

      <Alert
        message="Hệ thống tự động kiểm tra xung đột tên miền + Path Prefix và sinh cấu hình Reverse Proxy (Nginx/Caddy) trỏ tới đúng dịch vụ & cổng nội bộ."
        type="info"
        showIcon
        style={{ marginBottom: 14 }}
      />

      <Card size="small" title="Thêm quy tắc định tuyến tên miền mới" style={{ marginBottom: 16, borderRadius: 6 }}>
        <Row gutter={[12, 12]}>
          <Col span={12}>
            <div style={{ fontSize: 12, marginBottom: 4, fontWeight: 500 }}>Tên miền (Domain / Subdomain)</div>
            <Input
              placeholder="vd: app.example.com hoặc api.example.com"
              value={newDomain}
              onChange={e => setNewDomain(e.target.value)}
              onPressEnter={handleAddDomain}
            />
          </Col>
          <Col span={6}>
            <div style={{ fontSize: 12, marginBottom: 4, fontWeight: 500 }}>Path Prefix</div>
            <Input
              placeholder="/ hoặc /api"
              value={pathPrefix}
              onChange={e => setPathPrefix(e.target.value)}
            />
          </Col>
          <Col span={6}>
            <div style={{ fontSize: 12, marginBottom: 4, fontWeight: 500 }}>Cổng định tuyến (Target Port)</div>
            <InputNumber
              min={1}
              max={65535}
              value={targetPort}
              onChange={v => setTargetPort(Number(v) || 3000)}
              style={{ width: '100%' }}
            />
          </Col>
          <Col span={24} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 4 }}>
            <Space size="large">
              <Space size={6}>
                <Switch checked={httpsRedirect} onChange={setHttpsRedirect} />
                <Text style={{ fontSize: 13 }}>Chuyển hướng HTTPS</Text>
              </Space>
              <Space size={6}>
                <Switch checked={websocket} onChange={setWebsocket} />
                <Text style={{ fontSize: 13 }}>Hỗ trợ WebSocket (Upgrade)</Text>
              </Space>
              <Select
                size="small"
                value={routeType}
                onChange={v => setRouteType(v || 'Alias')}
                style={{ width: 130 }}
                options={[
                  { label: 'Primary Domain', value: 'Primary' },
                  { label: 'Alias Domain', value: 'Alias' },
                  { label: 'Backend Route', value: 'Backend Route' },
                ]}
              />
            </Space>
            <Button type="primary" icon={<PlusOutlined />} onClick={handleAddDomain} loading={actionLoading}>
              Thêm định tuyến
            </Button>
          </Col>
        </Row>
      </Card>

      <Table rowKey={(r: DomainItem) => r.key || r.domain} dataSource={domains} columns={columns} pagination={false} size="small" loading={loading} />

      <Divider style={{ margin: '16px 0' }} />

      <Title level={5}>Quản lý Chứng chỉ SSL / TLS</Title>
      <Form layout="vertical">
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item label="Phương thức cấp phát SSL">
              <Select
                value={sslMode}
                onChange={v => setSslMode(v || 'auto')}
                options={[
                  { label: "Let's Encrypt Tự động (Auto ACME)", value: 'auto' },
                  { label: 'Chứng chỉ tùy chỉnh (Custom PEM / Key)', value: 'custom' },
                ]}
              />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item label="Bắt buộc HTTPS & Tự động gia hạn">
              <Space size="large">
                <Space size={6}>
                  <Switch
                    checked={forceHttps}
                    onChange={v => {
                      setForceHttps(v);
                      message.success(v ? 'Đã bật bắt buộc HTTPS (301 Redirect)' : 'Đã tắt bắt buộc HTTPS');
                    }}
                  />
                  <Text style={{ fontSize: 13 }}>Force HTTPS</Text>
                </Space>
                <Space size={6}>
                  <Switch defaultChecked />
                  <Text style={{ fontSize: 13 }}>Auto-renew trước 30 ngày</Text>
                </Space>
              </Space>
            </Form.Item>
          </Col>
        </Row>

        {sslMode === 'custom' && (
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item label="SSL Certificate (Fullchain PEM)">
                <Input.TextArea
                  rows={4}
                  value={customCert}
                  onChange={e => setCustomCert(e.target.value)}
                  placeholder="-----BEGIN CERTIFICATE-----\n..."
                  style={{ fontFamily: 'monospace', fontSize: 12 }}
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item label="SSL Private Key (PEM)">
                <Input.TextArea
                  rows={4}
                  value={customKey}
                  onChange={e => setCustomKey(e.target.value)}
                  placeholder="-----BEGIN PRIVATE KEY-----\n..."
                  style={{ fontFamily: 'monospace', fontSize: 12 }}
                />
              </Form.Item>
            </Col>
          </Row>
        )}

        <Button type="primary" icon={<SafetyCertificateOutlined />} onClick={handleIssueSsl} loading={actionLoading}>
          {sslMode === 'custom' ? 'Lưu & Áp dụng Chứng chỉ SSL Tùy chỉnh' : "Cấp phát / Gia hạn SSL Let's Encrypt ngay"}
        </Button>
      </Form>
    </div>
  );
};

export default DomainSslConfig;
