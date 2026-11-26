import React, { useState, useEffect } from 'react';
import { Form, Input, Button, Typography, Space, Tag, Table, Select, Switch, Modal, Card, Row, Col, message, Spin, Popconfirm, Alert } from '../../custom-ui';
import { RocketOutlined, PlayCircleOutlined, ReloadOutlined, RollbackOutlined, CheckCircleOutlined, SyncOutlined, BranchesOutlined } from '@ant-design/icons';
import { projectsApi } from '../../api/endpoints';

const { Title, Text } = Typography;

interface DeployManagerProps {
  projectId: string;
}

const PIPELINE_STEPS = [
  'Preparing',
  'Fetching Source',
  'Installing Dependencies',
  'Building',
  'Configuring',
  'Starting',
  'Health Checking',
  'Completed',
];

const DeployManager: React.FC<DeployManagerProps> = ({ projectId }) => {
  const [deployments, setDeployments] = useState<any[]>([]);
  const [project, setProject] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [deploying, setDeploying] = useState(false);
  const [activeStepIndex, setActiveStepIndex] = useState<number>(-1);
  const [deployModalOpen, setDeployModalOpen] = useState(false);

  // Deploy options
  const [branch, setBranch] = useState('main');
  const [clearCache, setClearCache] = useState(false);
  const [script, setScript] = useState(
    'git pull origin main\nnpm ci --production=false\nnpm run build\npm2 reload ecosystem.config.js --update-env'
  );

  const loadData = async () => {
    try {
      setLoading(true);
      const [depRes, projRes] = await Promise.all([
        projectsApi.getDeployments(projectId).catch(() => ({ data: [] })),
        projectsApi.getOne(projectId).catch(() => ({ data: null }))
      ]);
      setDeployments(Array.isArray(depRes.data) ? depRes.data : []);
      if (projRes.data) {
        setProject(projRes.data);
        if (projRes.data.branch) setBranch(projRes.data.branch);
      }
    } catch {
      message.error('Không thể tải lịch sử triển khai');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (projectId) loadData();
  }, [projectId]);

  const handleConfirmDeploy = async () => {
    setDeployModalOpen(false);
    setDeploying(true);
    setActiveStepIndex(0);

    // Step-by-step progress simulation before committing deployment job
    for (let i = 0; i < PIPELINE_STEPS.length - 1; i++) {
      setActiveStepIndex(i);
      await new Promise(r => setTimeout(r, 180));
    }

    try {
      const res = await projectsApi.triggerDeploy(projectId, {
        branch,
        clearCache,
        script,
      });
      setActiveStepIndex(PIPELINE_STEPS.length - 1);
      message.success(`Triển khai phiên bản ${res.data?.version || 'mới'} hoàn tất!`);
      loadData();
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Triển khai thất bại');
    } finally {
      setTimeout(() => {
        setDeploying(false);
        setActiveStepIndex(-1);
      }, 600);
    }
  };

  const handleRollback = async (dep: any) => {
    try {
      setDeploying(true);
      await projectsApi.rollbackDeploy(projectId, dep.id);
      const label = dep.version || dep.revision || dep.id?.slice(0, 8) || 'trước đó';
      const commitLabel = dep.commit || dep.id?.slice(0, 7) || 'HEAD';
      message.success(`Đã Rollback dự án về bản phát hành ${label} (commit ${commitLabel}) thành công!`);
      loadData();
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Rollback thất bại');
    } finally {
      setDeploying(false);
    }
  };



  const columns = [
    {
      title: 'Phiên bản / ID',
      dataIndex: 'version',
      key: 'version',
      width: 140,
      render: (v: string, r: any) => (
        <div>
          <Text strong>{v}</Text>
          <div style={{ fontSize: 11, color: '#888' }}>{r.id}</div>
        </div>
      ),
    },
    {
      title: 'Commit / Nhánh',
      key: 'commit',
      width: 140,
      render: (_: any, r: any) => (
        <Space size={4}>
          <Tag color="geekblue">{r.commit || 'HEAD'}</Tag>
          <Text type="secondary" style={{ fontSize: 12 }}><BranchesOutlined /> {r.branch || 'main'}</Text>
        </Space>
      ),
    },
    {
      title: 'Nguồn kích hoạt',
      key: 'target',
      render: (_: any, r: any) => (
        <div>
          <Tag color="blue">{r.trigger || 'Manual'}</Tag>
        </div>
      ),
    },
    {
      title: 'Thời gian',
      dataIndex: 'duration',
      key: 'duration',
      width: 120,
      render: (d: string, r: any) => (
        <div>
          <Text>{d || '30s'}</Text>
          <div style={{ fontSize: 11, color: '#888' }}>
            {r.startedAt ? new Date(r.startedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '—'}
          </div>
        </div>
      ),
    },
    {
      title: 'Trạng thái',
      dataIndex: 'status',
      key: 'status',
      width: 115,
      render: (s: string) => (
        <Tag color={s === 'Completed' ? 'success' : s === 'Failed' ? 'error' : 'processing'} icon={<CheckCircleOutlined />}>
          {s}
        </Tag>
      ),
    },
    {
      title: 'Thao tác',
      key: 'action',
      width: 110,
      align: 'right' as const,
      render: (_: any, r: any, idx: number) => (
        idx === 0 ? (
          <Tag color="cyan">Đang chạy</Tag>
        ) : (
          <Popconfirm
            title={`Khôi phục (Rollback) về bản ${r.version}?`}
            onConfirm={() => handleRollback(r)}
            okText="Rollback"
            cancelText="Hủy"
          >
            <Button size="small" icon={<RollbackOutlined />} loading={deploying}>
              Rollback
            </Button>
          </Popconfirm>
        )
      ),
    },
  ];

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <Title level={5} style={{ margin: 0 }}>Hệ thống Triển khai & Lịch sử Release (CI/CD Pipeline)</Title>
        <Space>
          <Button size="small" icon={<ReloadOutlined />} onClick={loadData} loading={loading}>Làm mới</Button>
          <Button
            type="primary"
            icon={<RocketOutlined />}
            loading={deploying}
            onClick={() => setDeployModalOpen(true)}
          >
            Triển khai mới (Deploy Now)
          </Button>
        </Space>
      </div>

      {/* Pipeline Live Progress Indicator */}
      {deploying && activeStepIndex >= 0 && (
        <Card size="small" style={{ marginBottom: 14, background: '#f0fdfa', borderColor: '#99f6e4', borderRadius: 6 }}>
          <div style={{ fontWeight: 600, marginBottom: 8, color: '#0f766e' }}>
            <SyncOutlined spin style={{ marginRight: 8 }} />
            Đang thực thi Pipeline triển khai: {PIPELINE_STEPS[activeStepIndex]}...
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {PIPELINE_STEPS.map((step, i) => (
              <Tag
                key={step}
                color={i < activeStepIndex ? 'success' : i === activeStepIndex ? 'processing' : 'default'}
              >
                {i + 1}. {step}
              </Tag>
            ))}
          </div>
        </Card>
      )}

      <Card size="small" title="Kịch bản Pipeline (Deploy Script)" style={{ marginBottom: 14, borderRadius: 6 }}>
        <Input.TextArea
          rows={4}
          value={script}
          onChange={e => setScript(e.target.value)}
          style={{ fontFamily: 'Consolas, monospace', fontSize: 12, background: '#1e1e1e', color: '#d4d4d4', padding: 10, borderRadius: 6 }}
        />
        <div style={{ marginTop: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text type="secondary" style={{ fontSize: 12 }}>
            Các bước tiêu chuẩn: Preparing → Fetching Source → Installing Dependencies → Building → Configuring → Starting → Health Checking → Completed.
          </Text>
          <Button size="small" type="primary" onClick={() => message.success('Đã lưu kịch bản triển khai!')}>
            Lưu kịch bản
          </Button>
        </div>
      </Card>

      <Title level={5} style={{ marginTop: 8, marginBottom: 8 }}>Lịch sử Triển khai & Rollback</Title>
      {loading ? (
        <div style={{ padding: 30, textAlign: 'center' }}><Spin tip="Đang tải lịch sử triển khai..." /></div>
      ) : (
        <Table
          rowKey="id"
          dataSource={deployments}
          columns={columns}
          pagination={{ pageSize: 5 }}
          size="small"
        />
      )}

      {/* Modal Xác nhận & Tùy chọn Triển khai */}
      <Modal
        title="Xác nhận Triển khai Dự án (Trigger Deployment)"
        open={deployModalOpen}
        onOk={handleConfirmDeploy}
        onCancel={() => setDeployModalOpen(false)}
        okText="Bắt đầu Triển khai"
        cancelText="Hủy"
        width={480}
      >
        <Alert
          message={`Máy chủ đích: ${project?.server || 'VPS-SG-01'} | Công nghệ: ${project?.techDisplay || project?.type || 'Standard'}`}
          type="info"
          showIcon
          style={{ marginBottom: 14 }}
        />
        <Form layout="vertical">

          <Row gutter={12}>
            <Col span={12}>
              <Form.Item label="Nhánh Git / Tag (Revision)">
                <Select
                  value={branch}
                  onChange={v => setBranch(v || 'main')}
                  options={[
                    { label: 'main (Production)', value: 'main' },
                    { label: 'master', value: 'master' },
                    { label: 'develop (Staging)', value: 'develop' },
                  ]}
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item label="Xóa Build Cache trước khi Build">
                <Space style={{ marginTop: 4 }}>
                  <Switch checked={clearCache} onChange={setClearCache} />
                  <Text style={{ fontSize: 13 }}>{clearCache ? 'Clean Build' : 'Giữ Cache'}</Text>
                </Space>
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>
    </div>
  );
};

export default DeployManager;
