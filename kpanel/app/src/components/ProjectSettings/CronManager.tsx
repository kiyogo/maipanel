import React, { useState } from 'react';
import { Form, Input, Button, Typography, Space, Table, Tag, Alert, message } from '../../custom-ui';
import { PlusOutlined, DeleteOutlined, PlayCircleOutlined } from '@ant-design/icons';

const { Title, Text } = Typography;

interface CronManagerProps {
  projectId: string;
}

interface CronJob {
  key: string;
  schedule: string;
  command: string;
  status: string;
  lastRun: string;
}

const CronManager: React.FC<CronManagerProps> = ({ projectId }) => {
  const [jobs, setJobs] = useState<CronJob[]>([
    { key: '1', schedule: '0 0 * * *', command: 'php artisan schedule:run', status: 'Active', lastRun: '1 giờ trước' },
    { key: '2', schedule: '*/5 * * * *', command: 'node script.js', status: 'Paused', lastRun: '5 phút trước' },
  ]);
  const [schedule, setSchedule] = useState('');
  const [command, setCommand] = useState('');

  const handleAdd = () => {
    const s = schedule.trim();
    const c = command.trim();
    if (!s || !c) {
      message.warning('Vui lòng nhập đầy đủ lịch trình cron và lệnh thực thi');
      return;
    }
    setJobs(prev => [
      { key: `${projectId}-${Date.now()}`, schedule: s, command: c, status: 'Active', lastRun: 'Chưa chạy' },
      ...prev,
    ]);
    setSchedule('');
    setCommand('');
    message.success('Đã thêm tác vụ Cron thành công!');
  };

  const handleRun = (job: CronJob) => {
    setJobs(prev => prev.map(j => (j.key === job.key ? { ...j, status: 'Active', lastRun: 'Vừa xong' } : j)));
    message.success(`Đã thực thi lệnh "${job.command}" thành công!`);
  };

  const handleDelete = (key: string) => {
    setJobs(prev => prev.filter(j => j.key !== key));
    message.success('Đã xóa tác vụ Cron');
  };

  const columns = [
    { title: 'Lịch trình (Cron)', dataIndex: 'schedule', key: 'schedule', render: (t: string) => <Text code>{t}</Text> },
    { title: 'Lệnh thực thi', dataIndex: 'command', key: 'command' },
    { title: 'Trạng thái', dataIndex: 'status', key: 'status', render: (t: string) => <Tag color={t === 'Active' ? 'success' : 'default'}>{t}</Tag> },
    { title: 'Lần chạy cuối', dataIndex: 'lastRun', key: 'lastRun' },
    { title: 'Hành động', key: 'action', render: (_: any, r: CronJob) => (
      <Space>
        <Button size="small" type="text" icon={<PlayCircleOutlined />} onClick={() => handleRun(r)}>Chạy ngay</Button>
        <Button size="small" danger type="text" icon={<DeleteOutlined />} onClick={() => handleDelete(r.key)} />
      </Space>
    ) },
  ];

  return (
    <div>
      <Title level={5}>Cron Jobs (Tác vụ định kỳ)</Title>
      <Alert message="Lưu ý: Các lệnh sẽ được thực thi dưới quyền của user sở hữu dự án này." type="info" showIcon style={{ marginBottom: 16 }} />
      
      <Form layout="inline" style={{ marginBottom: 16 }}>
        <Form.Item><Input placeholder="* * * * *" value={schedule} onChange={e => setSchedule(e.target.value)} style={{ width: 120 }} /></Form.Item>
        <Form.Item><Input placeholder="Lệnh cần chạy (vd: php artisan schedule:run)" value={command} onChange={e => setCommand(e.target.value)} style={{ width: 350 }} /></Form.Item>
        <Form.Item><Button type="primary" icon={<PlusOutlined />} onClick={handleAdd}>Thêm tác vụ</Button></Form.Item>
      </Form>

      <Table rowKey="key" dataSource={jobs} columns={columns} pagination={false} size="small" />
    </div>
  );
};

export default CronManager;
