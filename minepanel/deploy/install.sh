#!/usr/bin/env bash
# ==============================================================================
# MinePanel Linux Installer & Lifecycle Manager
# Supports: Ubuntu 20.04/22.04/24.04, Debian 11/12, RHEL/Rocky/AlmaLinux 8/9
# Usage: sudo bash deploy/install.sh [install|update|uninstall|status]
# ==============================================================================

set -euo pipefail

ACTION="${1:-install}"
INSTALL_DIR="/opt/minepanel"
DATA_DIR="/var/lib/minepanel/minecraft-server"
LOG_DIR="/var/log/minepanel"
SERVICE_USER="minepanel"
SERVICE_NAME="minepanel-api"
API_PORT="${PORT:-3001}"
HTTP_PORT="${HTTP_PORT:-80}"
MC_PORT="${MC_PORT:-25565}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

log_info()  { echo -e "\033[1;32m[INFO]\033[0m  $*"; }
log_warn()  { echo -e "\033[1;33m[WARN]\033[0m  $*"; }
log_error() { echo -e "\033[1;31m[ERROR]\033[0m $*" >&2; }

check_root() {
  if [[ "${EUID}" -ne 0 ]]; then
    log_error "Script này cần quyền root. Vui lòng chạy với sudo."
    exit 1
  fi
}

check_system() {
  local arch
  arch="$(uname -m)"
  log_info "Kiểm tra hệ thống: OS=$(uname -s), Arch=${arch}"
  if [[ ! -f /etc/os-release ]]; then
    log_error "Không tìm thấy /etc/os-release. Hệ điều hành không được hỗ trợ."
    exit 1
  fi
  # shellcheck disable=SC1091
  source /etc/os-release
  log_info "Phát hiện bản phân phối: ${PRETTY_NAME:-$ID}"

  local avail_kb
  avail_kb="$(df -Pk / | awk 'NR==2 {print $4}')"
  if [[ "${avail_kb}" -lt 1048576 ]]; then
    log_warn "Dung lượng trống trên phân vùng gốc dưới 1GB (${avail_kb} KB). Khuyến nghị tối thiểu 2GB."
  fi
}

install_dependencies() {
  # shellcheck disable=SC1091
  source /etc/os-release
  if [[ "${ID}" =~ ^(ubuntu|debian)$ ]] || [[ "${ID_LIKE:-}" =~ (ubuntu|debian) ]]; then
    log_info "Cài đặt gói phụ thuộc qua apt-get..."
    apt-get update -y
    apt-get install -y curl gnupg ca-certificates lsb-release postgresql postgresql-contrib nginx openjdk-21-jdk procps
    if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | cut -d. -f1 | tr -d 'v')" -lt 20 ]]; then
      curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
      apt-get install -y nodejs
    fi
  elif [[ "${ID}" =~ ^(rhel|centos|rocky|almalinux|fedora)$ ]] || [[ "${ID_LIKE:-}" =~ (rhel|fedora) ]]; then
    log_info "Cài đặt gói phụ thuộc qua dnf..."
    dnf install -y curl ca-certificates postgresql-server postgresql-contrib nginx java-21-openjdk-devel procps-ng
    if ! command -v node >/dev/null 2>&1; then
      curl -fsSL https://rpm.nodesource.com/setup_22.x | bash -
      dnf install -y nodejs
    fi
    postgresql-setup --initdb || true
  else
    log_warn "Không nhận diện được trình quản lý gói tự động cho ${ID}. Giả định Node.js, PostgreSQL, OpenJDK 21 và Nginx đã được cài đặt."
  fi
}

setup_user_and_dirs() {
  if ! id -u "${SERVICE_USER}" >/dev/null 2>&1; then
    log_info "Tạo tài khoản hệ thống ${SERVICE_USER}..."
    useradd --system --home-dir "${INSTALL_DIR}" --shell /usr/sbin/nologin "${SERVICE_USER}"
  fi

  mkdir -p "${INSTALL_DIR}" "${DATA_DIR}" "${LOG_DIR}"
  chown -R "${SERVICE_USER}:${SERVICE_USER}" "${DATA_DIR}" "${LOG_DIR}"
}

setup_database() {
  systemctl enable --now postgresql || true
  log_info "Đảm bảo cơ sở dữ liệu PostgreSQL 'minepanel' tồn tại..."
  su - postgres -c "psql -tc \"SELECT 1 FROM pg_roles WHERE rolname='minepanel'\" | grep -q 1 || psql -c \"CREATE USER minepanel WITH PASSWORD 'minepanel123';\""
  su - postgres -c "psql -tc \"SELECT 1 FROM pg_database WHERE datname='minepanel'\" | grep -q 1 || psql -c \"CREATE DATABASE minepanel OWNER minepanel;\""
}

deploy_code() {
  log_info "Sao chép mã nguồn vào ${INSTALL_DIR}..."
  mkdir -p "${INSTALL_DIR}/api" "${INSTALL_DIR}/app" "${INSTALL_DIR}/deploy"
  cp -r "${REPO_ROOT}/api/"* "${INSTALL_DIR}/api/"
  cp -r "${REPO_ROOT}/app/"* "${INSTALL_DIR}/app/"
  cp -r "${REPO_ROOT}/deploy/"* "${INSTALL_DIR}/deploy/"

  if [[ ! -f "${INSTALL_DIR}/api/.env" ]]; then
    log_info "Tạo file cấu hình ${INSTALL_DIR}/api/.env mới..."
    local jwt_secret
    jwt_secret="$(head -c 32 /dev/urandom | base64 | tr -dc 'a-zA-Z0-9' | head -c 32)"
    cat > "${INSTALL_DIR}/api/.env" <<EOF
PORT=${API_PORT}
DB_HOST=127.0.0.1
DB_PORT=5432
DB_USERNAME=minepanel
DB_PASSWORD=minepanel123
DB_NAME=minepanel
JWT_SECRET=${jwt_secret}
JWT_EXPIRES_IN=7d
MINECRAFT_SERVER_DIR=${DATA_DIR}
EOF
  else
    log_info "Giữ nguyên file cấu hình ${INSTALL_DIR}/api/.env hiện có."
  fi

  log_info "Build Backend (NestJS)..."
  cd "${INSTALL_DIR}/api"
  npm install
  npm run build

  log_info "Build Frontend (React + Vite)..."
  cd "${INSTALL_DIR}/app"
  npm install
  npm run build

  chown -R "${SERVICE_USER}:${SERVICE_USER}" "${INSTALL_DIR}"
}

setup_services() {
  log_info "Cấu hình systemd service (${SERVICE_NAME})..."
  cp "${INSTALL_DIR}/deploy/minepanel-api.service" "/etc/systemd/system/${SERVICE_NAME}.service"
  systemctl daemon-reload
  systemctl enable "${SERVICE_NAME}"
  systemctl restart "${SERVICE_NAME}"

  if [[ -d /etc/nginx ]]; then
    log_info "Cấu hình Nginx reverse proxy..."
    cp "${INSTALL_DIR}/deploy/nginx-minepanel.conf" /etc/nginx/conf.d/minepanel.conf
    rm -f /etc/nginx/sites-enabled/default || true
    nginx -t
    systemctl enable --now nginx
    systemctl reload nginx
  fi
}

verify_health() {
  log_info "Kiểm tra trạng thái hoạt động của MinePanel Backend..."
  for i in {1..15}; do
    if curl -fsS "http://127.0.0.1:${API_PORT}/api/v1/health" >/dev/null 2>&1; then
      log_info "MinePanel API đã sẵn sàng tại http://127.0.0.1:${API_PORT}/api/v1/health"
      return 0
    fi
    sleep 1
  done
  log_error "MinePanel API không phản hồi sau 15 giây. Kiểm tra: journalctl -u ${SERVICE_NAME} -n 50"
  exit 1
}

case "${ACTION}" in
  install)
    check_root
    check_system
    install_dependencies
    setup_user_and_dirs
    setup_database
    deploy_code
    setup_services
    verify_health
    log_info "Cài đặt hoàn tất! Truy cập MinePanel qua cổng ${HTTP_PORT}."
    ;;
  update)
    check_root
    deploy_code
    systemctl restart "${SERVICE_NAME}"
    systemctl reload nginx || true
    verify_health
    log_info "Cập nhật MinePanel hoàn tất (đã bảo toàn dữ liệu và file .env)."
    ;;
  uninstall)
    check_root
    systemctl stop "${SERVICE_NAME}" || true
    systemctl disable "${SERVICE_NAME}" || true
    rm -f "/etc/systemd/system/${SERVICE_NAME}.service"
    rm -f /etc/nginx/conf.d/minepanel.conf
    systemctl daemon-reload
    systemctl reload nginx || true
    log_info "Đã gỡ bỏ service MinePanel. Dữ liệu máy chủ tại ${DATA_DIR} được giữ lại an toàn."
    ;;
  status)
    systemctl status "${SERVICE_NAME}" --no-pager
    curl -fsS "http://127.0.0.1:${API_PORT}/api/v1/health" && echo ""
    ;;
  *)
    echo "Cách dùng: $0 {install|update|uninstall|status}"
    exit 1
    ;;
esac
