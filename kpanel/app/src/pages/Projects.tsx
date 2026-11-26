import React, { useEffect, useState, useRef } from 'react';
import {
  Table,
  Button,
  Tag,
  Space,
  Typography,
  Modal,
  Form,
  Input,
  Select,
  Card,
  Row,
  Col,
  Badge,
  message,
  Popconfirm,
  Spin,
  Tooltip,
  Tabs,
  Divider,
  Switch,
  InputNumber,
  Checkbox,
  Progress,
  Alert
} from '../custom-ui';
import {
  SettingOutlined,
  PlusOutlined,
  DeleteOutlined,
  RocketOutlined,
  GithubOutlined,
  EditOutlined,
  EyeOutlined,
  HistoryOutlined,
  DownloadOutlined,
  StopOutlined,
  PlayCircleOutlined,
  ControlOutlined,
  ReloadOutlined,
  SearchOutlined,
  ClearOutlined,
  AppstoreOutlined,
  GlobalOutlined,
  BranchesOutlined,
  ApiOutlined,
  ThunderboltOutlined,
  ContainerOutlined,
  MoreOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  ExclamationCircleOutlined,
  FolderOpenOutlined,
  DatabaseOutlined,
  TableOutlined,
  CloudServerOutlined,
  SaveOutlined
} from '@ant-design/icons';
import { useNavigate, useParams } from 'react-router-dom';
import { KTable } from '../components/KTable';
import { projectsApi, serversApi, databasesApi } from '../api/endpoints';
import { useLanguage } from '../context/LanguageContext';

import DomainSslConfig from '../components/ProjectSettings/DomainSslConfig';
import GitConfig from '../components/ProjectSettings/GitConfig';
import EnvConfig from '../components/ProjectSettings/EnvConfig';
import LogViewer from '../components/ProjectSettings/LogViewer';
import PhpConfig from '../components/ProjectSettings/PhpConfig';
import ComposerManager from '../components/ProjectSettings/ComposerManager';
import NodePm2Config from '../components/ProjectSettings/NodePm2Config';
import PythonWsgiConfig from '../components/ProjectSettings/PythonWsgiConfig';
import CronManager from '../components/ProjectSettings/CronManager';
import BackupRestore from '../components/ProjectSettings/BackupRestore';
import Monitoring from '../components/ProjectSettings/Monitoring';
import FilesManager from '../components/ProjectSettings/FilesManager';
import DeployManager from '../components/ProjectSettings/DeployManager';
import RedisCacheConfig from '../components/ProjectSettings/RedisCacheConfig';
import SecurityConfig from '../components/ProjectSettings/SecurityConfig';
import GameServerConfig from '../components/ProjectSettings/GameServerConfig';
import AiDataConfig from '../components/ProjectSettings/AiDataConfig';
import DockerManager from '../components/ProjectSettings/DockerManager';
import MiscSettings from '../components/ProjectSettings/MiscSettings';

const { Title, Text, Paragraph } = Typography;

// ==========================================
// 1. Phân loại dự án chuẩn hóa Kpanel
// ==========================================
export type MainCategory = 'all' | 'website' | 'backend' | 'worker' | 'container' | 'other';

export interface ProjectData {
  id: string;
  name: string;
  category: MainCategory;
  type: string; // legacy type for compatibility
  techDisplay: string;
  server: string;
  domain?: string;
  status: 'running' | 'stopped' | 'degraded';
  createdAt: string;
  description?: string;
  git?: string;
  port?: number | string;
  upstreamUrl?: string;
  image?: string;
  ssl?: boolean;
  database?: string;
}

export const categoryMap: Record<MainCategory, { label: string; color: string; icon: React.ReactNode }> = {
  all: { label: 'Tất cả', color: 'default', icon: <AppstoreOutlined /> },
  website: { label: 'Website', color: 'green', icon: <GlobalOutlined /> },
  backend: { label: 'Backend / API', color: 'blue', icon: <ApiOutlined /> },
  worker: { label: 'Worker / Function', color: 'orange', icon: <ThunderboltOutlined /> },
  container: { label: 'Container', color: 'cyan', icon: <ContainerOutlined /> },
  other: { label: 'Dịch vụ khác', color: 'default', icon: <MoreOutlined /> },
};

const slugToCategoryMap: Record<string, MainCategory> = {
  all: 'all',
  website: 'website',
  backend: 'backend',
  worker: 'worker',
  container: 'container',
  other: 'other',
  // Backward compatibility with legacy URLs
  'web-php': 'website',
  'web-nodejs': 'website',
  static: 'website',
  'static-site': 'website',
  api: 'backend',
  'api-service': 'backend',
  'web-go': 'backend',
  'web-python': 'backend',
  java: 'backend',
  'java-spring': 'backend',
  rust: 'backend',
  docker: 'container',
  'web-proxy': 'other',
  'reverse-proxy': 'other',
  game: 'other',
  'game-server': 'other',
  data: 'other',
  'ai-data': 'other',
  app: 'other',
  application: 'other',
};

// ==========================================
// 2. Initial Mock Data (32 projects)
// ==========================================
const initialMockProjects: ProjectData[] = [
  // Website
  {
    id: '1',
    name: 'cms-laravel-store',
    category: 'website',
    type: 'web-php',
    techDisplay: 'Laravel 10 / PHP 8.2',
    server: 'VPS-SG-01',
    domain: 'cms.example.com',
    status: 'running',
    createdAt: '2026-05-10T10:00:00Z',
    git: 'https://github.com/example/laravel-cms',
    ssl: true,
    description: 'Nền tảng thương mại điện tử đa kênh sử dụng Laravel 10'
  },
  {
    id: '2',
    name: 'wordpress-blog',
    category: 'website',
    type: 'web-php',
    techDisplay: 'WordPress 6.4 / PHP 8.1',
    server: 'VPS-TYO-02',
    domain: 'blog.example.com',
    status: 'running',
    createdAt: '2026-05-12T14:30:00Z',
    git: 'https://github.com/example/wp-theme',
    ssl: true,
    description: 'Trang tin tức và blog công nghệ chuẩn SEO'
  },
  {
    id: '3',
    name: 'web-shop-react',
    category: 'website',
    type: 'web-nodejs',
    techDisplay: 'React 18 / Vite / Nginx',
    server: 'VPS-SG-01',
    domain: 'shop.example.com',
    status: 'running',
    createdAt: '2026-05-01T08:00:00Z',
    git: 'https://github.com/example/web-shop',
    ssl: true,
    description: 'Giao diện cửa hàng trực tuyến SPA build tĩnh tối ưu hóa CDN'
  },
  {
    id: '4',
    name: 'docs-hugo-site',
    category: 'website',
    type: 'static',
    techDisplay: 'Hugo Static / Nginx',
    server: 'VPS-SG-01',
    domain: 'docs.example.com',
    status: 'running',
    createdAt: '2026-04-10T11:15:00Z',
    git: 'https://github.com/example/docs',
    ssl: true,
    description: 'Trang tài liệu kỹ thuật tĩnh sinh bởi Hugo siêu tốc'
  },
  {
    id: '5',
    name: 'astro-landing-page',
    category: 'website',
    type: 'static',
    techDisplay: 'Astro 4 / SSG',
    server: 'VPS-TYO-02',
    domain: 'landing.example.com',
    status: 'running',
    createdAt: '2026-04-12T16:40:00Z',
    git: 'https://github.com/example/astro-landing',
    ssl: true,
    description: 'Landing page giới thiệu sản phẩm tối ưu 100/100 Lighthouse'
  },

  // Backend / API
  {
    id: '9',
    name: 'express-api-gateway',
    category: 'backend',
    type: 'api',
    techDisplay: 'Express / Node.js 18',
    server: 'VPS-TYO-02',
    domain: 'api-node.example.com',
    status: 'running',
    createdAt: '2026-05-03T11:20:00Z',
    git: 'https://github.com/example/express-api',
    port: 3001,
    ssl: true,
    description: 'Cổng API xác thực và điều hướng vi dịch vụ Node.js'
  },
  {
    id: '10',
    name: 'gin-auth-service',
    category: 'backend',
    type: 'web-go',
    techDisplay: 'Gin / Go 1.22',
    server: 'VPS-SG-01',
    domain: 'auth.go.example.com',
    status: 'running',
    createdAt: '2026-05-05T12:00:00Z',
    git: 'https://github.com/example/gin-auth',
    port: 8081,
    ssl: true,
    description: 'Dịch vụ xác thực JWT phân tán viết bằng Golang Gin Gonic'
  },
  {
    id: '11',
    name: 'fiber-microservice',
    category: 'backend',
    type: 'web-go',
    techDisplay: 'Fiber / Go 1.21',
    server: 'VPS-US-04',
    domain: 'fiber.example.com',
    status: 'running',
    createdAt: '2026-05-08T15:30:00Z',
    git: 'https://github.com/example/fiber-service',
    port: 8082,
    description: 'Microservice xử lý sự kiện realtime qua WebSocket'
  },
  {
    id: '12',
    name: 'fastapi-backend',
    category: 'backend',
    type: 'web-python',
    techDisplay: 'FastAPI / Python 3.11',
    server: 'VPS-SG-01',
    domain: 'fast.example.com',
    status: 'running',
    createdAt: '2026-04-25T13:10:00Z',
    git: 'https://github.com/example/fastapi',
    port: 8000,
    ssl: true,
    description: 'API tính toán và xử lý dữ liệu bất đồng bộ FastAPI'
  },
  {
    id: '13',
    name: 'graphql-federation-gateway',
    category: 'backend',
    type: 'api',
    techDisplay: 'Apollo GraphQL / Node 20',
    server: 'VPS-SG-01',
    domain: 'graphql.example.com',
    status: 'running',
    createdAt: '2026-04-15T08:30:00Z',
    git: 'https://github.com/example/graphql-mw',
    port: 4000,
    ssl: true,
    description: 'Cổng GraphQL Subgraph hợp nhất toàn bộ dữ liệu microservices'
  },
  {
    id: '14',
    name: 'stripe-payment-service',
    category: 'backend',
    type: 'api',
    techDisplay: 'Stripe API / Node 20',
    server: 'VPS-TYO-02',
    domain: 'pay.example.com',
    status: 'running',
    createdAt: '2026-04-19T13:50:00Z',
    port: 5001,
    ssl: true,
    description: 'Microservice xử lý thanh toán và tiếp nhận Webhook Stripe'
  },
  {
    id: '15',
    name: 'spring-boot-ecommerce',
    category: 'backend',
    type: 'java',
    techDisplay: 'Spring Boot 3.2 / Java 21',
    server: 'VPS-FRA-03',
    domain: 'spring.example.com',
    status: 'running',
    createdAt: '2026-04-02T10:00:00Z',
    git: 'https://github.com/example/spring-shop',
    port: 8080,
    ssl: true,
    description: 'Hệ thống lõi giao dịch tài chính doanh nghiệp nền tảng Java Spring'
  },
  {
    id: '16',
    name: 'actix-web-highperf',
    category: 'backend',
    type: 'rust',
    techDisplay: 'Actix Web 4 / Rust 1.78',
    server: 'VPS-SG-01',
    domain: 'rust.example.com',
    status: 'running',
    createdAt: '2026-04-14T09:20:00Z',
    git: 'https://github.com/example/actix-app',
    port: 8090,
    ssl: true,
    description: 'Dịch vụ phân tích dữ liệu hiệu năng cực cao viết bằng Rust Actix'
  },
  {
    id: '17',
    name: 'axum-telemetry-collector',
    category: 'backend',
    type: 'rust',
    techDisplay: 'Axum 0.7 / Tokio / Rust',
    server: 'VPS-TYO-02',
    domain: '',
    port: 9091,
    status: 'running',
    createdAt: '2026-04-16T12:00:00Z',
    description: 'Trạm thu thập metrics và telemetry từ các máy chủ agent'
  },

  // Worker / Function
  {
    id: '18',
    name: 'celery-data-sync',
    category: 'worker',
    type: 'web-python',
    techDisplay: 'Celery / Redis / Python 3.12',
    server: 'VPS-SG-01',
    domain: '',
    status: 'running',
    createdAt: '2026-05-02T08:00:00Z',
    git: 'https://github.com/example/celery-worker',
    description: 'Worker xử lý hàng đợi đồng bộ kho hàng và đơn hàng nền tảng Redis'
  },
  {
    id: '19',
    name: 'quarkus-event-bus',
    category: 'worker',
    type: 'java',
    techDisplay: 'Quarkus / Java 21 / Kafka',
    server: 'VPS-US-04',
    domain: '',
    status: 'running',
    createdAt: '2026-04-08T14:10:00Z',
    description: 'Worker kết nối Apache Kafka xử lý hàng đợi giao dịch phi tập trung'
  },
  {
    id: '20',
    name: 'custom-cron-runner',
    category: 'worker',
    type: 'other',
    techDisplay: 'Cron Daemon / Shell Engine',
    server: 'VPS-US-04',
    domain: '',
    status: 'running',
    createdAt: '2026-03-20T18:00:00Z',
    description: 'Bộ lập lịch định kỳ thực thi các shell scripts và báo cáo tự động'
  },
  {
    id: '21',
    name: 'db-nightly-cleanup',
    category: 'worker',
    type: 'rust',
    techDisplay: 'Tokio Worker / Rust / PostgreSQL',
    server: 'VPS-FRA-03',
    domain: '',
    status: 'running',
    createdAt: '2026-04-18T04:00:00Z',
    description: 'Tác vụ chạy ngầm dọn dẹp phân vùng cơ sở dữ liệu và lưu trữ snapshot'
  },

  // Container
  {
    id: '22',
    name: 'docker-registry-private',
    category: 'container',
    type: 'docker',
    techDisplay: 'Docker Registry V2 / SSL',
    server: 'VPS-FRA-03',
    domain: 'registry.example.com',
    status: 'running',
    createdAt: '2026-03-25T09:00:00Z',
    git: 'https://github.com/example/registry',
    image: 'registry:2',
    port: '5000:5000',
    ssl: true,
    description: 'Private Container Registry lưu trữ Docker images nội bộ'
  },
  {
    id: '23',
    name: 'k8s-ingress-stack',
    category: 'container',
    type: 'docker',
    techDisplay: 'Kubernetes Ingress / Helm',
    server: 'VPS-SG-01',
    domain: 'k8s.example.com',
    status: 'running',
    createdAt: '2026-04-01T15:00:00Z',
    image: 'nginx-ingress:latest',
    description: 'Cụm điều phối lưu lượng mạng nội bộ Kubernetes cluster'
  },

  // Dịch vụ khác
  {
    id: '24',
    name: 'nginx-proxy-main',
    category: 'other',
    type: 'web-proxy',
    techDisplay: 'Nginx Reverse Proxy / SSL',
    server: 'VPS-TYO-02',
    domain: 'proxy.example.com',
    upstreamUrl: 'http://127.0.0.1:8080',
    status: 'running',
    createdAt: '2026-04-20T16:00:00Z',
    ssl: true,
    description: 'Cổng chuyển tiếp Reverse Proxy định tuyến tên miền chính'
  },
  {
    id: '25',
    name: 'traefik-gateway',
    category: 'other',
    type: 'web-proxy',
    techDisplay: 'Traefik v3 Dynamic Proxy',
    server: 'VPS-FRA-03',
    domain: 'gateway.example.com',
    upstreamUrl: 'http://127.0.0.1:8081',
    status: 'running',
    createdAt: '2026-04-22T10:45:00Z',
    description: 'Edge router và load balancer động Traefik'
  },
  {
    id: '26',
    name: 'django-portal',
    category: 'other',
    type: 'web-python',
    techDisplay: 'Django 5.0 / Python 3.12',
    server: 'VPS-FRA-03',
    domain: 'django.example.com',
    status: 'running',
    createdAt: '2026-04-18T09:00:00Z',
    git: 'https://github.com/example/django-portal',
    ssl: true,
    description: 'Cổng thông tin nhân sự nội bộ Django 5.0'
  },
  {
    id: '27',
    name: 'minecraft-survival-server',
    category: 'other',
    type: 'game',
    techDisplay: 'Paper Minecraft 1.20.4',
    server: 'VPS-SG-01',
    domain: 'mc.example.com',
    port: 25565,
    status: 'running',
    createdAt: '2026-05-01T12:00:00Z',
    description: 'Máy chủ game Minecraft sinh tồn PaperMC cấu hình cao'
  },
  {
    id: '28',
    name: 'cs2-competitive-match',
    category: 'other',
    type: 'game',
    techDisplay: 'CS2 Dedicated 128-tick',
    server: 'VPS-TYO-02',
    domain: 'cs2.example.com',
    port: 27015,
    status: 'running',
    createdAt: '2026-05-04T18:00:00Z',
    description: 'Máy chủ CS2 thi đấu giải nội bộ tickrate 128'
  },
  {
    id: '29',
    name: 'fivem-roleplay-city',
    category: 'other',
    type: 'game',
    techDisplay: 'FiveM FXServer Custom RP',
    server: 'VPS-FRA-03',
    domain: 'fivem.example.com',
    port: 30120,
    status: 'running',
    createdAt: '2026-05-10T20:15:00Z',
    description: 'Thành phố ảo FiveM GTA V Roleplay đa người chơi'
  },
  {
    id: '30',
    name: 'electron-desktop-sync',
    category: 'other',
    type: 'app',
    techDisplay: 'Electron Desktop / Node.js',
    server: 'VPS-US-04',
    domain: 'sync.app.example.com',
    status: 'running',
    createdAt: '2026-03-30T11:00:00Z',
    git: 'https://github.com/example/electron-app',
    description: 'Máy chủ đồng bộ dữ liệu tệp tin cho ứng dụng máy tính Electron'
  },
  {
    id: '31',
    name: 'llm-rag-pipeline',
    category: 'other',
    type: 'data',
    techDisplay: 'LangChain + Chroma Vector DB',
    server: 'VPS-FRA-03',
    domain: 'rag.ai.example.com',
    status: 'running',
    createdAt: '2026-05-02T10:00:00Z',
    git: 'https://github.com/example/rag-pipeline',
    description: 'Pipeline truy vấn dữ liệu ngữ nghĩa RAG cho hệ thống hỏi đáp'
  },
  {
    id: '32',
    name: 'tensorflow-model-trainer',
    category: 'other',
    type: 'data',
    techDisplay: 'TensorFlow 2.15 / CUDA 12',
    server: 'VPS-FRA-03',
    domain: '',
    status: 'running',
    createdAt: '2026-05-06T17:45:00Z',
    description: 'Tiến trình huấn luyện mô hình học sâu tận dụng GPU phân tán'
  }
];

// Tab config for Single Service projects
const editTabsConfig: Record<string, string[]> = {
  'web-php': ['overview', 'domain', 'ssl', 'git', 'env', 'logs', 'php', 'composer', 'cron', 'backup', 'monitor', 'files', 'redis', 'cache', 'security', 'access', 'deploy'],
  'web-nodejs': ['overview', 'domain', 'ssl', 'git', 'env', 'logs', 'pm2', 'cron', 'backup', 'monitor', 'files', 'redis', 'cache', 'security', 'access', 'deploy'],
  'web-proxy': ['overview', 'domain', 'ssl', 'env', 'logs', 'cache', 'security', 'access', 'monitor'],
  'web-go': ['overview', 'domain', 'ssl', 'git', 'env', 'logs', 'goVersion', 'cron', 'backup', 'monitor', 'files', 'redis', 'cache', 'security', 'access', 'deploy'],
  'web-python': ['overview', 'domain', 'ssl', 'git', 'env', 'logs', 'gunicorn', 'uvicorn', 'cron', 'backup', 'monitor', 'files', 'redis', 'cache', 'security', 'access', 'deploy'],
  game: ['overview', 'serverConfig', 'plugins', 'mods', 'players', 'logs', 'backup', 'monitor', 'security'],
  app: ['overview', 'domain', 'ssl', 'git', 'env', 'logs', 'cron', 'backup', 'monitor', 'files', 'security', 'deploy'],
  data: ['overview', 'model', 'gpu', 'inference', 'vectorDb', 'embedding', 'env', 'logs', 'monitor', 'security'],
  api: ['overview', 'domain', 'ssl', 'git', 'env', 'logs', 'rateLimit', 'cron', 'backup', 'monitor', 'files', 'redis', 'cache', 'security', 'access', 'deploy'],
  docker: ['overview', 'containers', 'images', 'volumes', 'networks', 'env', 'logs', 'monitor', 'security', 'backup'],
  static: ['overview', 'domain', 'ssl', 'git', 'files', 'logs', 'cache', 'security', 'deploy'],
  java: ['overview', 'domain', 'ssl', 'git', 'env', 'logs', 'javaVersion', 'build', 'cron', 'backup', 'monitor', 'files', 'redis', 'cache', 'security', 'access', 'deploy'],
  rust: ['overview', 'domain', 'ssl', 'git', 'env', 'logs', 'version', 'build', 'cron', 'backup', 'monitor', 'files', 'redis', 'cache', 'security', 'access', 'deploy'],
  other: ['overview', 'domain', 'ssl', 'git', 'env', 'files', 'logs', 'monitor'],
};

const tabLabelMap: Record<string, string> = {
  overview: 'Tổng quan',
  architecture: 'Tổng quan kiến trúc',
  frontendConfig: 'Frontend (Web UI)',
  backendConfig: 'Backend (API Service)',
  domain: 'Tên miền & SSL',
  ssl: 'Chứng chỉ SSL',
  git: 'Git Repository',
  env: 'Biến môi trường (.env)',
  logs: 'Nhật ký (Logs)',
  php: 'Cấu hình PHP',
  composer: 'Composer',
  pm2: 'Quản lý PM2 Node',
  gunicorn: 'Gunicorn / WSGI',
  uvicorn: 'Uvicorn ASGI',
  cron: 'Tác vụ Cron',
  backup: 'Sao lưu & Phục hồi',
  monitor: 'Giám sát tài nguyên',
  files: 'Quản lý tệp tin',
  deploy: 'Triển khai (Deploy)',
  redis: 'Redis Cache',
  cache: 'Bộ nhớ đệm',
  security: 'Bảo mật & Tường lửa',
  access: 'Phân quyền truy cập',
  serverConfig: 'Cấu hình Game Server',
  plugins: 'Plugins',
  mods: 'Mods',
  players: 'Người chơi',
  model: 'Mô hình AI',
  gpu: 'Cấu hình GPU',
  inference: 'Suy luận AI',
  vectorDb: 'Vector DB',
  embedding: 'Embedding',
  containers: 'Containers Docker',
  images: 'Docker Images',
  volumes: 'Docker Volumes',
  networks: 'Mạng Docker',
  goVersion: 'Phiên bản Go',
  javaVersion: 'Phiên bản Java',
  rateLimit: 'Giới hạn tốc độ',
  settings: 'Cài đặt',
  version: 'Phiên bản',
  build: 'Cấu hình Build',
};

export const Projects: React.FC = () => {
  const navigate = useNavigate();
  const { category: urlCategory } = useParams<{ category?: string }>();
  const { t, language } = useLanguage();

  const [projects, setProjects] = useState<ProjectData[]>(initialMockProjects);
  const [servers, setServers] = useState<Array<{ id: string; name: string; status?: string; os?: string; gpu?: number }>>([]);
  const [databases, setDatabases] = useState<Array<{ id: string; name: string; type: string; server: string; port: number; status: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  // Active Category state
  const [activeCategory, setActiveCategory] = useState<MainCategory>(
    urlCategory && slugToCategoryMap[urlCategory] ? slugToCategoryMap[urlCategory] : 'all'
  );

  // Sub-filter for "Dịch vụ khác"
  const [otherSubFilter, setOtherSubFilter] = useState<string>('all');

  // Search & Multi-filters
  const [search, setSearch] = useState('');
  const [serverFilter, setServerFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [techFilter, setTechFilter] = useState<string>('all');

  // Create Modal & Dynamic Dependent State
  const [open, setOpen] = useState(false);
  const [showAdvancedCreate, setShowAdvancedCreate] = useState(false);
  const [createCategory, setCreateCategory] = useState<MainCategory>('website');
  const [sourceType, setSourceType] = useState<string>('git');
  const [gitAuthType, setGitAuthType] = useState<string>('none');
  const [autoDeployGit, setAutoDeployGit] = useState<boolean>(true);
  const [deployNowOnCreate, setDeployNowOnCreate] = useState<boolean>(true);

  // Website dependent states
  const [websiteMode, setWebsiteMode] = useState<'static' | 'runtime'>('runtime');
  const [websiteTech, setWebsiteTech] = useState<string>('Next.js 14');

  // Backend / API dependent states
  const [backendLang, setBackendLang] = useState<string>('Rust');

  // Worker dependent states
  const [workerSubType, setWorkerSubType] = useState<string>('background');
  const [cronPreset, setCronPreset] = useState<string>('*/5 * * * *');

  // Container dependent states
  const [containerMethod, setContainerMethod] = useState<string>('image');

  // Other Services dependent states
  const [otherSubType, setOtherSubType] = useState<string>('proxy');
  const [enableGpuAi, setEnableGpuAi] = useState<boolean>(false);

  // Edit Modal & Change Impact Detection
  const [editOpen, setEditOpen] = useState(false);
  const [advancedEdit, setAdvancedEdit] = useState(false);
  const [editTab, setEditTab] = useState('overview');
  const [selectedProject, setSelectedProject] = useState<ProjectData | null>(null);

  // Detail, Log & Delete Modals
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailTab, setDetailTab] = useState('overview');
  const [logOpen, setLogOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProjectData | null>(null);
  const [delRemoveDeploy, setDelRemoveDeploy] = useState<boolean>(false);
  const [delRemoveSource, setDelRemoveSource] = useState<boolean>(false);

  // Forms & Table Selection
  const [form] = Form.useForm();
  const [editForm] = Form.useForm();
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [batchAction, setBatchAction] = useState<string>('');
  const [deleteConfirmKey, setDeleteConfirmKey] = useState<string | null>(null);
  const [actionConfirmKey, setActionConfirmKey] = useState<string | null>(null);
  const [hoverKey, setHoverKey] = useState<string | null>(null);

  useEffect(() => {
    if (urlCategory && slugToCategoryMap[urlCategory]) {
      setActiveCategory(slugToCategoryMap[urlCategory]);
    }
  }, [urlCategory]);

  const handleCategoryChange = (key: string) => {
    const nextCat = key as MainCategory;
    setActiveCategory(nextCat);
    navigate(`/projects/${nextCat}`);
  };

  const loadData = async () => {
    try {
      setLoading(true);
      const [projRes, servRes, dbRes] = await Promise.all([
        projectsApi.getAll(),
        serversApi.getAll(),
        databasesApi.getAll().catch(() => ({ data: [] }))
      ]);
      const projList: ProjectData[] = (Array.isArray(projRes?.data)
        ? projRes.data
        : (Array.isArray(projRes?.data?.data) ? projRes.data.data : [])
      ).map((p: any) => ({
        ...p,
        description: p.description ?? p.notes ?? '',
      }));
      const servList = Array.isArray(servRes?.data)
        ? servRes.data
        : (Array.isArray(servRes?.data?.data) ? servRes.data.data : []);
      const dbList = Array.isArray(dbRes?.data)
        ? dbRes.data
        : (Array.isArray(dbRes?.data?.data) ? dbRes.data.data : []);

      setProjects(projList);
      setServers(servList);
      setDatabases(dbList);
    } catch {
      setProjects(initialMockProjects);
      message.error(t('projects.msgErrorLoad') || 'Không thể tải danh sách dự án');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Safe date formatter to completely eliminate "Invalid Date"
  const formatDate = (val?: string) => {
    if (!val) return '—';
    const d = new Date(val);
    if (isNaN(d.getTime())) return '—';
    const localeMap: Record<string, string> = { vi: 'vi-VN', en: 'en-US', ja: 'ja-JP', zh: 'zh-CN' };
    return d.toLocaleDateString(localeMap[language] || 'vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });
  };

  // Safe server & database lists
  const safeServers = Array.isArray(servers) ? servers : [];
  const safeDatabases = Array.isArray(databases) ? databases : [];
  const serverOptions = [
    { label: 'Tất cả máy chủ', value: 'all' },
    ...safeServers.map(s => ({ label: s.name, value: s.name }))
  ];
  const deployServerOptions = safeServers.map(s => ({
    value: s.name,
    disabled: s.status === 'offline',
    label: (
      <Space size={6}>
        <Badge status={s.status === 'online' ? 'success' : s.status === 'warning' ? 'warning' : 'error'} />
        <span>{s.name}</span>
        {s.os && <Text type="secondary" style={{ fontSize: 12 }}>({s.os}{s.gpu ? ' • GPU' : ''})</Text>}
        {s.status === 'offline' && <Tag color="error">Offline</Tag>}
      </Space>
    )
  }));

  // Filtering projects
  const safeProjects = Array.isArray(projects) ? projects : [];
  const filteredProjects = safeProjects.filter(p => {
    // 1. Primary Category Filter
    if (activeCategory !== 'all') {
      const pCat = p.category || (p.type === 'web-nodejs' || p.type === 'web-php' || p.type === 'static' ? 'website' : 'other');
      if (pCat !== activeCategory) return false;
    }

    // 2. Sub-filter for "Dịch vụ khác"
    if (activeCategory === 'other' && otherSubFilter !== 'all') {
      if (otherSubFilter === 'game' && p.type !== 'game') return false;
      if (otherSubFilter === 'data' && p.type !== 'data') return false;
      if (otherSubFilter === 'proxy' && p.type !== 'web-proxy') return false;
      if (otherSubFilter === 'app' && p.type !== 'app') return false;
    }

    // 3. Search input
    if (search) {
      const q = search.toLowerCase();
      const matchName = p.name && p.name.toLowerCase().includes(q);
      const matchDomain = p.domain && p.domain.toLowerCase().includes(q);
      const matchTech = p.techDisplay && p.techDisplay.toLowerCase().includes(q);
      if (!matchName && !matchDomain && !matchTech) return false;
    }

    // 4. Server Filter
    if (serverFilter !== 'all' && p.server !== serverFilter) return false;

    // 5. Status Filter
    if (statusFilter !== 'all' && p.status !== statusFilter) return false;

    // 6. Technology Filter
    if (techFilter !== 'all') {
      const techStr = (p.techDisplay || p.type || '').toLowerCase();
      if (!techStr.includes(techFilter.toLowerCase())) return false;
    }

    return true;
  });

  // Export Data to CSV or Excel
  const handleExport = (format: 'excel' | 'csv') => {
    try {
      if (filteredProjects.length === 0) {
        message.warning('Không có dữ liệu dự án để xuất.');
        return;
      }

      const headers = ['ID', 'Tên dự án', 'Phân loại', 'Công nghệ', 'Máy chủ', 'Tên miền / Host', 'Trạng thái', 'Ngày tạo', 'Mô tả'];
      const rows = filteredProjects.map(p => [
        p.id,
        p.name,
        categoryMap[p.category || 'website']?.label || p.category,
        p.techDisplay || p.type,
        p.server,
        p.domain || p.upstreamUrl || (p.port ? `Port ${p.port}` : '—'),
        p.status === 'running' ? 'Hoạt động' : (p.status === 'degraded' ? 'Giảm hiệu năng' : 'Tạm dừng'),
        formatDate(p.createdAt),
        (p.description || '').replace(/"/g, '""'),
      ]);

      if (format === 'csv') {
        const csvContent = '\uFEFF' + [
          headers.map(h => `"${h}"`).join(','),
          ...rows.map(r => r.map(c => `"${c}"`).join(','))
        ].join('\r\n');

        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', `kpanel-projects-${activeCategory}-${new Date().toISOString().slice(0, 10)}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        message.success('Xuất tệp CSV thành công!');
      } else {
        const tableHtml = `
          <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
          <head><meta charset="utf-8"/><title>Kpanel Projects</title></head>
          <body>
            <table border="1">
              <thead><tr style="background:#009688;color:#ffffff;font-weight:bold;">${headers.map(h => `<th>${h}</th>`).join('')}</tr></thead>
              <tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody>
            </table>
          </body>
          </html>
        `;
        const blob = new Blob(['\uFEFF' + tableHtml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', `kpanel-projects-${activeCategory}-${new Date().toISOString().slice(0, 10)}.xls`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        message.success('Xuất tệp Excel thành công!');
      }
    } catch {
      message.error('Lỗi khi xuất tệp dữ liệu.');
    }
  };

  // Actions
  const handleAction = async (id: string, actionName: 'start' | 'stop' | 'restart' | 'deploy') => {
    try {
      setActionLoading(`${actionName}-${id}`);
      message.loading({ content: `Đang xử lý ${actionName}...`, key: `act-${id}` });
      const res = await projectsApi.action(id, actionName);
      const nextStatus = res?.data?.status || (actionName === 'stop' ? 'stopped' : 'running');
      setSelectedProject(prev => (prev && prev.id === id ? { ...prev, status: nextStatus } : prev));
      message.success({
        content: actionName === 'restart'
          ? 'Khởi động lại dịch vụ thành công!'
          : (actionName === 'start' ? 'Dịch vụ đã được kích hoạt!' : 'Thao tác hoàn tất thành công!'),
        key: `act-${id}`,
      });
      loadData();
    } catch (err: any) {
      message.error({ content: err?.response?.data?.message || err?.message || 'Thao tác thất bại', key: `act-${id}` });
    } finally {
      setActionLoading(null);
    }
  };

  const handleToggleStatus = async (record: ProjectData) => {
    const nextStatus = record.status === 'running' ? 'stopped' : 'running';
    message.loading({ content: t('projects.msgProcessing') || 'Đang xử lý...', key: 'proj_status' });
    try {
      await projectsApi.action(record.id, nextStatus === 'running' ? 'start' : 'stop');
      setSelectedProject(prev => (prev && prev.id === record.id ? { ...prev, status: nextStatus } : prev));
      message.success({
        content: nextStatus === 'running' ? (t('projects.msgStarted') || 'Dự án đã khởi động') : (t('projects.msgStopped') || 'Dự án đã dừng'),
        key: 'proj_status',
        duration: 2,
      });
      loadData();
    } catch {
      message.error({ content: t('projects.msgErrorToggle') || 'Lỗi khi chuyển trạng thái', key: 'proj_status' });
    }
  };

  const handleDelete = async (id: string, options?: { removeDeployFiles?: boolean; removeSourceCode?: boolean }) => {
    try {
      await projectsApi.remove(id, options);
      message.success(
        options?.removeDeployFiles || options?.removeSourceCode
          ? 'Đã xóa dự án và dọn dẹp tệp trên máy chủ thành công!'
          : (t('projects.msgSuccessDelete') || 'Đã xóa dự án khỏi danh sách quản lý.')
      );
      setDeleteTarget(null);
      setDelRemoveDeploy(false);
      setDelRemoveSource(false);
      loadData();
    } catch {
      message.error(t('projects.msgErrorDelete') || 'Lỗi khi xóa dự án.');
    }
  };

  const handleEdit = async (record: ProjectData) => {
    setSelectedProject(record);
    setEditTab('overview');
    setAdvancedEdit(false);
    editForm.setFieldsValue(record);
    setEditOpen(true);
    try {
      const res = await projectsApi.getOne(record.id);
      if (res.data) {
        const normalized = { ...res.data, description: res.data.description ?? res.data.notes ?? '' };
        setSelectedProject(normalized);
        editForm.setFieldsValue(normalized);
      }
    } catch {
      // Keep local record
    }
  };

  const handleSaveEditWithImpactCheck = (shouldDeploy: boolean) => {
    if (!selectedProject) return;
    editForm.validateFields().then(async (v: any) => {
      const warnings: string[] = [];
      if (v.port !== undefined && String(v.port) !== String(selectedProject.port || '')) {
        warnings.push(`• Thay đổi Cổng (${selectedProject.port || 'mặc định'} → ${v.port}) sẽ khởi động lại dịch vụ và cập nhật upstream.`);
      }
      if (v.domain !== undefined && String(v.domain) !== String(selectedProject.domain || '')) {
        warnings.push(`• Thay đổi Tên miền (${selectedProject.domain || 'trống'} → ${v.domain}) sẽ cập nhật cấu hình Reverse Proxy & SSL.`);
      }
      if (v.server !== undefined && v.server !== selectedProject.server) {
        warnings.push(`• Chuyển máy chủ (${selectedProject.server} → ${v.server}) yêu cầu đồng bộ lại môi trường triển khai.`);
      }

      const executeUpdate = async () => {
        const updatePayload = { ...v, notes: v.description ?? v.notes };
        await projectsApi.update(selectedProject.id, updatePayload);
        if (shouldDeploy) {
          await projectsApi.triggerDeploy(selectedProject.id, { trigger: 'Config Change & Redeploy' }).catch(() => {});
          message.success('Đã lưu cấu hình và kích hoạt triển khai lại thành công!');
        } else {
          message.success('Đã lưu cấu hình dự án (không khởi động lại tiến trình)!');
        }
        setEditOpen(false);
        loadData();
      };

      if (warnings.length > 0) {
        Modal.confirm({
          title: 'Cảnh báo tác động khi thay đổi cấu hình',
          content: (
            <div>
              <div style={{ marginBottom: 8 }}>Hệ thống phát hiện các thay đổi ảnh hưởng đến dịch vụ đang chạy:</div>
              {warnings.map((w, idx) => <div key={idx} style={{ color: '#d48806', fontSize: 13, marginBottom: 4 }}>{w}</div>)}
            </div>
          ),
          okText: shouldDeploy ? 'Lưu & Triển khai ngay' : 'Xác nhận Lưu',
          cancelText: 'Hủy',
          onOk: executeUpdate,
        });
      } else {
        await executeUpdate();
      }
    });
  };

  const handleViewDetail = (record: ProjectData) => {
    setSelectedProject(record);
    setDetailTab('overview');
    setDetailOpen(true);
  };

  const handleViewLogs = (record: ProjectData) => {
    setSelectedProject(record);
    setLogOpen(true);
  };

  // Create Project Flow with full validation & multi-service / DB / Cache / Routing support
  const handleCreateSubmit = () => {
    form.validateFields().then(async (values: any) => {
      const projName = String(values.name || '').trim();
      if (!projName || projName.length < 2 || projName.length > 64) {
        message.error('Tên dự án phải từ 2 đến 64 ký tự.');
        return;
      }
      if (!/^[a-zA-Z0-9][a-zA-Z0-9-_.]*$/.test(projName)) {
        message.error('Tên dự án chỉ được chứa chữ cái, số, dấu gạch ngang (-), gạch dưới (_) hoặc dấu chấm.');
        return;
      }
      if (projects.some(p => p.name.toLowerCase() === projName.toLowerCase())) {
        message.error(`Tên dự án "${projName}" đã tồn tại. Vui lòng chọn tên khác.`);
        return;
      }

      const defaultServer = safeServers.find(s => s.status !== 'offline')?.name || safeServers[0]?.name || 'VPS-SG-01';
      const targetServer = values.server || defaultServer;
      const srvObj = safeServers.find(s => s.name === targetServer);
      if (deployNowOnCreate && srvObj && srvObj.status === 'offline') {
        message.error(`Máy chủ ${targetServer} đang Offline. Vui lòng chọn máy chủ Online hoặc tắt "Triển khai ngay".`);
        return;
      }

      if (sourceType === 'git' && values.git) {
        if (!/^(https?:\/\/|git@)/i.test(String(values.git).trim())) {
          message.error('Git Repository URL phải bắt đầu bằng https:// hoặc git@');
          return;
        }
      }
      if (sourceType === 'local' && values.sourceDir) {
        if (String(values.sourceDir).includes('..')) {
          message.error('Đường dẫn thư mục không được phép chứa ".." (Path traversal protection).');
          return;
        }
      }

      try {
        setActionLoading('add');
        let techDisplay = values.techDisplay || '';

        if (createCategory === 'website') {
          techDisplay = websiteTech || values.websiteFramework || 'Website';
        } else if (createCategory === 'backend') {
          const fw = values.backendFramework || (backendLang === 'Rust' ? 'Axum 0.7' : backendLang === 'Go' ? 'Fiber v2' : backendLang === 'Python' ? 'FastAPI' : 'NestJS');
          techDisplay = `${fw} / ${backendLang}`;
        } else if (createCategory === 'worker') {
          techDisplay = `${values.workerRuntime || 'Python 3.12'} / ${workerSubType === 'cron' ? `Cron (${values.cronSchedule || cronPreset})` : 'Worker'}`;
        } else if (createCategory === 'container') {
          techDisplay = containerMethod === 'compose' ? 'Docker Compose Stack' : containerMethod === 'dockerfile' ? 'Custom Dockerfile' : `Docker (${values.image || 'nginx:alpine'})`;
        } else {
          techDisplay = otherSubType === 'proxy' ? `Reverse Proxy (${values.upstreamHost || '127.0.0.1'}:${values.upstreamPort || 8080})` : otherSubType === 'game' ? (values.gameEngine || 'Paper Minecraft 1.20.4') : otherSubType === 'data' ? (values.aiFramework || 'PyTorch / FastAPI Inference') : 'Custom Application';
        }

        const payload = {
          ...values,
          name: projName,
          notes: values.description ?? values.notes,
          category: createCategory,
          type: createCategory === 'website' ? (websiteTech.includes('Laravel') || websiteTech.includes('WordPress') ? 'web-php' : websiteMode === 'static' ? 'static' : 'web-nodejs') : createCategory === 'backend' ? (backendLang === 'Rust' ? 'rust' : backendLang === 'Go' ? 'web-go' : backendLang === 'Python' ? 'web-python' : backendLang === 'Java' ? 'java' : 'api') : createCategory === 'container' ? 'docker' : createCategory === 'other' ? (otherSubType === 'proxy' ? 'web-proxy' : otherSubType) : 'other',
          techDisplay,
          server: targetServer,
          sourceType,
          status: deployNowOnCreate ? 'running' : 'stopped',
        };

        await projectsApi.create(payload);
        message.success(
          deployNowOnCreate
            ? `Đã tạo và triển khai dự án "${projName}" thành công trên ${targetServer}!`
            : `Đã lưu cấu hình dự án "${projName}" thành công!`
        );
        form.resetFields();
        setOpen(false);
        setShowAdvancedCreate(false);
        loadData();
      } catch (err: any) {
        message.error(err.response?.data?.message || t('projects.msgErrorCreate') || 'Lỗi khi tạo dự án');
      } finally {
        setActionLoading(null);
      }
    });
  };

  // Batch actions with per-project status report
  const handleExecuteBatch = () => {
    if (!batchAction) {
      message.warning(t('projects.msgSelectAction') || 'Vui lòng chọn thao tác.');
      return;
    }
    if (selectedRowKeys.length === 0) {
      message.warning(t('projects.msgSelectAtLeast') || 'Vui lòng chọn ít nhất một dự án.');
      return;
    }
    if (batchAction === 'export') {
      handleExport('csv');
      return;
    }

    const actionLabels: Record<string, string> = {
      start: 'Khởi động (Start)',
      stop: 'Tạm dừng (Stop)',
      restart: 'Khởi động lại (Restart)',
      redeploy: 'Triển khai lại (Redeploy)',
      delete: 'Xóa vĩnh viễn (Delete)',
    };

    Modal.confirm({
      title: `Xác nhận thao tác hàng loạt: ${actionLabels[batchAction] || batchAction}`,
      content: `Bạn có chắc chắn muốn thực thi "${actionLabels[batchAction] || batchAction}" cho ${selectedRowKeys.length} dự án đã chọn?`,
      okText: 'Thực thi ngay',
      cancelText: 'Hủy',
      onOk: async () => {
        try {
          message.loading({ content: 'Đang thực thi thao tác hàng loạt...', key: 'batch_action' });
          const res = await projectsApi.bulkAction(selectedRowKeys as string[], batchAction as any);
          const results: Array<{ id: string; name: string; success: boolean; message: string }> = res.data?.results || [];
          const okCount = results.filter(r => r.success).length;
          const failCount = results.length - okCount;

          message.success({
            content: `Hoàn tất: ${okCount}/${results.length} dự án thành công${failCount > 0 ? `, ${failCount} dự án lỗi` : ''}.`,
            key: 'batch_action',
            duration: 3,
          });

          Modal.confirm({
            title: 'Báo cáo kết quả thao tác hàng loạt',
            okText: 'Đóng',
            cancelText: 'Hoàn tất',
            width: 500,
            content: (
              <div style={{ maxHeight: 260, overflowY: 'auto' }}>
                {results.map(r => (
                  <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f0f0f0' }}>
                    <Text strong>{r.name}</Text>
                    <Space size={6}>
                      <Tag color={r.success ? 'success' : 'error'}>{r.success ? 'Thành công' : 'Thất bại'}</Tag>
                      <Text type="secondary" style={{ fontSize: 12 }}>{r.message}</Text>
                    </Space>
                  </div>
                ))}
              </div>
            )
          });

          setSelectedRowKeys([]);
          loadData();
        } catch {
          message.error({ content: 'Lỗi khi thực thi thao tác hàng loạt', key: 'batch_action' });
        }
      }
    });
  };

  // Table Columns
  const columns = [
    {
      title: t('projects.colName') || 'Tên dự án',
      dataIndex: 'name',
      key: 'name',
      minWidth: 170,
      render: (v: string, r: ProjectData) => (
        <div>
          <div style={{ fontWeight: 600, color: '#1f2937' }}>{v}</div>
          {r.description && (
            <div style={{ fontSize: 12, color: '#6b7280', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 220 }}>
              {r.description}
            </div>
          )}
        </div>
      ),
      sorter: (a: ProjectData, b: ProjectData) => a.name.localeCompare(b.name),
    },
    {
      title: 'Phân loại',
      dataIndex: 'category',
      key: 'category',
      width: 140,
      render: (v: MainCategory) => {
        const cat = categoryMap[v] || categoryMap.website;
        return (
          <Tag color={cat.color} style={{ borderRadius: 4, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            {cat.icon} {cat.label}
          </Tag>
        );
      },
      filters: [
        { text: 'Website', value: 'website' },
        { text: 'Backend / API', value: 'backend' },
        { text: 'Worker / Function', value: 'worker' },
        { text: 'Container', value: 'container' },
        { text: 'Dịch vụ khác', value: 'other' },
      ],
      onFilter: (value: any, record: ProjectData) => (record.category || 'website') === value,
    },
    {
      title: 'Công nghệ',
      dataIndex: 'techDisplay',
      key: 'techDisplay',
      minWidth: 160,
      render: (v: string, r: ProjectData) => {
        const text = v || (r.type ? r.type.toUpperCase() : 'Custom Stack');
        const isMulti = text.includes('+');
        return (
          <Tag color={isMulti ? 'geekblue' : 'default'} style={{ borderRadius: 4, fontWeight: isMulti ? 500 : 400 }}>
            {text}
          </Tag>
        );
      },
    },
    {
      title: t('projects.colServer') || 'Máy chủ',
      dataIndex: 'server',
      key: 'server',
      width: 130,
      render: (v: string) => v || '—',
    },
    {
      title: 'Domain / Host',
      dataIndex: 'domain',
      key: 'domain',
      minWidth: 160,
      render: (v: string, r: ProjectData) => {
        if (v) {
          return (
            <a href={`https://${v}`} target="_blank" rel="noreferrer" style={{ color: '#009688', fontWeight: 500 }}>
              {v}
            </a>
          );
        }
        if (r.upstreamUrl) return <span style={{ color: '#666', fontSize: 13 }}>Upstream: {r.upstreamUrl}</span>;
        if (r.image) return <span style={{ color: '#666', fontSize: 13 }}>Img: {r.image}</span>;
        if (r.port) return <span style={{ color: '#666', fontSize: 13 }}>Port: {r.port}</span>;
        return <span style={{ color: '#999' }}>—</span>;
      },
    },
    {
      title: t('projects.colStatus') || 'Trạng thái',
      dataIndex: 'status',
      key: 'status',
      width: 120,
      align: 'center' as const,
      render: (v: string) => {
        if (v === 'running') {
          return <Tag color="success" style={{ borderRadius: 4, margin: 0 }}>Hoạt động</Tag>;
        }
        if (v === 'degraded') {
          return <Tag color="warning" style={{ borderRadius: 4, margin: 0 }}>Giảm hiệu năng</Tag>;
        }
        return <Tag color="default" style={{ borderRadius: 4, margin: 0 }}>Tạm dừng</Tag>;
      },
      filters: [
        { text: 'Hoạt động', value: 'running' },
        { text: 'Giảm hiệu năng', value: 'degraded' },
        { text: 'Tạm dừng', value: 'stopped' },
      ],
      onFilter: (value: any, record: ProjectData) => record.status === value,
    },
    {
      title: t('projects.colCreated') || 'Ngày tạo',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 120,
      render: (v: string) => (
        <span style={{ color: '#6b7280', fontSize: 13 }}>{formatDate(v)}</span>
      ),
      sorter: (a: ProjectData, b: ProjectData) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime(),
    },
    {
      title: t('projects.colActions') || 'Thao tác',
      key: 'actions',
      width: 320,
      align: 'right' as const,
      render: (_: any, r: ProjectData) => (
        <Space style={{ justifyContent: 'flex-end', width: '100%' }}>
          {/* Game Server Panel shortcut */}
          {r.type === 'game' && (
            <Tooltip title="Bảng điều khiển Minecraft">
              <Button
                size="small"
                type="primary"
                icon={<ControlOutlined />}
                onClick={() => navigate('/game/minecraft')}
                style={{ backgroundColor: '#009688', borderColor: '#009688' }}
              >
                Panel
              </Button>
            </Tooltip>
          )}

          <Tooltip title={t('projects.tooltipView') || 'Xem chi tiết'}>
            <Button size="small" icon={<EyeOutlined />} onClick={() => handleViewDetail(r)} />
          </Tooltip>

          <Tooltip title={t('projects.tooltipEdit') || 'Cài đặt & Quản lý'}>
            <Button size="small" icon={<EditOutlined />} onClick={() => handleEdit(r)} />
          </Tooltip>

          <Tooltip title={t('projects.tooltipLogs') || 'Nhật ký logs'}>
            <Button size="small" icon={<HistoryOutlined />} onClick={() => handleViewLogs(r)} />
          </Tooltip>

          <Tooltip title="Khởi động lại dịch vụ">
            <Popconfirm
              title="Khởi động lại dịch vụ?"
              description="Tiến trình sẽ reload ngay mà không gián đoạn kết nối."
              placement="left"
              onConfirm={() => handleAction(r.id, 'restart')}
              okText={t('common.yes') || 'Có'}
              cancelText={t('common.no') || 'Không'}
            >
              <Button
                size="small"
                icon={<ReloadOutlined />}
                loading={actionLoading === `restart-${r.id}`}
              />
            </Popconfirm>
          </Tooltip>

          {r.git && (
            <Tooltip title={t('projects.tooltipGit') || 'Git Repository'}>
              <Button size="small" icon={<GithubOutlined />} onClick={() => window.open(r.git, '_blank')} />
            </Tooltip>
          )}

          <Tooltip title={r.status === 'running' ? 'Dừng dịch vụ' : 'Chạy dịch vụ'}>
            <Popconfirm
              title={r.status === 'running' ? 'Dừng tiến trình dự án?' : 'Khởi động tiến trình dự án?'}
              placement="left"
              onConfirm={() => handleToggleStatus(r)}
              okText="Đồng ý"
              cancelText="Hủy"
            >
              <Button
                size="small"
                type={r.status === 'running' ? 'default' : 'primary'}
                icon={<RocketOutlined />}
              >
                {r.status === 'running' ? 'Dừng' : 'Chạy'}
              </Button>
            </Popconfirm>
          </Tooltip>

          <Tooltip title={t('projects.tooltipDelete') || 'Xóa'}>
            <Button
              size="small"
              danger
              icon={<DeleteOutlined />}
              onClick={() => {
                setDeleteTarget(r);
                setDelRemoveDeploy(false);
                setDelRemoveSource(false);
              }}
            />
          </Tooltip>
        </Space>
      ),
    },
  ];

  return (
    <div>
      {/* 1. Header Tabs: 7 Primary Categories */}
      <Tabs
        activeKey={activeCategory}
        onChange={handleCategoryChange}
        items={(Object.keys(categoryMap) as MainCategory[]).map(catKey => {
          const cat = categoryMap[catKey];
          return {
            key: catKey,
            label: (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                {cat.icon}
                {cat.label}
              </span>
            ),
          };
        })}
      />

      {/* 2. Sub-filters when "Dịch vụ khác" is active */}
      {activeCategory === 'other' && (
        <div style={{ marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 13, color: '#666', fontWeight: 500 }}>Bộ lọc loại dịch vụ:</span>
          {[
            { key: 'all', label: 'Tất cả dịch vụ khác' },
            { key: 'proxy', label: 'Reverse Proxy' },
            { key: 'game', label: 'Game Server' },
            { key: 'data', label: 'AI / Data' },
            { key: 'app', label: 'Application' },
          ].map(sub => (
            <Tag.CheckableTag
              key={sub.key}
              checked={otherSubFilter === sub.key}
              onChange={() => setOtherSubFilter(sub.key)}
              style={{
                borderRadius: 4,
                padding: '3px 10px',
                cursor: 'pointer',
                border: otherSubFilter === sub.key ? '1px solid #009688' : '1px solid #d9d9d9',
                background: otherSubFilter === sub.key ? '#e0f2f1' : '#fff',
                color: otherSubFilter === sub.key ? '#00796b' : '#333'
              }}
            >
              {sub.label}
            </Tag.CheckableTag>
          ))}
        </div>
      )}

      {/* 3. Toolbar: Search, Filters, Export, Create */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
        <Space wrap>
          <Input
            prefix={<SearchOutlined style={{ color: '#bbb' }} />}
            placeholder="Tìm kiếm theo tên, domain, công nghệ..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ width: 280, borderRadius: 6 }}
            allowClear
          />

          <Select
            value={serverFilter}
            onChange={setServerFilter}
            style={{ width: 150 }}
            options={serverOptions}
          />

          <Select
            value={statusFilter}
            onChange={setStatusFilter}
            style={{ width: 140 }}
            options={[
              { label: 'Tất cả trạng thái', value: 'all' },
              { label: 'Hoạt động', value: 'running' },
              { label: 'Giảm hiệu năng', value: 'degraded' },
              { label: 'Tạm dừng', value: 'stopped' },
            ]}
          />

          <Select
            value={techFilter}
            onChange={setTechFilter}
            style={{ width: 150 }}
            options={[
              { label: 'Tất cả công nghệ', value: 'all' },
              { label: 'Next.js', value: 'next' },
              { label: 'React', value: 'react' },
              { label: 'Rust', value: 'rust' },
              { label: 'PHP / Laravel', value: 'php' },
              { label: 'Python / FastAPI', value: 'python' },
              { label: 'Go / Fiber / Gin', value: 'go' },
              { label: 'Java / Spring', value: 'java' },
              { label: 'Docker', value: 'docker' },
            ]}
          />

          {(search || serverFilter !== 'all' || statusFilter !== 'all' || techFilter !== 'all') && (
            <Button
              icon={<ClearOutlined />}
              onClick={() => {
                setSearch('');
                setServerFilter('all');
                setStatusFilter('all');
                setTechFilter('all');
              }}
            >
              Đặt lại
            </Button>
          )}
        </Space>

        <Space>
          <Button icon={<DownloadOutlined />} onClick={() => handleExport('excel')}>
            Xuất Excel
          </Button>
          <Button icon={<DownloadOutlined />} onClick={() => handleExport('csv')}>
            Xuất CSV
          </Button>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => {
              form.resetFields();
              setShowAdvancedCreate(false);
              setCreateCategory(activeCategory === 'all' ? 'website' : activeCategory);
              setOpen(true);
            }}
          >
            {activeCategory === 'all'
              ? 'Tạo dự án'
              : activeCategory === 'website'
              ? 'Tạo dự án Website'
              : activeCategory === 'backend'
              ? 'Tạo Backend/API'
              : activeCategory === 'worker'
              ? 'Tạo Worker / Function'
              : activeCategory === 'container'
              ? 'Tạo Container'
              : 'Tạo Dịch vụ khác'}
          </Button>
        </Space>
      </div>

      {/* 4. Projects Table */}
      <KTable
        viewKeyPrefix={`proj-${activeCategory}-${otherSubFilter}-${serverFilter}-${statusFilter}-${search}`}
        rowKey="id"
        dataSource={filteredProjects}
        columns={columns}
        loading={loading}
        pagination={{
          pageSize: 10,
          showSizeChanger: true,
          showTotal: () => {
            const isAllSelected = filteredProjects.length > 0 && selectedRowKeys.length === filteredProjects.length;
            const isIndeterminate = selectedRowKeys.length > 0 && selectedRowKeys.length < filteredProjects.length;
            return (
              <Space>
                <Checkbox
                  style={{ marginLeft: 0, marginRight: 10 }}
                  indeterminate={isIndeterminate}
                  checked={isAllSelected}
                  onChange={(e) => setSelectedRowKeys(e.target.checked ? filteredProjects.map(d => d.id) : [])}
                />
                <Select
                  size="small"
                  value={batchAction || undefined}
                  onChange={(val) => setBatchAction(val || '')}
                  style={{ width: 170 }}
                  placeholder="Thao tác hàng loạt"
                  options={[
                    { value: 'start', label: <Space><PlayCircleOutlined /> Bắt đầu</Space> },
                    { value: 'stop', label: <Space><StopOutlined /> Dừng</Space> },
                    { value: 'restart', label: <Space><ReloadOutlined /> Khởi động lại</Space> },
                    { value: 'redeploy', label: <Space><RocketOutlined /> Triển khai lại</Space> },
                    { value: 'export', label: <Space><DownloadOutlined /> Xuất danh sách</Space> },
                    { value: 'delete', label: <Space><DeleteOutlined /> Xóa</Space> },
                  ]}
                />
                <Button size="small" type={batchAction && selectedRowKeys.length > 0 ? 'primary' : 'default'} onClick={handleExecuteBatch}>
                  Áp dụng
                </Button>
              </Space>
            );
          },
        }}
        size="middle"
        locale={{ emptyText: 'Không tìm thấy dự án phù hợp' }}
        rowSelection={{ selectedRowKeys, onChange: setSelectedRowKeys }}
      />

      {/* =========================================================================
          5. Modal Tạo Dự Án Mới (Đơn giản mặc định, Tích Nâng cao để mở rộng)
          ========================================================================= */}
      <Modal
        title={`Tạo dự án mới: ${categoryMap[createCategory]?.label}`}
        open={open}
        onOk={handleCreateSubmit}
        onCancel={() => setOpen(false)}
        confirmLoading={actionLoading === 'add'}
        okText="Tạo dự án ngay"
        cancelText="Hủy"
        width={680}
      >
        <Form form={form} layout="vertical">
          {/* 1. Chọn nhóm dự án */}
          <Form.Item label="Nhóm phân loại dự án">
            <Select
              value={createCategory}
              onChange={(val: MainCategory) => setCreateCategory(val)}
              options={(Object.keys(categoryMap) as MainCategory[]).filter(k => k !== 'all').map(k => ({
                value: k,
                label: (
                  <Space>
                    {categoryMap[k].icon}
                    <span>{categoryMap[k].label}</span>
                  </Space>
                )
              }))}
            />
          </Form.Item>

          {/* 2. Tên dự án */}
          <Form.Item
            name="name"
            label="Tên dự án"
            rules={[{ required: true, message: 'Vui lòng nhập tên dự án' }]}
          >
            <Input placeholder="ví dụ: my-awesome-project" />
          </Form.Item>

          {/* 3. Cấu hình đặc thù theo từng Nhóm Dự Án */}
          {createCategory === 'website' && (
            <Row gutter={16} style={{ marginBottom: 16 }}>
              <Col span={8}>
                <Form.Item label="Kiểu Website" style={{ marginBottom: 0 }}>
                  <Select
                    value={websiteMode}
                    onChange={(v: 'static' | 'runtime') => {
                      setWebsiteMode(v);
                      setWebsiteTech(v === 'static' ? 'React 18' : 'Next.js 14');
                    }}
                    options={[
                      { label: 'Có Runtime', value: 'runtime' },
                      { label: 'Tĩnh / SPA', value: 'static' },
                    ]}
                  />
                </Form.Item>
              </Col>
              <Col span={11}>
                <Form.Item label="Công nghệ" style={{ marginBottom: 0 }}>
                  <Select
                    value={websiteTech}
                    onChange={setWebsiteTech}
                    options={
                      websiteMode === 'static'
                        ? [
                            { label: 'React 18', value: 'React 18' },
                            { label: 'Vue 3', value: 'Vue 3' },
                            { label: 'Next.js Static', value: 'Next.js Static' },
                            { label: 'Astro', value: 'Astro' },
                            { label: 'HTML thuần', value: 'HTML thuần' },
                          ]
                        : [
                            { label: 'Next.js 14', value: 'Next.js 14' },
                            { label: 'Nuxt 3', value: 'Nuxt 3' },
                            { label: 'SvelteKit', value: 'SvelteKit' },
                            { label: 'Laravel 11', value: 'Laravel 11' },
                            { label: 'WordPress 6.5', value: 'WordPress 6.5' },
                            { label: 'Rust Web', value: 'Rust Web' },
                          ]
                    }
                  />
                </Form.Item>
              </Col>
              <Col span={5}>
                {websiteMode === 'static' ? (
                  <Form.Item name="outputDir" label="Thư mục Output" initialValue="dist" style={{ marginBottom: 0 }}>
                    <Input placeholder="dist / build" />
                  </Form.Item>
                ) : (
                  <Form.Item name="port" label="Cổng" initialValue={websiteTech.includes('PHP') ? 9000 : 3000} style={{ marginBottom: 0 }}>
                    <InputNumber min={1} max={65535} style={{ width: '100%' }} />
                  </Form.Item>
                )}
              </Col>
            </Row>
          )}

          {createCategory === 'backend' && (
            <Row gutter={16} style={{ marginBottom: 16 }}>
              <Col span={8}>
                <Form.Item label="Ngôn ngữ" style={{ marginBottom: 0 }}>
                  <Select
                    value={backendLang}
                    onChange={setBackendLang}
                    options={[
                      { label: 'Rust', value: 'Rust' },
                      { label: 'Go', value: 'Go' },
                      { label: 'Python', value: 'Python' },
                      { label: 'Node.js', value: 'Node.js' },
                      { label: 'Java', value: 'Java' },
                      { label: 'PHP', value: 'PHP' },
                      { label: '.NET', value: '.NET' },
                    ]}
                  />
                </Form.Item>
              </Col>
              <Col span={11}>
                <Form.Item name="backendFramework" label="Framework" initialValue="Axum 0.7" style={{ marginBottom: 0 }}>
                  <Select
                    options={
                      backendLang === 'Rust'
                        ? [
                            { label: 'Axum 0.7', value: 'Axum 0.7' },
                            { label: 'Actix Web 4', value: 'Actix Web 4' },
                            { label: 'Tonic gRPC', value: 'Tonic gRPC' },
                          ]
                        : backendLang === 'Go'
                        ? [
                            { label: 'Fiber v2', value: 'Fiber v2' },
                            { label: 'Gin Gonic', value: 'Gin Gonic' },
                            { label: 'Echo v4', value: 'Echo v4' },
                          ]
                        : backendLang === 'Python'
                        ? [
                            { label: 'FastAPI', value: 'FastAPI' },
                            { label: 'Django REST', value: 'Django REST' },
                            { label: 'Flask', value: 'Flask' },
                          ]
                        : backendLang === 'Java'
                        ? [
                            { label: 'Spring Boot 3.2', value: 'Spring Boot 3.2' },
                            { label: 'Quarkus', value: 'Quarkus' },
                          ]
                        : [
                            { label: 'NestJS 10', value: 'NestJS 10' },
                            { label: 'Fastify 4', value: 'Fastify 4' },
                          ]
                    }
                  />
                </Form.Item>
              </Col>
              <Col span={5}>
                <Form.Item name="port" label="Cổng" initialValue={8080} style={{ marginBottom: 0 }}>
                  <InputNumber min={1} max={65535} style={{ width: '100%' }} />
                </Form.Item>
              </Col>
            </Row>
          )}

          {createCategory === 'worker' && (
            <Row gutter={16} style={{ marginBottom: 16 }}>
              <Col span={8}>
                <Form.Item label="Loại tác vụ" style={{ marginBottom: 0 }}>
                  <Select
                    value={workerSubType}
                    onChange={setWorkerSubType}
                    options={[
                      { label: 'Background Worker', value: 'background' },
                      { label: 'Scheduled Job', value: 'cron' },
                      { label: 'Event-driven Consumer', value: 'event' },
                      { label: 'Serverless Function', value: 'function' },
                    ]}
                  />
                </Form.Item>
              </Col>
              <Col span={workerSubType === 'cron' ? 8 : 11}>
                <Form.Item name="workerRuntime" label="Runtime" initialValue="Python 3.12" style={{ marginBottom: 0 }}>
                  <Select
                    options={[
                      { label: 'Python 3.12', value: 'Python 3.12' },
                      { label: 'Rust 1.78', value: 'Rust 1.78' },
                      { label: 'Node.js 20', value: 'Node.js 20' },
                      { label: 'Go 1.22', value: 'Go 1.22' },
                      { label: 'PHP 8.3', value: 'PHP 8.3' },
                    ]}
                  />
                </Form.Item>
              </Col>
              {workerSubType === 'cron' ? (
                <Col span={8}>
                  <Form.Item label="Lịch chạy" style={{ marginBottom: 0 }}>
                    <Select
                      value={cronPreset}
                      onChange={setCronPreset}
                      options={[
                        { label: 'Mỗi 1 phút (* * * * *)', value: '* * * * *' },
                        { label: 'Mỗi 5 phút (*/5 * * * *)', value: '*/5 * * * *' },
                        { label: 'Mỗi giờ (0 * * * *)', value: '0 * * * *' },
                        { label: 'Mỗi ngày 00:00 (0 0 * * *)', value: '0 0 * * *' },
                        { label: 'Mỗi Chủ Nhật (0 0 * * 0)', value: '0 0 * * 0' },
                      ]}
                    />
                  </Form.Item>
                </Col>
              ) : (
                <Col span={5}>
                  <Form.Item name="concurrency" label="Số luồng" initialValue={4} style={{ marginBottom: 0 }}>
                    <InputNumber min={1} max={128} style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
              )}
            </Row>
          )}

          {createCategory === 'container' && (
            <Row gutter={16} style={{ marginBottom: 16 }}>
              <Col span={8}>
                <Form.Item label="Phương thức Container" style={{ marginBottom: 0 }}>
                  <Select
                    value={containerMethod}
                    onChange={setContainerMethod}
                    options={[
                      { label: 'Chạy từ Docker Image', value: 'image' },
                      { label: 'Build từ Dockerfile', value: 'dockerfile' },
                      { label: 'Triển khai Docker Compose', value: 'compose' },
                    ]}
                  />
                </Form.Item>
              </Col>
              {containerMethod === 'image' && (
                <>
                  <Col span={10}>
                    <Form.Item name="image" label="Image & Tag" initialValue="nginx:alpine" style={{ marginBottom: 0 }}>
                      <Input placeholder="nginx:alpine hoặc redis:7-alpine" />
                    </Form.Item>
                  </Col>
                  <Col span={6}>
                    <Form.Item name="port" label="Host:Container" initialValue="8080:80" style={{ marginBottom: 0 }}>
                      <Input placeholder="8080:80" />
                    </Form.Item>
                  </Col>
                </>
              )}
              {containerMethod === 'dockerfile' && (
                <>
                  <Col span={10}>
                    <Form.Item name="dockerfilePath" label="Đường dẫn Dockerfile" initialValue="./Dockerfile" style={{ marginBottom: 0 }}>
                      <Input placeholder="./Dockerfile" />
                    </Form.Item>
                  </Col>
                  <Col span={6}>
                    <Form.Item name="buildContext" label="Build Context" initialValue="." style={{ marginBottom: 0 }}>
                      <Input placeholder="." />
                    </Form.Item>
                  </Col>
                </>
              )}
              {containerMethod === 'compose' && (
                <>
                  <Col span={10}>
                    <Form.Item name="composePath" label="Tệp Docker Compose" initialValue="docker-compose.yml" style={{ marginBottom: 0 }}>
                      <Input placeholder="docker-compose.yml" />
                    </Form.Item>
                  </Col>
                  <Col span={6}>
                    <Form.Item name="composeProfile" label="Profile" initialValue="production" style={{ marginBottom: 0 }}>
                      <Input placeholder="production" />
                    </Form.Item>
                  </Col>
                </>
              )}
            </Row>
          )}

          {createCategory === 'other' && (
            <Row gutter={16} style={{ marginBottom: 16 }}>
              <Col span={8}>
                <Form.Item label="Loại dịch vụ" style={{ marginBottom: 0 }}>
                  <Select
                    value={otherSubType}
                    onChange={setOtherSubType}
                    options={[
                      { label: 'Reverse Proxy', value: 'proxy' },
                      { label: 'Game Server', value: 'game' },
                      { label: 'AI & Data Server', value: 'data' },
                      { label: 'Custom Daemon', value: 'app' },
                    ]}
                  />
                </Form.Item>
              </Col>
              {otherSubType === 'proxy' && (
                <>
                  <Col span={10}>
                    <Form.Item name="upstreamHost" label="Upstream Target Host" initialValue="http://127.0.0.1" style={{ marginBottom: 0 }}>
                      <Input placeholder="http://127.0.0.1 hoặc 10.0.0.5" />
                    </Form.Item>
                  </Col>
                  <Col span={6}>
                    <Form.Item name="upstreamPort" label="Upstream Port" initialValue={8080} style={{ marginBottom: 0 }}>
                      <InputNumber min={1} max={65535} style={{ width: '100%' }} />
                    </Form.Item>
                  </Col>
                </>
              )}
              {otherSubType === 'game' && (
                <>
                  <Col span={11}>
                    <Form.Item name="gameEngine" label="Engine Máy chủ Game" initialValue="Paper Minecraft 1.20.4" style={{ marginBottom: 0 }}>
                      <Select
                        options={[
                          { label: 'Minecraft (PaperMC / Purpur 1.20.4)', value: 'Paper Minecraft 1.20.4' },
                          { label: 'CS2 Dedicated Server (SteamCMD)', value: 'CS2 Dedicated Server' },
                          { label: 'Valheim / Palworld Server', value: 'Palworld Dedicated Server' },
                          { label: 'Rust Survival Dedicated', value: 'Rust Game Server' },
                        ]}
                      />
                    </Form.Item>
                  </Col>
                  <Col span={5}>
                    <Form.Item name="port" label="Cổng TCP/UDP" initialValue={25565} style={{ marginBottom: 0 }}>
                      <InputNumber min={1} max={65535} style={{ width: '100%' }} />
                    </Form.Item>
                  </Col>
                </>
              )}
              {otherSubType === 'data' && (
                <>
                  <Col span={11}>
                    <Form.Item name="aiFramework" label="AI / Inference Engine" initialValue="PyTorch / FastAPI Inference" style={{ marginBottom: 0 }}>
                      <Select
                        options={[
                          { label: 'PyTorch / FastAPI Inference', value: 'PyTorch / FastAPI Inference' },
                          { label: 'vLLM / Ollama LLM Server', value: 'vLLM / Ollama Server' },
                          { label: 'JupyterLab / Airflow Pipeline', value: 'JupyterLab Data Science' },
                        ]}
                      />
                    </Form.Item>
                  </Col>
                  <Col span={5}>
                    <Form.Item label="Tăng tốc GPU" style={{ marginBottom: 0 }}>
                      <div style={{ height: 32, display: 'flex', alignItems: 'center' }}>
                        <Switch
                          checked={enableGpuAi}
                          onChange={(checked) => {
                            const selectedSrvName = form.getFieldValue('server') || safeServers[0]?.name;
                            const srv = safeServers.find(s => s.name === selectedSrvName);
                            if (checked && srv && !srv.gpu) {
                              message.warning(`Máy chủ ${srv.name} không có GPU vật lý. Vui lòng chọn máy chủ AI-GPU-Node-01 để dùng CUDA.`);
                            }
                            setEnableGpuAi(checked);
                          }}
                        />
                      </div>
                    </Form.Item>
                  </Col>
                </>
              )}
              {otherSubType === 'app' && (
                <>
                  <Col span={11}>
                    <Form.Item name="startCommand" label="Lệnh khởi chạy Binary/Daemon" initialValue="/usr/local/bin/custom-daemon --config /etc/app.conf" style={{ marginBottom: 0 }}>
                      <Input />
                    </Form.Item>
                  </Col>
                  <Col span={5}>
                    <Form.Item name="port" label="Cổng dịch vụ" initialValue={9090} style={{ marginBottom: 0 }}>
                      <InputNumber min={1} max={65535} style={{ width: '100%' }} />
                    </Form.Item>
                  </Col>
                </>
              )}
            </Row>
          )}

          {/* 4. Tên miền kết nối & Máy chủ triển khai */}
          <Row gutter={16} style={{ marginBottom: 16 }}>
            <Col span={12}>
              <Form.Item name="domain" label="Tên miền kết nối" style={{ marginBottom: 0 }}>
                <Input placeholder="ví dụ: myproject.example.com" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="server" label="Máy chủ triển khai" style={{ marginBottom: 0 }}>
                <Select
                  options={deployServerOptions}
                  placeholder={safeServers.find(s => s.status !== 'offline')?.name ? `Mặc định: ${safeServers.find(s => s.status !== 'offline')?.name}` : 'Chọn máy chủ'}
                  allowClear
                />
              </Form.Item>
            </Col>
          </Row>

          {/* 5. Cấu hình nâng cao Switch (Không khung nền, không viền, không chữ trong ngoặc) */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 16,
              padding: '0 4px'
            }}
          >
            <span style={{ fontWeight: 500, fontSize: 14 }}>Cấu hình nâng cao</span>
            <Switch
              checked={showAdvancedCreate}
              onChange={setShowAdvancedCreate}
            />
          </div>

          {/* 6. Phần mở rộng khi bật Cài đặt nâng cao */}
          {showAdvancedCreate && (
            <>
              <Row gutter={16} style={{ marginBottom: 16 }}>
                <Col span={8}>
                  <Form.Item label="Nguồn mã" style={{ marginBottom: 0 }}>
                    <Select
                      value={sourceType}
                      onChange={setSourceType}
                      options={[
                        { label: 'Git Repository', value: 'git' },
                        { label: 'Thư mục trên máy chủ', value: 'local' },
                        { label: 'Tải mã nguồn lên (.zip/.tar.gz)', value: 'upload' },
                        { label: 'Tạo dự án trống', value: 'empty' },
                        { label: 'Docker Image / Compose', value: 'docker' },
                      ]}
                    />
                  </Form.Item>
                </Col>
                {sourceType === 'git' && (
                  <>
                    <Col span={11}>
                      <Form.Item name="git" label="Git Repository URL" style={{ marginBottom: 0 }}>
                        <Input placeholder="https://github.com/org/repo.git" />
                      </Form.Item>
                    </Col>
                    <Col span={5}>
                      <Form.Item name="branch" label="Nhánh" initialValue="main" style={{ marginBottom: 0 }}>
                        <Input placeholder="main" />
                      </Form.Item>
                    </Col>
                  </>
                )}
                {sourceType === 'local' && (
                  <Col span={16}>
                    <Form.Item name="sourceDir" label="Đường dẫn thư mục trên máy chủ" initialValue="/var/www/project" style={{ marginBottom: 0 }}>
                      <Input placeholder="/var/www/my-project" />
                    </Form.Item>
                  </Col>
                )}
                {sourceType === 'upload' && (
                  <Col span={16}>
                    <Form.Item name="archiveName" label="Tệp nén lưu trữ" initialValue="/var/www/uploads/release.zip" style={{ marginBottom: 0 }}>
                      <Input placeholder="/var/www/uploads/source.zip" />
                    </Form.Item>
                  </Col>
                )}
                {sourceType === 'empty' && (
                  <Col span={16}>
                    <Form.Item name="templateStarter" label="Khởi tạo khung dự án" initialValue="standard-scaffold" style={{ marginBottom: 0 }}>
                      <Select
                        options={[
                          { label: 'Tự động tạo cấu trúc thư mục & tệp khởi chạy mẫu', value: 'standard-scaffold' },
                          { label: 'Thư mục trống hoàn toàn', value: 'blank' },
                        ]}
                      />
                    </Form.Item>
                  </Col>
                )}
                {sourceType === 'docker' && (
                  <Col span={16}>
                    <Form.Item name="dockerSourceRef" label="Image hoặc đường dẫn Dockerfile" initialValue="nginx:alpine" style={{ marginBottom: 0 }}>
                      <Input placeholder="nginx:alpine hoặc ./Dockerfile" />
                    </Form.Item>
                  </Col>
                )}
              </Row>

              <Row gutter={16} style={{ marginBottom: 16 }}>
                <Col span={12}>
                  <Form.Item name="buildCommand" label="Lệnh Build" style={{ marginBottom: 0 }}>
                    <Input placeholder="npm run build hoặc cargo build --release" />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item name="startCommand" label="Lệnh Start" style={{ marginBottom: 0 }}>
                    <Input placeholder="npm run start hoặc ./target/release/app" />
                  </Form.Item>
                </Col>
              </Row>

              <Row gutter={16} style={{ marginBottom: 16 }}>
                <Col span={12}>
                  <Form.Item name="environment" label="Môi trường" initialValue="Production" style={{ marginBottom: 0 }}>
                    <Select
                      options={[
                        { label: 'Production', value: 'Production' },
                        { label: 'Staging', value: 'Staging' },
                        { label: 'Development', value: 'Development' },
                        { label: 'Testing', value: 'Testing' },
                      ]}
                    />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item name="processManager" label="Quản lý tiến trình" initialValue={createCategory === 'container' ? 'Docker Daemon' : 'Systemd Service'} style={{ marginBottom: 0 }}>
                    <Select
                      options={[
                        { label: 'Systemd Service', value: 'Systemd Service' },
                        { label: 'PM2 Cluster / Fork', value: 'PM2' },
                        { label: 'Supervisor Daemon', value: 'Supervisor' },
                        { label: 'Docker Restart Policy', value: 'Docker Daemon' },
                      ]}
                    />
                  </Form.Item>
                </Col>
              </Row>

              {/* Triển khai ngay sau khi tạo (Không khung nền, không viền, không chữ phụ) */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 16,
                  padding: '0 4px'
                }}
              >
                <span style={{ fontWeight: 500, fontSize: 14 }}>Triển khai ngay sau khi tạo</span>
                <Switch checked={deployNowOnCreate} onChange={setDeployNowOnCreate} />
              </div>

              <Row gutter={16} style={{ marginBottom: 16 }}>
                <Col span={8}>
                  <Form.Item name="cpuLimit" label="Giới hạn CPU" initialValue="2.0" style={{ marginBottom: 0 }}>
                    <Input placeholder="2.0" />
                  </Form.Item>
                </Col>
                <Col span={8}>
                  <Form.Item name="memoryLimit" label="Giới hạn RAM" initialValue="2048M" style={{ marginBottom: 0 }}>
                    <Input placeholder="2048M hoặc 4G" />
                  </Form.Item>
                </Col>
                <Col span={8}>
                  <Form.Item name="healthCheckUrl" label="Đường dẫn Health Check" initialValue="/healthz" style={{ marginBottom: 0 }}>
                    <Input placeholder="/healthz" />
                  </Form.Item>
                </Col>
              </Row>

              <Form.Item name="description" label="Ghi chú & Mô tả dự án" style={{ marginBottom: 0 }}>
                <Input.TextArea rows={2} placeholder="Mô tả tóm tắt mục đích và kiến trúc của dự án..." />
              </Form.Item>
            </>
          )}
        </Form>
      </Modal>

      {/* =========================================================================
          6. Modal Cài đặt & Quản lý Dự Án (Edit Modal)
          - Chiều cao cố định 560px
          - Menu trái 190px cố định, cuộn mượt mà không co giật
          ========================================================================= */}
      <Modal
        className="project-settings-modal"
        title={
          <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', marginRight: 28 }}>
            <Space>
              <Text style={{ fontSize: 13, color: '#666', fontWeight: 400 }}>Cấu hình nâng cao:</Text>
              <Switch
                checked={advancedEdit}
                onChange={(checked) => {
                  setAdvancedEdit(checked);
                  if (!checked && !['overview', 'domain', 'logs'].includes(editTab)) {
                    setEditTab('overview');
                  }
                }}
              />
            </Space>
          </div>
        }
        open={editOpen}
        onCancel={() => setEditOpen(false)}
        footer={null}
        width={900}
        bodyStyle={{
          height: 560,
          minHeight: 560,
          maxHeight: 560,
          overflow: 'hidden',
          padding: '16px',
          display: 'flex',
          flexDirection: 'column',
          boxSizing: 'border-box'
        }}
      >
        {selectedProject && (
          <Tabs
            activeKey={editTab}
            onChange={setEditTab}
            tabPosition="left"
            style={{ height: '100%', maxHeight: '100%', minHeight: 0, flex: 1 }}
            items={(() => {
              const projectTabs = advancedEdit
                ? (editTabsConfig[selectedProject.type] || ['overview', 'domain', 'logs'])
                : ['overview', 'domain', 'logs'];

              return projectTabs.map(tab => ({
                key: tab,
                label: tabLabelMap[tab] || tab,
                children: (
                  <div style={{ paddingLeft: 4, height: '100%', overflowY: 'auto' }}>
                    {tab === 'overview' && (
                      <Form form={editForm} layout="vertical">
                        <Row gutter={[16, 12]}>
                          <Col span={12}>
                            <Form.Item name="name" label="Tên dự án" rules={[{ required: true, message: 'Bắt buộc' }]}>
                              <Input />
                            </Form.Item>
                          </Col>
                          <Col span={12}>
                            <Form.Item name="domain" label="Tên miền">
                              <Input placeholder="example.com" />
                            </Form.Item>
                          </Col>
                          <Col span={8}>
                            <Form.Item name="server" label="Máy chủ quản lý">
                              <Select options={deployServerOptions} />
                            </Form.Item>
                          </Col>
                          <Col span={8}>
                            <Form.Item name="port" label="Cổng dịch vụ">
                              <InputNumber min={1} max={65535} style={{ width: '100%' }} />
                            </Form.Item>
                          </Col>
                          <Col span={8}>
                            <Form.Item name="status" label="Trạng thái dịch vụ">
                              <Select
                                options={[
                                  { label: 'Hoạt động (running)', value: 'running' },
                                  { label: 'Tạm dừng (stopped)', value: 'stopped' },
                                ]}
                              />
                            </Form.Item>
                          </Col>
                          <Col span={12}>
                            <Form.Item name="buildCommand" label="Lệnh Build">
                              <Input placeholder="npm run build / cargo build --release" />
                            </Form.Item>
                          </Col>
                          <Col span={12}>
                            <Form.Item name="startCommand" label="Lệnh Start">
                              <Input placeholder="npm run start / ./target/release/app" />
                            </Form.Item>
                          </Col>
                          <Col span={24}>
                            <Form.Item name="description" label="Mô tả & Ghi chú vận hành">
                              <Input.TextArea rows={2} />
                            </Form.Item>
                          </Col>
                          <Col span={24}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#f9fafb', padding: '10px 14px', borderRadius: 6, border: '1px solid #e5e7eb' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <DatabaseOutlined style={{ color: '#009688', fontSize: 16 }} />
                                <span>
                                  Cơ sở dữ liệu liên kết:{' '}
                                  <strong>
                                    {safeDatabases.find((d: any) => d.projectLink === selectedProject.name || d.name.includes(selectedProject.name))?.name || 'kpanel_prod (PostgreSQL)'}
                                  </strong>
                                </span>
                              </div>
                              <Button
                                size="small"
                                type="primary"
                                icon={<TableOutlined />}
                                onClick={() => {
                                  const matched = safeDatabases.find((d: any) => d.projectLink === selectedProject.name || d.name.includes(selectedProject.name)) || safeDatabases[0];
                                  if (matched) {
                                    navigate(`/database/${matched.id}/manager`);
                                  } else {
                                    navigate('/database');
                                  }
                                }}
                              >
                                Mở Database Manager
                              </Button>
                            </div>
                          </Col>
                        </Row>

                        <Divider style={{ margin: '12px 0' }} />

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <Space wrap>
                            <Button
                              icon={<SaveOutlined />}
                              onClick={() => handleSaveEditWithImpactCheck(false)}
                            >
                              Lưu cấu hình
                            </Button>
                            <Button
                              type="primary"
                              icon={<RocketOutlined />}
                              onClick={() => handleSaveEditWithImpactCheck(true)}
                            >
                              Lưu và triển khai
                            </Button>
                            <Button
                              icon={<ReloadOutlined />}
                              loading={actionLoading === `restart-${selectedProject.id}`}
                              onClick={() => handleAction(selectedProject.id, 'restart')}
                            >
                              Khởi động lại
                            </Button>
                            <Button
                              danger={selectedProject.status === 'running'}
                              onClick={() => handleToggleStatus(selectedProject)}
                            >
                              {selectedProject.status === 'running' ? 'Dừng dịch vụ' : 'Chạy dịch vụ'}
                            </Button>
                          </Space>
                          <Text type="secondary" style={{ fontSize: 12 }}>
                            ID: {selectedProject.id}
                          </Text>
                        </div>
                      </Form>
                    )}

                    {(tab === 'domain' || tab === 'ssl') && <DomainSslConfig projectId={selectedProject.id} />}
                    {tab === 'git' && <GitConfig projectId={selectedProject.id} />}
                    {tab === 'env' && <EnvConfig projectId={selectedProject.id} />}
                    {tab === 'logs' && <LogViewer projectId={selectedProject.id} />}
                    {tab === 'php' && <PhpConfig projectId={selectedProject.id} />}
                    {tab === 'composer' && <ComposerManager projectId={selectedProject.id} />}
                    {tab === 'pm2' && <NodePm2Config projectId={selectedProject.id} />}
                    {(tab === 'gunicorn' || tab === 'uvicorn') && <PythonWsgiConfig projectId={selectedProject.id} />}
                    {tab === 'cron' && <CronManager projectId={selectedProject.id} />}
                    {tab === 'backup' && <BackupRestore projectId={selectedProject.id} />}
                    {tab === 'monitor' && <Monitoring projectId={selectedProject.id} />}
                    {tab === 'files' && <FilesManager projectId={selectedProject.id} />}
                    {tab === 'deploy' && <DeployManager projectId={selectedProject.id} />}
                    {tab === 'redis' && <RedisCacheConfig projectId={selectedProject.id} type="redis" />}
                    {tab === 'cache' && <RedisCacheConfig projectId={selectedProject.id} type="cache" />}
                    {tab === 'security' && <SecurityConfig projectId={selectedProject.id} type="security" />}
                    {tab === 'access' && <SecurityConfig projectId={selectedProject.id} type="access" />}
                    {['serverConfig', 'plugins', 'mods', 'players'].includes(tab) && <GameServerConfig projectId={selectedProject.id} type={tab} />}
                    {['model', 'gpu', 'inference', 'vectorDb', 'embedding'].includes(tab) && <AiDataConfig projectId={selectedProject.id} type={tab} />}
                    {['containers', 'images', 'volumes', 'networks'].includes(tab) && <DockerManager projectId={selectedProject.id} type={tab} />}
                    {['goVersion', 'javaVersion', 'rateLimit', 'settings', 'version', 'build'].includes(tab) && <MiscSettings projectId={selectedProject.id} type={tab} />}
                  </div>
                ),
              }));
            })()}
          />
        )}
      </Modal>

      {/* 7. Modal Chi tiết Dự án (Đầy đủ các Tab: Tổng quan, Dịch vụ, Domain & SSL, Biến môi trường, Triển khai, Nhật ký, Giám sát) */}
      <Modal
        className="project-settings-modal"
        title={null}
        open={detailOpen}
        onCancel={() => setDetailOpen(false)}
        footer={null}
        width={860}
      >
        {selectedProject && (
          <div>
            <Tabs
              activeKey={detailTab}
              onChange={setDetailTab}
              items={[
                {
                  key: 'overview',
                  label: 'Tổng quan',
                  children: (
                    <div>
                      <Row gutter={[16, 14]} style={{ background: '#f8fafc', padding: 14, borderRadius: 8, border: '1px solid #e2e8f0' }}>
                        <Col span={8}>
                          <Text type="secondary">Phân loại dự án: </Text>
                          <Tag color={categoryMap[selectedProject.category || 'website']?.color}>
                            {categoryMap[selectedProject.category || 'website']?.label}
                          </Tag>
                        </Col>
                        <Col span={8}>
                          <Text type="secondary">Công nghệ: </Text>
                          <Tag color="geekblue">{selectedProject.techDisplay || selectedProject.type}</Tag>
                        </Col>
                        <Col span={8}>
                          <Text type="secondary">Trạng thái: </Text>
                          <Badge
                            status={selectedProject.status === 'running' ? 'success' : (selectedProject.status === 'degraded' ? 'warning' : 'default')}
                            text={selectedProject.status === 'running' ? 'Hoạt động' : (selectedProject.status === 'degraded' ? 'Giảm hiệu năng' : 'Tạm dừng')}
                          />
                        </Col>
                        <Col span={8}><Text type="secondary">Máy chủ: </Text><Text strong>{selectedProject.server || '—'}</Text></Col>
                        <Col span={8}><Text type="secondary">Tên miền: </Text><Text strong>{selectedProject.domain || '—'}</Text></Col>
                        <Col span={8}><Text type="secondary">Ngày tạo: </Text><Text>{formatDate(selectedProject.createdAt)}</Text></Col>
                        {selectedProject.git && (
                          <Col span={16}><Text type="secondary">Git Repo: </Text><a href={selectedProject.git} target="_blank" rel="noreferrer">{selectedProject.git}</a></Col>
                        )}
                        <Col span={8}><Text type="secondary">Cổng chính: </Text><Tag color="cyan">{selectedProject.port || 80}</Tag></Col>
                        {selectedProject.description && (
                          <Col span={24}><Text type="secondary">Mô tả: </Text><Text>{selectedProject.description}</Text></Col>
                        )}
                      </Row>

                      <Divider style={{ margin: '16px 0' }} />

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Space>
                          <Button
                            type={selectedProject.status === 'running' ? 'default' : 'primary'}
                            danger={selectedProject.status === 'running'}
                            icon={<RocketOutlined />}
                            onClick={() => handleToggleStatus(selectedProject)}
                          >
                            {selectedProject.status === 'running' ? 'Dừng dự án' : 'Khởi động dự án'}
                          </Button>
                          <Button icon={<ReloadOutlined />} onClick={() => handleAction(selectedProject.id, 'restart')}>
                            Khởi động lại
                          </Button>
                        </Space>
                        <Button
                          type="primary"
                          icon={<EditOutlined />}
                          onClick={() => {
                            setDetailOpen(false);
                            handleEdit(selectedProject);
                          }}
                        >
                          Mở Cài đặt & Cấu hình chuyên sâu
                        </Button>
                      </div>
                    </div>
                  ),
                },
                {
                  key: 'domain',
                  label: 'Domain & SSL',
                  children: <DomainSslConfig projectId={selectedProject.id} />,
                },
                {
                  key: 'env',
                  label: 'Biến môi trường',
                  children: <EnvConfig projectId={selectedProject.id} />,
                },
                {
                  key: 'deploy',
                  label: 'Triển khai',
                  children: <DeployManager projectId={selectedProject.id} />,
                },
                {
                  key: 'logs',
                  label: 'Nhật ký',
                  children: <LogViewer projectId={selectedProject.id} />,
                },
                {
                  key: 'monitor',
                  label: 'Giám sát',
                  children: <Monitoring projectId={selectedProject.id} />,
                },
              ]}
            />
          </div>
        )}
      </Modal>

      {/* 8. Modal Logs Trực Tiếp */}
      <Modal
        title={`Nhật ký hoạt động: ${selectedProject?.name || ''}`}
        open={logOpen}
        onCancel={() => setLogOpen(false)}
        footer={null}
        width={800}
      >
        {selectedProject && <LogViewer projectId={selectedProject.id} />}
      </Modal>

      {/* 9. Modal Xác Nhận Xóa Dự Án (Tùy chọn xóa tệp triển khai & mã nguồn trên máy chủ) */}
      <Modal
        title={`Xác nhận xóa dự án: ${deleteTarget?.name || ''}`}
        open={!!deleteTarget}
        onCancel={() => setDeleteTarget(null)}
        onOk={() => deleteTarget && handleDelete(deleteTarget.id, { removeDeployFiles: delRemoveDeploy, removeSourceCode: delRemoveSource })}
        okText="Xác nhận xóa"
        cancelText="Hủy"
        okButtonProps={{ danger: true }}
        width={520}
      >
        {deleteTarget && (
          <div>
            <Alert
              type="warning"
              showIcon
              message={`Bạn đang chuẩn bị xóa dự án "${deleteTarget.name}" trên máy chủ ${deleteTarget.server}.`}
              style={{ marginBottom: 14 }}
            />
            <div style={{ marginBottom: 10, fontWeight: 500 }}>Tùy chọn dọn dẹp tài nguyên trên máy chủ:</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, background: '#f8fafc', padding: 12, borderRadius: 6, border: '1px solid #e2e8f0' }}>
              <Checkbox checked disabled>
                Xóa dự án khỏi danh sách quản lý Kpanel & Gỡ cấu hình Reverse Proxy
              </Checkbox>
              <Checkbox checked={delRemoveDeploy} onChange={e => setDelRemoveDeploy(e.target.checked)}>
                Xóa tệp triển khai, tiến trình Systemd/PM2 và Container trên máy chủ ({deleteTarget.server})
              </Checkbox>
              <Checkbox checked={delRemoveSource} onChange={e => setDelRemoveSource(e.target.checked)}>
                <span style={{ color: '#cf1322', fontWeight: 500 }}>Xóa vĩnh viễn toàn bộ thư mục mã nguồn gốc trên máy chủ (Không thể hoàn tác)</span>
              </Checkbox>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default Projects;
