import axios from 'axios';

// ===== Axios instance =====
const api = axios.create({
  baseURL: (import.meta as any).env.VITE_API_URL ?? '/api/v1',
  timeout: 30000,
});

// ===== Request interceptor – tự gắn JWT =====
api.interceptors.request.use((config) => {
  const token =
    localStorage.getItem('minepanel_token') ||
    sessionStorage.getItem('minepanel_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// ===== Response interceptor – handle 401 =====
api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && window.location.pathname !== '/login') {
      localStorage.removeItem('minepanel_token');
      localStorage.removeItem('minepanel_user');
      sessionStorage.removeItem('minepanel_token');
      sessionStorage.removeItem('minepanel_user');
      window.location.href = '/login';
    }
    return Promise.reject(err);
  },
);

export default api;
