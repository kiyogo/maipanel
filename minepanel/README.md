# MinePanel — Hệ thống Quản trị Máy chủ Minecraft

MinePanel là phần mềm quản trị máy chủ Minecraft toàn diện với kiến trúc Frontend (React 18 + TypeScript + Vite) và Backend (NestJS 11 + TypeORM + PostgreSQL 16 + OpenJDK 21 Runtime). Toàn bộ 34 tính năng trên giao diện được kết nối trực tiếp tới hệ thống tệp Linux, tiến trình máy chủ Java Minecraft thực tế và cơ sở dữ liệu PostgreSQL.

## 1. Cấu trúc thư mục

```text
minepanel/
├── api/                 # Backend NestJS 11, TypeORM, PostgreSQL, OpenJDK 21 supervisor
├── app/                 # Frontend React 18, TypeScript, Vite 5
├── deploy/              # Script cài đặt Linux (install.sh), systemd service, Nginx config
├── docs/                # Tài liệu kiểm kê và nghiệm thu tính năng (MINEPANEL_FEATURE_AUDIT.md)
└── docker-compose.yml   # Đóng gói PostgreSQL 16, Redis 7, Backend (OpenJDK 21), Frontend (Nginx)
```

## 2. Danh mục tính năng đã hoạt động thực tế (100%)

| Nhóm tính năng | Chi tiết hoạt động thực tế |
| --- | --- |
| **Xác thực & Hồ sơ** | Đăng nhập JWT (`localStorage`/`sessionStorage`), bảo vệ route, cập nhật hồ sơ/mật khẩu thật (`PATCH /api/v1/auth/profile`), hướng dẫn khôi phục mật khẩu |
| **Điều khiển Máy chủ & Tài nguyên** | Khởi động (`start`), Dừng an toàn (`stop` qua stdin + SIGTERM), Khởi động lại (`restart`), Buộc dừng (`kill` SIGKILL) tiến trình Java `server.jar` thật; đọc CPU/RAM từ `/proc/<pid>` trên Linux |
| **Phần mềm (Core Installer)** | Chuyển đổi nhân máy chủ (PaperMC, Purpur, Spigot, Vanilla, Fabric, Forge, Bedrock, PocketMine), tự động sao lưu `.zip` trước khi đổi nhân, biên dịch/cài đặt `.jar` thực thi |
| **Dòng lệnh (Console)** | Đọc luồng nhật ký thời gian thực từ `logs/latest.log` + stdout tiến trình Java; gửi lệnh trực tiếp vào `stdin` tiến trình máy chủ (`help`, `list`, `say`, `tps`, `whitelist`, `op`, `gamemode`, `stop`...) |
| **Cấu hình (`server.properties`)** | Đọc, tìm kiếm, chỉnh sửa trực tiếp toàn bộ khóa cấu hình trong tệp `server.properties` trên đĩa và khôi phục mặc định |
| **Quản lý Người chơi** | Đồng bộ PostgreSQL + `ops.json`, `whitelist.json`, `banned-players.json`; thao tác Kick, Ban/Pardon, OP/De-OP, Whitelist, Gamemode, dịch chuyển tọa độ, chỉnh sửa máu/thức ăn/XP/túi đồ 41 ô/Ender Chest 27 ô/Metadata |
| **Cửa hàng & Quản lý Plugin** | Cài đặt plugin `.jar` từ danh mục hoặc tải lên tệp `.jar` từ máy tính, đọc `plugin.yml`, bật/tắt (`.jar` ↔ `.jar.disabled`), chỉnh sửa `plugins/<Plugin>/config.yml`, gỡ cài đặt đơn lẻ hoặc hàng loạt |
| **Sao lưu (Backups)** | Nén toàn bộ dữ liệu máy chủ thành tệp `.zip` thật trong `backups/`, tải xuống `.zip`, khôi phục (Restore) giải nén trực tiếp, xóa đơn lẻ/hàng loạt, dọn dẹp bản sao lưu cũ |
| **Quản lý Tệp (File Manager)** | Duyệt thư mục thật, tạo tệp/thư mục, tải lên, xem/sửa nội dung tệp văn bản, đổi tên, sao chép/di chuyển, nén `.zip`, giải nén `.zip`, phân quyền `chmod`, tải xuống và chặn Path Traversal |

---

## 3. Triển khai nhanh bằng Docker Compose (Linux / Windows / macOS)

```bash
cd minepanel
docker compose up -d --build
docker compose ps
```

| Dịch vụ | Cổng truy cập | Mô tả |
| --- | --- | --- |
| **Giao diện Web (Nginx)** | `http://localhost:3008` | Giao diện người dùng + Reverse Proxy `/api/v1` |
| **Backend API (NestJS)** | `http://localhost:3002/api/v1` | REST API + Giám sát tiến trình Java Minecraft |
| **Minecraft Server** | `localhost:25565` | Cổng kết nối máy chủ Minecraft thực tế |
| **PostgreSQL 16** | `localhost:5433` | Cơ sở dữ liệu hệ thống |

**Tài khoản quản trị khởi tạo mặc định**:
- Email: `admin@minepanel.com`
- Mật khẩu: `admin123`

---

## 4. Cài đặt và Vận hành Trực tiếp trên Máy chủ Linux (systemd + Nginx)

MinePanel cung cấp bộ cài đặt tự động tại `deploy/install.sh` hỗ trợ **Ubuntu 20.04/22.04/24.04**, **Debian 11/12**, và **RHEL/Rocky/AlmaLinux 8/9**.

### 4.1. Cài đặt mới trên Linux
```bash
cd minepanel
sudo bash deploy/install.sh install
```
Script sẽ tự động:
1. Kiểm tra hệ điều hành, kiến trúc CPU, quyền `root` và dung lượng đĩa.
2. Cài đặt `Node.js 22.x`, `PostgreSQL`, `OpenJDK 21` (`java` + `javac`), và `Nginx`.
3. Tạo user hệ thống `minepanel`, thư mục mã nguồn `/opt/minepanel`, thư mục dữ liệu `/var/lib/minepanel/minecraft-server`, và thư mục nhật ký `/var/log/minepanel`.
4. Khởi tạo database PostgreSQL `minepanel` và sinh tệp `/opt/minepanel/api/.env` với khóa `JWT_SECRET` ngẫu nhiên.
5. Build Backend (`npm run build`) và Frontend (`npm run build`).
6. Đăng ký và khởi chạy `minepanel-api.service` trên `systemd`, cấu hình Nginx reverse proxy và kiểm tra `GET /api/v1/health`.

### 4.2. Quản lý Dịch vụ trên Linux
- **Kiểm tra trạng thái**:
  ```bash
  sudo systemctl status minepanel-api
  sudo bash deploy/install.sh status
  ```
- **Khởi động / Dừng / Khởi động lại**:
  ```bash
  sudo systemctl start minepanel-api
  sudo systemctl stop minepanel-api
  sudo systemctl restart minepanel-api
  ```
- **Xem nhật ký vận hành (Logs)**:
  ```bash
  sudo journalctl -u minepanel-api -f
  tail -f /var/log/minepanel/api.log /var/log/minepanel/api-error.log
  ```
- **Cập nhật phiên bản mới (Bảo toàn dữ liệu & `.env`)**:
  ```bash
  sudo bash deploy/install.sh update
  ```
- **Sao lưu & Khôi phục dữ liệu**:
  - Sao lưu toàn bộ thư mục máy chủ Minecraft tại `/var/lib/minepanel/minecraft-server` (hoặc tạo bản sao lưu trực tiếp trên giao diện mục **Sao lưu**).
  - Sao lưu cơ sở dữ liệu PostgreSQL: `pg_dump -U minepanel -h 127.0.0.1 minepanel > minepanel_db.sql`.

---

## 5. Kiểm tra & Kiểm thử Mã nguồn

```bash
# Kiểm tra Backend
cd minepanel/api
npx tsc --noEmit
npm run build
npm test

# Kiểm tra Frontend
cd ../app
npx tsc --noEmit
npm run build
```
