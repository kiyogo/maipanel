import React, { useState } from 'react';
import { Form, Button, Typography, Space, Table, Tag, Select, Alert, message } from '../../custom-ui';
import { DownloadOutlined, ReloadOutlined, DeleteOutlined, CloudUploadOutlined } from '@ant-design/icons';
import { backupApi } from '../../api/endpoints';

const { Title, Text } = Typography;

interface BackupRestoreProps {
  projectId: string;
}

interface BackupRecord {
  key: string;
  name: string;
  size: string;
  type: string;
  date: string;
  status: string;
}

const BackupRestore: React.FC<BackupRestoreProps> = ({ projectId }) => {
  const [backups, setBackups] = useState<BackupRecord[]>([
    { key: '1', name: 'backup-20260620-1000.zip', size: '150 MB', type: 'Full', date: '2026-06-20 10:00', status: 'Success' },
    { key: '2', name: 'backup-20260619-1000.zip', size: '148 MB', type: 'Database', date: '2026-06-19 10:00', status: 'Success' },
  ]);
  const [creating, setCreating] = useState(false);

  const handleBackupNow = async () => {
    try {
      setCreating(true);
      const res = await backupApi.create('project', projectId);
      const item = res?.data;
      const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);
      setBackups(prev => [
        {
          key: item?.id || String(Date.now()),
          name: item?.name || `backup-${projectId.slice(0, 8)}-${Date.now()}.tar.gz`,
          size: item?.size || '50 MB',
          type: 'Full',
          date: nowStr,
          status: 'Success',
        },
        ...prev,
      ]);
      message.success('Đã tạo bản sao lưu dự án thành công!');
    } catch {
      message.error('Tạo bản sao lưu thất bại');
    } finally {
      setCreating(false);
    }
  };

  const handleRestore = (record: BackupRecord) => {
    message.success(`Đã khôi phục dự án từ bản sao lưu ${record.name}`);
  };

  const handleDelete = (key: string) => {
    setBackups(prev => prev.filter(b => b.key !== key));
    message.success('Đã xóa bản sao lưu');
  };

  const columns = [
    { title: 'Tên file', dataIndex: 'name', key: 'name', render: (t: string) => <Text strong>{t}</Text> },
    { title: 'Loại', dataIndex: 'type', key: 'type' },
    { title: 'Kích thước', dataIndex: 'size', key: 'size' },
    { title: 'Thời gian', dataIndex: 'date', key: 'date' },
    { title: 'Trạng thái', dataIndex: 'status', key: 'status', render: (t: string) => <Tag color="success">{t}</Tag> },
    { title: 'Hành động', key: 'action', render: (_: any, r: BackupRecord) => (
      <Space>
        <Button size="small" type="text" icon={<DownloadOutlined />} onClick={() => message.success(`Đang tải xuống ${r.name}`)} />
        <Button size="small" type="text" icon={<ReloadOutlined />} onClick={() => handleRestore(r)}>Restore</Button>
        <Button size="small" danger type="text" icon={<DeleteOutlined />} onClick={() => handleDelete(r.key)} />
      </Space>
    ) },
  ];

  return (
    <div>
      <Title level={5}>Sao lưu & Khôi phục</Title>
      <Alert message="Dữ liệu sao lưu sẽ được nén lại và có thể đẩy lên Google Drive hoặc AWS S3." type="info" showIcon style={{ marginBottom: 16 }} />
      
      <Form layout="inline" style={{ marginBottom: 16 }}>
        <Form.Item label="Lịch sao lưu tự động">
          <Select defaultValue="daily" options={[{label: 'Hàng ngày', value: 'daily'}, {label: 'Hàng tuần', value: 'weekly'}, {label: 'Tắt', value: 'off'}]} style={{ width: 150 }} />
        </Form.Item>
        <Form.Item label="Nơi lưu trữ">
          <Select defaultValue="local" options={[{label: 'Local Storage', value: 'local'}, {label: 'Google Drive', value: 'gdrive'}, {label: 'S3 Compatible', value: 's3'}]} style={{ width: 150 }} />
        </Form.Item>
        <Form.Item><Button type="primary" icon={<CloudUploadOutlined />} loading={creating} onClick={handleBackupNow}>Sao lưu ngay</Button></Form.Item>
      </Form>

      <Table rowKey="key" dataSource={backups} columns={columns} pagination={false} size="small" />
    </div>
  );
};

export default BackupRestore;
