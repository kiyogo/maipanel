import React, { useState, useEffect } from 'react';
import { Form, Input, Button, Switch, Typography, Alert, Card, Space, Select, message, Spin } from '../../custom-ui';
import { GithubOutlined, SyncOutlined, SaveOutlined } from '@ant-design/icons';
import { projectsApi } from '../../api/endpoints';

const { Text, Title } = Typography;

interface GitConfigProps {
  projectId: string;
}

const GitConfig: React.FC<GitConfigProps> = ({ projectId }) => {
  const [gitUrl, setGitUrl] = useState('');
  const [branch, setBranch] = useState('main');
  const [autoDeploy, setAutoDeploy] = useState(true);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deploying, setDeploying] = useState(false);

  useEffect(() => {
    const fetchProj = async () => {
      try {
        setLoading(true);
        const res = await projectsApi.getOne(projectId);
        if (res.data) {
          setGitUrl(res.data.git || '');
          setBranch(res.data.branch || 'main');
        }
      } catch {
        // Fallback
      } finally {
        setLoading(false);
      }
    };
    if (projectId) fetchProj();
  }, [projectId]);

  const handleSave = async () => {
    try {
      setSaving(true);
      await projectsApi.update(projectId, { git: gitUrl, branch });
      message.success('Đã lưu cấu hình Git thành công!');
    } catch {
      message.error('Lưu cấu hình Git thất bại');
    } finally {
      setSaving(false);
    }
  };

  const handleDeploy = async () => {
    try {
      setDeploying(true);
      await projectsApi.action(projectId, 'deploy');
      message.success('Đã kéo mã nguồn mới nhất và chạy deploy pipeline thành công!');
    } catch {
      message.error('Triển khai mã nguồn thất bại');
    } finally {
      setDeploying(false);
    }
  };

  return (
    <div>
      <Title level={5}>Tích hợp Git (GitHub / GitLab / Bitbucket)</Title>
      <Alert message="Cấu hình Git cho phép hệ thống tự động triển khai (auto-deploy) mỗi khi bạn đẩy code (push) lên nhánh chỉ định." type="info" showIcon style={{ marginBottom: 16 }} />
      
      {loading ? (
        <div style={{ padding: 40, textAlign: 'center' }}><Spin tip="Đang nạp cấu hình Git..." /></div>
      ) : (
        <Card title="Cấu hình Repository" bordered={false} style={{ marginBottom: 16 }}>
          <Form layout="vertical">
            <Form.Item label="Đường dẫn Repository (Git URL)">
              <Input 
                value={gitUrl} 
                onChange={e => setGitUrl(e.target.value)} 
                placeholder="https://github.com/username/project.git" 
                prefix={<GithubOutlined />} 
              />
            </Form.Item>
            
            <Space size="large" style={{ display: 'flex', width: '100%', flexWrap: 'wrap' }}>
              <Form.Item label="Nhánh triển khai (Branch)" style={{ width: 220 }}>
                <Select value={branch} onChange={v => setBranch(v || 'main')} options={[{label: 'main', value: 'main'}, {label: 'master', value: 'master'}, {label: 'develop', value: 'develop'}]} />
              </Form.Item>
              
              <Form.Item label="Phương thức xác thực" style={{ width: 260 }}>
                <Select defaultValue="none" options={[{label: 'Không xác thực (Public Repo)', value: 'none'}, {label: 'Sử dụng SSH Deploy Key', value: 'ssh'}, {label: 'Personal Access Token', value: 'token'}]} />
              </Form.Item>
            </Space>

            <Form.Item label="Tự động triển khai (Auto Deploy Webhook)">
              <Switch checked={autoDeploy} onChange={setAutoDeploy} />
              <Text type="secondary" style={{ display: 'block', marginTop: 8 }}>
                URL Webhook: <Text code>{`${window.location.origin}/api/v1/projects/${projectId}/action?token=auto`}</Text>
              </Text>
            </Form.Item>

            <Space>
              <Button type="primary" icon={<SaveOutlined />} onClick={handleSave} loading={saving}>Lưu cấu hình Git</Button>
              <Button icon={<SyncOutlined />} onClick={handleDeploy} loading={deploying}>Kéo code mới nhất (Manual Pull)</Button>
            </Space>
          </Form>
        </Card>
      )}
    </div>
  );
};

export default GitConfig;
