import React, { useState } from 'react';
import { Form, Input, Button, Typography, Checkbox, Alert, Modal } from '../custom-ui';
import { UserOutlined, LockOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

const { Title, Text } = Typography;

const Login: React.FC = () => {
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [forgotModalOpen, setForgotModalOpen] = useState(false);
  const navigate = useNavigate();
  const { login } = useAuth();
  const { t } = useLanguage();

  const onFinish = async (values: { email: string; password: string }) => {
    setLoading(true);
    setError('');
    const email = (values.email || '').trim();
    const password = values.password || '';
    if (!email || !password) {
      setError('Tài khoản không hợp lệ');
      setLoading(false);
      return;
    }
    try {
      await login(email, password, rememberMe);
      navigate('/');
    } catch (err: any) {
      console.error(err);
      const apiMessage = err?.response?.data?.message;
      if (Array.isArray(apiMessage)) {
        setError(apiMessage.join(', '));
      } else if (typeof apiMessage === 'string') {
        setError(apiMessage);
      } else {
        setError('Tài khoản không hợp lệ');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: '#F5F5F5',
    }}>
      <div style={{
        width: 360,
        background: '#FFFFFF',
        borderRadius: 8,
        padding: '40px 36px',
        border: '1px solid #E0E0E0',
      }}>
        {/* Logo */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 28 }}>
          <div style={{
            width: 34, height: 34, borderRadius: 7, background: '#009688',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <span style={{ color: '#fff', fontWeight: 700, fontSize: 16 }}>M</span>
          </div>
          <Title level={4} style={{ margin: 0, fontWeight: 700 }}>Minepanel</Title>
        </div>

        <Text style={{ color: '#757575', fontSize: 13, display: 'block', marginBottom: 20 }}>
          {t('login.title')}
        </Text>

        {error && (
          <Alert message={error} type="error" showIcon style={{ marginBottom: 16, borderRadius: 5 }} />
        )}

        <Form layout="vertical" onFinish={onFinish} autoComplete="off">
          <Form.Item name="email">
            <Input
              prefix={<UserOutlined style={{ color: '#bbb' }} />}
              placeholder={t('login.placeholderEmail')}
              size="middle"
            />
          </Form.Item>

          <Form.Item name="password">
            <Input.Password
              prefix={<LockOutlined style={{ color: '#bbb' }} />}
              placeholder={t('login.placeholderPassword')}
              size="middle"
            />
          </Form.Item>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <Checkbox
              checked={rememberMe}
              onChange={(e: any) => setRememberMe(!!e?.target?.checked)}
            >
              <Text style={{ fontSize: 13 }}>{t('login.rememberMe')}</Text>
            </Checkbox>
            <a
              href="#forgot-password"
              onClick={(e) => {
                e.preventDefault();
                setForgotModalOpen(true);
              }}
              style={{ fontSize: 13, color: '#009688' }}
            >
              {t('login.forgotPassword')}
            </a>
          </div>

          <Button
            type="primary"
            htmlType="submit"
            loading={loading}
            block
            style={{ height: 38 }}
          >
            {t('login.btnSubmit')}
          </Button>
        </Form>

        <Text style={{ display: 'block', textAlign: 'center', marginTop: 20, color: '#bbb', fontSize: 12 }}>
          Minepanel v0.1.0 · © 2026
        </Text>
      </div>

      <Modal
        title={t('login.forgotPassword')}
        open={forgotModalOpen}
        onCancel={() => setForgotModalOpen(false)}
        footer={[
          <Button key="close" type="primary" onClick={() => setForgotModalOpen(false)}>
            Đã hiểu
          </Button>,
        ]}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingTop: 8 }}>
          <Alert
            type="info"
            showIcon
            message="Hướng dẫn khôi phục mật khẩu Minepanel"
            description="Vì lý do bảo mật máy chủ tự lưu trữ (Self-Hosted), mật khẩu quản trị viên chỉ có thể được đặt lại bởi Quản trị viên hệ thống (Administrator) hoặc qua dòng lệnh máy chủ Linux."
          />
          <div style={{ fontSize: 13, color: '#555', lineHeight: 1.6 }}>
            <div><strong>Cách 1:</strong> Liên hệ tài khoản <code>Administrator</code> để cập nhật mật khẩu trong mục <strong>Quản lý Tài khoản (/users)</strong>.</div>
            <div style={{ marginTop: 6 }}><strong>Cách 2 (Máy chủ Linux):</strong> Chạy lệnh đặt lại mật khẩu quản trị mặc định trên terminal máy chủ.</div>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default Login;
