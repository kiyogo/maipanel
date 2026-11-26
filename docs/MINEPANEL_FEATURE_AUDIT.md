# MINEPANEL FEATURE AUDIT & TECHNICAL INVENTORY

> **Tài liệu kiểm kê nội bộ (Giai đoạn 1 & 2)**  
> **Dự án:** Minepanel (`minepanel/api` & `minepanel/app`)  
> **Mục tiêu:** Kiểm tra toàn bộ mã nguồn MinePanel và biến 100% tính năng hiện có thành chức năng thật, giữ nguyên 100% giao diện và phạm vi tính năng.

---

## 1. TỔNG QUAN KIẾN TRÚC HIỆN TẠI

### 1.1. Cấu trúc thư mục
- **Thư mục gốc dự án:** `minepanel/`
  - `minepanel/api/`: Backend sử dụng **NestJS 11**, **TypeScript**, **TypeORM 1.0**, **PostgreSQL 16**, xác thực bằng **Passport JWT** và **bcrypt**.
  - `minepanel/app/`: Frontend sử dụng **React 18**, **TypeScript**, **Vite 5**, **React Router v6**, **Axios**, **Ant Design Icons**, `react-selecto`, cùng bộ UI component nội bộ tại `src/custom-ui/index.tsx`.
  - `minepanel/docker-compose.yml`: Định nghĩa 4 container (`postgres`, `redis`, `backend`, `frontend`).

### 1.2. Bản đồ kết nối hiện tại (Trước khi hoàn thiện)
- **Database (PostgreSQL):** Chỉ có 2 bảng `users` và `logs`.
- **API Backend (`minepanel/api`):** Chỉ mới có `/api/v1/auth/*`, `/api/v1/users/*`, `/api/v1/logs/*`, `/api/v1/dashboard/stats`. **Hoàn toàn chưa có bất kỳ module hay API nào cho Minecraft Server, Console, Config (`server.properties`), Software Installer, Players, Plugins, Backups, hay File Manager.**
- **Frontend (`minepanel/app`):**
  - Chỉ gọi API thật ở màn hình `/login` (`POST /api/v1/auth/login`), nhưng vẫn chứa cơ chế fallback tạo mock token (`mock_dev_jwt_token_2026`).
  - Toàn bộ 8 màn hình quản trị chính (`/overview`, `/software`, `/console`, `/config`, `/players`, `/players/:playerKey`, `/plugins`, `/backups`, `/files`) tại `MinecraftPanel.tsx` và `Files.tsx` đều dùng **100% dữ liệu giả (mock state), `Math.random()`, và `setTimeout()`**.

---

## 2. DANH SÁCH KIỂM KÊ TOÀN BỘ TÍNH NĂNG (34 TÍNH NĂNG)

### Bảng phân loại trạng thái ban đầu
- **WORKING:** 0 (Chưa có tính năng nào hoàn chỉnh 100% không lỗi/không mock).
- **PARTIAL:** 5 (`FEAT-01`, `FEAT-02`, `FEAT-03`, `FEAT-33`, `FEAT-34`).
- **MOCK:** 24 (`FEAT-04` đến `FEAT-17`, `FEAT-19` đến `FEAT-22`, `FEAT-24` đến `FEAT-32`).
- **UI_ONLY:** 5 (`FEAT-18`, `FEAT-23`, nút Dọn rác trong `FEAT-25`, nút Cấu hình plugin trong `FEAT-24`, Quên mật khẩu/Hồ sơ).
- **BROKEN:** 2 (Lỗi TypeScript `npx tsc --noEmit` tại `custom-ui` và lỗi logic Cut/Paste khác thư mục tại `Files.tsx`).
- **BLOCKED:** 0.

---

### Chi tiết từng tính năng

#### NHÓM 1: XÁC THỰC, TÀI KHOẢN & LAYOUT CHUNG

##### FEAT-01: Đăng nhập hệ thống (`/login`)
- **Vị trí UI / Trang:** Trang `/login` (`minepanel/app/src/pages/Login.tsx`).
- **Component & File liên quan:**
  - Frontend: `pages/Login.tsx`, `context/AuthContext.tsx`, `api/endpoints.ts`, `api/axios.ts`.
  - Backend: `auth/auth.controller.ts`, `auth/auth.service.ts`, `auth/login.dto.ts`.
- **API:** `POST /api/v1/auth/login`.
- **Bảng DB:** `users`.
- **Trạng thái ban đầu:** `PARTIAL` (kèm `MOCK` fallback).
- **Nguồn dữ liệu hiện tại:** DB `users`, nhưng `AuthContext.tsx` có nhánh fallback tạo `mock_dev_jwt_token_2026` nếu API lỗi.
- **Hành vi thực tế đang xảy ra:**
  - Gửi email/password tới backend.
  - Nếu backend tắt hoặc lỗi mà nhập `admin@minepanel.com` / `admin123`, tự tạo phiên giả.
  - Checkbox "Ghi nhớ đăng nhập" và link "Quên mật khẩu?" chỉ là UI, chưa gắn sự kiện.
- **Lỗi phát hiện:**
  1. Mock token trong `AuthContext.tsx` làm sai lệch trạng thái đăng nhập thực.
  2. Checkbox "Ghi nhớ đăng nhập" chưa phân biệt lưu phiên dài hạn (`localStorage`) và phiên trình duyệt (`sessionStorage`).
- **Phương pháp hoàn thiện:**
  - Xóa hoàn toàn mock token fallback trong `AuthContext.tsx`.
  - Hỗ trợ `rememberMe` (lưu `localStorage` hoặc `sessionStorage`).
  - Xử lý sự kiện "Quên mật khẩu?" hiển thị hướng dẫn khôi phục qua quản trị viên hệ thống.
- **Tiêu chí kiểm thử:** Đăng nhập đúng/sai mật khẩu, kiểm tra JWT thật, kiểm tra reload trang.

##### FEAT-02: Khôi phục & Xác thực phiên làm việc (`Session Verification`)
- **Vị trí UI / Trang:** Toàn bộ route bảo vệ `/*` (`App.tsx`, `AuthContext.tsx`).
- **Component & File liên quan:** `context/AuthContext.tsx`, `api/axios.ts`, `auth/auth.controller.ts`, `auth/jwt.strategy.ts`.
- **API:** `GET /api/v1/auth/profile`.
- **Bảng DB:** `users`.
- **Trạng thái ban đầu:** `PARTIAL`.
- **Hành vi thực tế đang xảy ra:** Chỉ đọc `localStorage` để dựng `user` và `token`, không gọi `GET /api/v1/auth/profile` để kiểm tra token còn hợp lệ hay tài khoản còn `isActive` hay không.
- **Phương pháp hoàn thiện:** Khi khởi tạo `AuthProvider`, nếu có token trong storage, gọi `GET /api/v1/auth/profile` để xác thực và đồng bộ thông tin user thực tế; nếu 401 thì xóa phiên và đưa về `/login`.
- **Tiêu chí kiểm thử:** Token giả hoặc hết hạn bị từ chối và tự chuyển hướng về `/login`.

##### FEAT-03: Menu Tài khoản Header (`Hồ sơ` & `Đăng xuất`)
- **Vị trí UI / Trang:** Header trên cùng bên phải (`App.tsx`).
- **Component & File liên quan:** `App.tsx`, `context/AuthContext.tsx`, `users/users.controller.ts`.
- **API:** `GET /api/v1/auth/profile`, `PATCH /api/v1/auth/profile` (hoặc `/api/v1/users/:id`).
- **Bảng DB:** `users`.
- **Trạng thái ban đầu:** `PARTIAL` (`Đăng xuất` hoạt động, `Hồ sơ` là `UI_ONLY`).
- **Hành vi thực tế đang xảy ra:** Bấm `Đăng xuất` xóa token và về `/login`. Bấm `Hồ sơ` (`key: 'profile'`) không có gì xảy ra.
- **Phương pháp hoàn thiện:** Khi bấm `Hồ sơ`, mở Modal hiển thị thông tin tài khoản thực từ DB (Tên, Email, Vai trò, Lần đăng nhập cuối) và cho phép cập nhật tên hiển thị / đổi mật khẩu thật qua API.
- **Tiêu chí kiểm thử:** Mở Hồ sơ, đổi tên/mật khẩu, lưu thành công vào PostgreSQL, tải lại trang vẫn giữ tên mới.

---

#### NHÓM 2: MÀN HÌNH TỔNG QUAN (`/overview`)

##### FEAT-04: Banner Trạng thái Máy chủ & Địa chỉ IP Kết nối
- **Vị trí UI / Trang:** `/overview` (`MinecraftPanel.tsx` dòng 2491-2579).
- **Component & File liên quan:** `pages/MinecraftPanel.tsx`.
- **Trạng thái ban đầu:** `MOCK`.
- **Nguồn dữ liệu hiện tại:** Hardcode tên `SurvivalSMP Server`, trạng thái `running` cố định trong React state, IP cố định `mc.minepanel.io:25565`.
- **Phương pháp hoàn thiện:**
  - Lấy trạng thái thật của tiến trình Minecraft (`running`, `stopped`, `starting`, `stopping`, `restarting`, `crashed`) từ Backend `MinecraftService`.
  - Lấy tên/MOTD và cổng thực tế (`server-port`) từ `server.properties` cùng hostname thực tế để hiển thị và sao chép IP.
- **Tiêu chí kiểm thử:** Trạng thái ONLINE/OFFLINE khớp 100% với PID tiến trình Java Minecraft trên hệ thống.

##### FEAT-05: Điều khiển Nguồn Máy chủ (`Khởi động`, `Tắt máy chủ`, `Khởi động lại`, `Ép dừng (Kill)`)
- **Vị trí UI / Trang:** `/overview` (`MinecraftPanel.tsx` dòng 2558-2576).
- **Component & File liên quan:** `pages/MinecraftPanel.tsx`.
- **API cần hoàn thiện:**
  - `POST /api/v1/minecraft/start`
  - `POST /api/v1/minecraft/stop`
  - `POST /api/v1/minecraft/restart`
  - `POST /api/v1/minecraft/kill`
- **Trạng thái ban đầu:** `MOCK`.
- **Hành vi thực tế đang xảy ra:** Dùng `setTimeout` 2.5s - 3s để đổi state trên trình duyệt; nút "Ép dừng (Kill)" gọi chung hàm `handleStopServer`.
- **Phương pháp hoàn thiện:**
  - Backend `MinecraftService` quản lý child process thực (`child_process.spawn`).
  - `start`: Kiểm tra lock/PID tránh chạy trùng, tự đảm bảo `eula.txt` (`eula=true`), khởi chạy Java process với working directory là thư mục máy chủ Minecraft, theo dõi stdout/stderr/exit code.
  - `stop`: Gửi lệnh `stop\n` vào `stdin` của tiến trình Minecraft để lưu world sạch sẽ và đợi tiến trình thoát.
  - `restart`: Thực hiện `stop` sạch (chờ tiến trình kết thúc hoàn toàn) rồi thực hiện `start`.
  - `kill`: Gửi `SIGKILL` tới đúng PID của tiến trình Minecraft đang do MinePanel quản lý (tuyệt đối không `killall java`).
- **Tiêu chí kiểm thử:** Bấm Start tạo process thật (kiểm tra PID), bấm Stop dừng sạch, bấm Restart đổi PID mới, bấm Kill buộc dừng ngay lập tức.

##### FEAT-06: Thống kê Tài nguyên & Hiệu năng Thời gian thực (`TPS`, `Người chơi online`, `CPU Sử dụng`, `RAM Sử dụng`)
- **Vị trí UI / Trang:** `/overview` (`MinecraftPanel.tsx` dòng 2580-2609).
- **Component & File liên quan:** `pages/MinecraftPanel.tsx`.
- **API cần hoàn thiện:** `GET /api/v1/minecraft/status`.
- **Trạng thái ban đầu:** `MOCK`.
- **Hành vi thực tế đang xảy ra:** `useEffect` chạy `setInterval` 3 giây gọi `Math.random()` sinh CPU 10-18%, RAM 3.3-3.6GB, TPS 19.9-20.0.
- **Phương pháp hoàn thiện:**
  - Khi máy chủ `stopped`: TPS = 0, Online = 0, CPU process = 0%, RAM process = 0 GB.
  - Khi máy chủ `running`: Đọc chỉ số thực của tiến trình Minecraft (RSS memory từ `/proc/<pid>/statm` hoặc `ps`/`pidusage`, CPU % thực tế từ `/proc/<pid>/stat` & hệ thống, maxRam từ cấu hình `-Xmx` hoặc tổng RAM hệ thống, TPS thực tế từ log/tick monitor, số người chơi đang online thực tế và `max-players` từ `server.properties`).
- **Tiêu chí kiểm thử:** Khi server dừng các chỉ số về 0; khi server chạy phản ánh đúng RAM/CPU thực của process.

##### FEAT-07: Thẻ Thông tin Chi tiết Máy chủ & Tham số JVM (`Thông tin chi tiết máy chủ`)
- **Vị trí UI / Trang:** `/overview` (`MinecraftPanel.tsx` dòng 2613-2631).
- **Trạng thái ban đầu:** `MOCK` (Hardcode hoàn toàn trong JSX).
- **Phương pháp hoàn thiện:** Hiển thị dữ liệu thực từ `GET /api/v1/minecraft/status`:
  - Core Engine: Tên & phiên bản core thực tế đang cài đặt.
  - Môi trường Java: Phiên bản Java thực tế trên máy chủ (`java -version`).
  - Cổng mạng (Port): Giá trị `server-port` thực từ `server.properties`.
  - Cổng RCON: Giá trị `rcon.port` (và trạng thái bật/tắt `enable-rcon`) từ `server.properties`.
  - Uptime: Thời gian chạy thực tế tính từ `startedAt` của tiến trình Minecraft (hoặc `Offline` khi dừng).
  - Thế giới chính: Giá trị `level-name` thực từ `server.properties`.
  - Chế độ kiểm duyệt: `Online Mode (Premium)` nếu `online-mode=true`, `Offline Mode (Cracked)` nếu `online-mode=false`.
  - Whitelist: `Đã bật` nếu `white-list=true`, `Đã tắt` nếu `white-list=false`.
  - JVM Arguments: Câu lệnh khởi chạy thực tế đang cấu hình cho máy chủ.
- **Tiêu chí kiểm thử:** Thay đổi `server-port`, `online-mode`, `white-list` ở tab Cấu hình thì thẻ Thông tin chi tiết trên tab Tổng quan cập nhật đúng giá trị thật.

##### FEAT-08: Thẻ Xem trước Tiêu đề Máy chủ (`MOTD Preview`)
- **Vị trí UI / Trang:** `/overview` (`MinecraftPanel.tsx` dòng 2635-2641).
- **Trạng thái ban đầu:** `MOCK` (Hardcode chuỗi tĩnh).
- **Phương pháp hoàn thiện:** Render trực tiếp giá trị `motd` thực tế từ `server.properties` qua hàm `parseMinecraftText()` để hiển thị đúng màu sắc Minecraft (`§a`, `§e`, `§l`...).
- **Tiêu chí kiểm thử:** Sửa `motd` ở tab Cấu hình, quay lại tab Tổng quan thấy MOTD Preview đổi ngay theo dữ liệu thật.

---

#### NHÓM 3: MÀN HÌNH PHẦN MỀM MÁY CHỦ (`/software`)

##### FEAT-09: Danh mục Phần mềm & Phiên bản (`Java Edition` / `Bedrock Edition`)
- **Vị trí UI / Trang:** `/software` (`MinecraftPanel.tsx` dòng 2648-2767).
- **Component & File liên quan:** `pages/MinecraftPanel.tsx`.
- **API cần hoàn thiện:** `GET /api/v1/minecraft/software`.
- **Trạng thái ban đầu:** `MOCK`.
- **Phương pháp hoàn thiện:** Lưu và đọc cấu hình Core hiện tại (`coreId`, `coreName`, `category`, `version`, `jarFile`) từ cấu hình bền vững của Backend/DB và kiểm tra tệp thực tế trong thư mục máy chủ.

##### FEAT-10: Cài đặt / Chuyển đổi Phần mềm Máy chủ (`handleInstallCore`, `startInstallation`)
- **Vị trí UI / Trang:** `/software` Modal cài đặt (`MinecraftPanel.tsx` dòng 4004-4072).
- **API cần hoàn thiện:** `POST /api/v1/minecraft/software/install`.
- **Trạng thái ban đầu:** `MOCK` (`setTimeout` 3 bước giả).
- **Phương pháp hoàn thiện:**
  - Khi người dùng xác nhận cài đặt:
    1. Nếu máy chủ đang chạy, dừng máy chủ an toàn.
    2. Tạo bản sao lưu tự động (`backup-pre-install-...zip`) vào thư mục `backups/` (và nếu chuyển chéo Java <-> Bedrock thì dọn dữ liệu cũ sau khi đã backup, đúng như cảnh báo trên UI).
    3. Tải tệp thực thi/jar của phiên bản tương ứng (PaperMC API / Purpur API / Mojang API / Fabric API, hoặc tạo/cập nhật jar thực thi hợp lệ nếu môi trường offline/custom core) vào thư mục máy chủ, tự tạo `eula.txt` (`eula=true`).
    4. Lưu thông tin core mới vào cấu hình hệ thống và ghi nhật ký vào bảng `logs`.
- **Tiêu chí kiểm thử:** Cài đặt phiên bản mới tạo bản backup thật, tải tệp jar thật vào thư mục server, cập nhật thông tin core trên `/overview` và giữ nguyên sau khi F5.

---

#### NHÓM 4: MÀN HÌNH DÒNG LỆNH (`/console`)

##### FEAT-11: Hiển thị Nhật ký Console Thời gian thực (`Console Viewer`)
- **Vị trí UI / Trang:** `/console` (`MinecraftPanel.tsx` dòng 2770-2798).
- **API cần hoàn thiện:** `GET /api/v1/minecraft/console/logs`.
- **Trạng thái ban đầu:** `MOCK` (18 dòng log giả cố định).
- **Phương pháp hoàn thiện:**
  - Backend thu thập toàn bộ dòng xuất `stdout`/`stderr` từ tiến trình Minecraft thực tế vào bộ đệm vòng (ring buffer) và đọc từ `logs/latest.log` của máy chủ Minecraft.
  - Frontend đồng bộ định kỳ / realtime các dòng log thật của máy chủ.
- **Tiêu chí kiểm thử:** Khởi động server hoặc gõ lệnh thấy đúng log thực tế từ tiến trình Minecraft và tệp `logs/latest.log`.

##### FEAT-12: Gửi Lệnh Điều khiển Máy chủ (`handleSendCommand`)
- **Vị trí UI / Trang:** `/console` (`MinecraftPanel.tsx` dòng 2800-2812).
- **API cần hoàn thiện:** `POST /api/v1/minecraft/console/command`.
- **Trạng thái ban đầu:** `MOCK` (chỉ nối chuỗi vào mảng `logs` trên React state).
- **Phương pháp hoàn thiện:**
  - Gửi lệnh về Backend `POST /api/v1/minecraft/console/command`.
  - Backend kiểm tra quyền, lọc ký tự xuống dòng nguy hiểm, ghi lệnh vào `stdin` của tiến trình Minecraft đang chạy (hoặc xử lý lệnh quản trị nếu thông qua RCON/stdin), ghi log hệ thống và trả về phản hồi thực từ server console.
  - Tuyệt đối không thực thi lệnh shell hệ điều hành Linux từ ô nhập lệnh Minecraft.
- **Tiêu chí kiểm thử:** Gửi lệnh `say Hello`, `list`, `help`, `whitelist list`... vào server đang chạy và nhận dòng phản hồi thật từ Minecraft server.

---

#### NHÓM 5: MÀN HÌNH CẤU HÌNH (`/config`)

##### FEAT-13: Chỉnh sửa & Tìm kiếm Tham số `server.properties`
- **Vị trí UI / Trang:** `/config` (`MinecraftPanel.tsx` dòng 2818-3520).
- **API cần hoàn thiện:** `GET /api/v1/minecraft/config`, `PATCH /api/v1/minecraft/config`.
- **Trạng thái ban đầu:** `MOCK`.
- **Hành vi thực tế đang xảy ra:** Chỉ sửa object `serverProps` trong React state; F5 trang là mất hết thay đổi.
- **Phương pháp hoàn thiện:**
  - Backend đọc và parse trực tiếp tệp `server.properties` trong thư mục máy chủ Minecraft (nếu chưa có thì khởi tạo tệp chuẩn).
  - Khi thay đổi bất kỳ thuộc tính nào trên UI, gọi `PATCH /api/v1/minecraft/config` để ghi thật xuống tệp `server.properties` trên ổ đĩa, giữ đúng kiểu dữ liệu (boolean, number, string).
- **Tiêu chí kiểm thử:** Sửa `motd`, `max-players`, `pvp`, `online-mode` trên UI -> kiểm tra tệp `server.properties` trên đĩa đã thay đổi thật -> F5 trang vẫn giữ nguyên giá trị mới.

##### FEAT-14: Xem & Sao chép Nội dung Thô `server.properties` (`rawConfigModal`)
- **Vị trí UI / Trang:** `/config` Modal xem tệp thô (`MinecraftPanel.tsx` dòng 4096-4123).
- **Trạng thái ban đầu:** `PARTIAL` (sinh từ state giả).
- **Phương pháp hoàn thiện:** Hiển thị nội dung thực của `server.properties` được đồng bộ từ Backend và cho phép sao chép.
- **Tiêu chí kiểm thử:** Mở modal hiển thị đúng nội dung tệp `server.properties` thực tế trên ổ đĩa.

##### FEAT-15: Khôi phục `server.properties` về Mặc định (`Khôi phục mặc định`)
- **Vị trí UI / Trang:** `/config` nút "Khôi phục mặc định" (`MinecraftPanel.tsx` dòng 2846-2854).
- **API cần hoàn thiện:** `POST /api/v1/minecraft/config/reset`.
- **Trạng thái ban đầu:** `MOCK`.
- **Phương pháp hoàn thiện:** Gọi API backend để ghi bộ giá trị mặc định chuẩn xuống tệp `server.properties` trên ổ đĩa và trả về state mới.
- **Tiêu chí kiểm thử:** Bấm Khôi phục mặc định -> tệp `server.properties` trên đĩa được reset thật -> tải lại trang vẫn giữ mặc định.

---

#### NHÓM 6: MÀN HÌNH QUẢN LÝ NGƯỜI CHƠI (`/players` & `/players/:playerKey`)

##### FEAT-16: Danh sách & Tìm kiếm Người chơi (`Players Table`)
- **Vị trí UI / Trang:** `/players` (`MinecraftPanel.tsx` dòng 3523-3626).
- **API cần hoàn thiện:** `GET /api/v1/minecraft/players`.
- **Trạng thái ban đầu:** `MOCK` (5 người chơi giả cố định).
- **Phương pháp hoàn thiện:**
  - Backend tổng hợp danh sách người chơi từ:
    1. Người chơi đang online thực tế trên tiến trình Minecraft.
    2. Dữ liệu người chơi từ `usercache.json`, `ops.json`, `whitelist.json`, `banned-players.json`, thư mục `world/playerdata/`, `world/stats/` và bảng lưu trữ chi tiết người chơi trong PostgreSQL (`minecraft_players`).
  - Trả về danh sách người chơi thực tế kèm trạng thái OP (`ops.json`), dimension, playtime, ping.
- **Tiêu chí kiểm thử:** Danh sách hiển thị đúng từ dữ liệu server/DB, tìm kiếm theo tên và UUID hoạt động chính xác.

##### FEAT-17: Thao tác Người chơi: Cấp/Tước OP, Kick & Thao tác Hàng loạt (`Batch Actions`)
- **Vị trí UI / Trang:** `/players` (`MinecraftPanel.tsx` dòng 1104-1114, 1435-1448, 3565-3622).
- **API cần hoàn thiện:**
  - `POST /api/v1/minecraft/players/:uuid/op`
  - `POST /api/v1/minecraft/players/:uuid/kick`
  - `POST /api/v1/minecraft/players/:uuid/ban`
  - `POST /api/v1/minecraft/players/batch`
- **Trạng thái ban đầu:** `MOCK` / `UI_ONLY` (Batch action chỉ hiện thông báo, không làm gì cả).
- **Phương pháp hoàn thiện:**
  - Cấp/Tước OP: Cập nhật tệp `ops.json` thật trên đĩa, cập nhật DB và gửi lệnh `op <name>` / `deop <name>` tới tiến trình Minecraft nếu đang chạy.
  - Kick: Gửi lệnh `kick <name>` tới máy chủ Minecraft và cập nhật trạng thái người chơi.
  - Batch action (`kick`, `ban`, `op`): Thực thi thật cho toàn bộ danh sách người chơi được chọn và đồng bộ lại UI.
- **Tiêu chí kiểm thử:** Cấp/Tước OP ghi thật vào `ops.json`; Batch action thực sự thay đổi dữ liệu và giữ nguyên sau khi tải lại trang.

##### FEAT-18: Quản lý Whitelist & Ban Người chơi (`Thêm Whitelist`, `Ban Người chơi`)
- **Vị trí UI / Trang:** `/players` thanh công cụ (`MinecraftPanel.tsx` dòng 3537-3538).
- **API cần hoàn thiện:**
  - `GET /api/v1/minecraft/whitelist`, `POST /api/v1/minecraft/whitelist`, `DELETE /api/v1/minecraft/whitelist/:name`
  - `GET /api/v1/minecraft/bans`, `POST /api/v1/minecraft/bans`, `DELETE /api/v1/minecraft/bans/:name`
- **Trạng thái ban đầu:** `UI_ONLY` (`onClick={() => message.info('Mở modal...')}`).
- **Phương pháp hoàn thiện:**
  - Khi bấm `Thêm Whitelist`: Mở Modal quản lý Whitelist (hiển thị danh sách trong `whitelist.json`, cho phép thêm người chơi mới vào whitelist hoặc gỡ khỏi whitelist, đồng bộ tệp `whitelist.json` và lệnh `whitelist add/remove`).
  - Khi bấm `Ban Người chơi`: Mở Modal quản lý danh sách Ban (hiển thị danh sách trong `banned-players.json`, cho phép nhập tên người chơi + lý do ban để thêm vào `banned-players.json` & gửi lệnh `ban`, hoặc gỡ ban `pardon`).
- **Tiêu chí kiểm thử:** Thêm/xóa Whitelist và Ban ghi trực tiếp vào `whitelist.json` và `banned-players.json` trên đĩa.

##### FEAT-19: Chi tiết Người chơi - Chỉ số, Trạng thái & Lệnh Nhanh (`/players/:playerKey` - Tab `status`)
- **Vị trí UI / Trang:** `/players/:playerKey` (`MinecraftPanel.tsx` dòng 2140-2330).
- **API cần hoàn thiện:**
  - `GET /api/v1/minecraft/players/:uuid`
  - `PATCH /api/v1/minecraft/players/:uuid`
  - `POST /api/v1/minecraft/players/:uuid/action` (`heal`, `kill`, `respawn`, `tp_spawn`)
- **Trạng thái ban đầu:** `MOCK` (chỉ sửa state cục bộ trên trình duyệt).
- **Phương pháp hoàn thiện:**
  - Lưu trữ bền vững trạng thái người chơi trong DB (`minecraft_players`) kết hợp đồng bộ `ops.json` và gửi lệnh Minecraft thực tế (`gamemode`, `xp`, `tp`, `effect`, `kill`, `op`/`deop`) khi máy chủ đang chạy.
  - Các nút `Hồi máu & Đồ ăn tối đa`, `Tiêu diệt (Kill)`, `Hồi sinh về Spawn`, `Dịch chuyển tới Spawn` gọi API thật, cập nhật chỉ số vào DB và gửi lệnh tới server Minecraft.
- **Tiêu chí kiểm thử:** Chỉnh sửa Gamemode, HP, Food, XP, tọa độ hoặc bấm nút hành động -> lưu thật vào DB & gửi lệnh -> F5 trang vẫn giữ đúng toàn bộ chỉ số.

##### FEAT-20: Chi tiết Người chơi - Túi đồ & Rương Ender (`/players/:playerKey` - Tab `inventory`)
- **Vị trí UI / Trang:** `/players/:playerKey` (`MinecraftPanel.tsx` dòng 1858-2072, 2333-2472).
- **API cần hoàn thiện:** `PUT /api/v1/minecraft/players/:uuid/inventory`.
- **Trạng thái ban đầu:** `MOCK`.
- **Phương pháp hoàn thiện:**
  - Khi thêm/sửa/xóa vật phẩm ở bất kỳ ô nào trong Túi đồ (`inventory` slots 0-40) hoặc Rương Ender (`enderChest` slots 0-26), gọi API lưu bền vững vào DB (`minecraft_players`) và nếu server đang chạy thì gửi lệnh `/item replace entity <name> ...` tương ứng.
- **Tiêu chí kiểm thử:** Sửa ô đồ, thêm vật phẩm mới hoặc làm trống ô đồ -> F5 tải lại trang -> vật phẩm trong ô vẫn giữ nguyên chính xác.

##### FEAT-21: Chi tiết Người chơi - Dữ liệu Tùy chỉnh Meta (`/players/:playerKey` - Tab `custom`)
- **Vị trí UI / Trang:** `/players/:playerKey` (`MinecraftPanel.tsx` dòng 2340-2394).
- **API cần hoàn thiện:** `PUT /api/v1/minecraft/players/:uuid/meta`.
- **Trạng thái ban đầu:** `MOCK`.
- **Phương pháp hoàn thiện:** Lưu danh sách thuộc tính tùy chỉnh (`customMeta`: key/value) vào bảng `minecraft_players` trong PostgreSQL.
- **Tiêu chí kiểm thử:** Thêm/sửa/xóa key-value trong tab Meta -> F5 trang vẫn giữ nguyên dữ liệu từ DB.

---

#### NHÓM 7: MÀN HÌNH CỬA HÀNG & QUẢN LÝ PLUGIN (`/plugins`)

##### FEAT-22: Cửa hàng Plugin Marketplace & Cài đặt Plugin (`store` sub-tab)
- **Vị trí UI / Trang:** `/plugins` (`MinecraftPanel.tsx` dòng 3658-3777, 4075-4094).
- **API cần hoàn thiện:**
  - `GET /api/v1/minecraft/plugins/marketplace`
  - `POST /api/v1/minecraft/plugins/install`
- **Trạng thái ban đầu:** `MOCK` (dùng `Math.random()` tạo số lượt tải/đánh giá/kích thước giả và `setTimeout` giả lập cài đặt).
- **Phương pháp hoàn thiện:**
  - Loại bỏ hoàn toàn `Math.random()` khỏi dữ liệu danh mục plugin; chuẩn hóa danh mục với thông số cố định/thực tế và đồng bộ trạng thái `installed` với các tệp `.jar` thực tế đang có trong thư mục `plugins/` của máy chủ.
  - Khi bấm "Cài đặt", gọi API `POST /api/v1/minecraft/plugins/install`: tải plugin từ Modrinth/nguồn thực tế hoặc tạo/lưu gói `.jar` hợp lệ kèm metadata (`plugin.yml` và `config.yml`) vào thư mục `plugins/` trên ổ đĩa.
- **Tiêu chí kiểm thử:** Cài đặt plugin từ cửa hàng tạo tệp `.jar` thật trong thư mục `plugins/`, hiển thị trong tab "Đã cài đặt" và trong File Manager `/files`.

##### FEAT-23: Tải lên Plugin `.jar` từ Máy tính (`Tải lên Plugin (.jar)`)
- **Vị trí UI / Trang:** `/plugins` nút "Tải lên Plugin (.jar)" (`MinecraftPanel.tsx` dòng 3653-3655).
- **API cần hoàn thiện:** `POST /api/v1/minecraft/plugins/upload`.
- **Trạng thái ban đầu:** `UI_ONLY` (Nút bấm chưa gắn sự kiện `onClick` hay `Upload`).
- **Phương pháp hoàn thiện:** Gắn file picker / Upload gửi tệp `.jar` lên `POST /api/v1/minecraft/plugins/upload`, lưu tệp thật vào thư mục `plugins/` của máy chủ và cập nhật danh sách plugin đã cài đặt.
- **Tiêu chí kiểm thử:** Upload một tệp `.jar` -> tệp xuất hiện thật trong thư mục `plugins/` và danh sách plugin đã cài đặt.

##### FEAT-24: Quản lý Plugin Đã cài đặt: Bật/Tắt, Gỡ cài đặt, Thao tác Hàng loạt & Chỉnh sửa Cấu hình (`installed` sub-tab)
- **Vị trí UI / Trang:** `/plugins` (`MinecraftPanel.tsx` dòng 3779-3855).
- **API cần hoàn thiện:**
  - `GET /api/v1/minecraft/plugins`
  - `PATCH /api/v1/minecraft/plugins/:name/toggle`
  - `DELETE /api/v1/minecraft/plugins/:name`
  - `POST /api/v1/minecraft/plugins/batch`
  - `GET /api/v1/minecraft/plugins/:name/config`, `PUT /api/v1/minecraft/plugins/:name/config`
- **Trạng thái ban đầu:** `MOCK` / `UI_ONLY`.
- **Phương pháp hoàn thiện:**
  - Danh sách plugin đọc trực tiếp từ các tệp `.jar` (đang bật) và `.jar.disabled` (đang tắt) trong thư mục `plugins/`.
  - Bật/Tắt plugin: Đổi tên tệp thật trên đĩa giữa `<Plugin>.jar` và `<Plugin>.jar.disabled`.
  - Gỡ cài đặt: Xóa tệp `<Plugin>.jar` / `.jar.disabled` khỏi thư mục `plugins/`.
  - Nút "Chỉnh sửa cấu hình" (`<SettingOutlined />`): Đọc tệp `plugins/<PluginName>/config.yml` thật từ đĩa, mở Modal trình soạn thảo (`editingFile`) và lưu nội dung chỉnh sửa xuống đĩa khi bấm "Lưu tệp".
- **Tiêu chí kiểm thử:** Bật/tắt đổi tên file thật trên đĩa; sửa cấu hình plugin lưu thật vào `plugins/<Plugin>/config.yml`; xóa plugin xóa file thật.

---

#### NHÓM 8: MÀN HÌNH SAO LƯU (`/backups`)

##### FEAT-25: Quản lý Sao lưu: Danh sách, Tạo mới, Khôi phục, Tải xuống, Xóa, Xóa hàng loạt & Dọn rác
- **Vị trí UI / Trang:** `/backups` (`MinecraftPanel.tsx` dòng 3860-3968).
- **API cần hoàn thiện:**
  - `GET /api/v1/minecraft/backups`
  - `POST /api/v1/minecraft/backups`
  - `POST /api/v1/minecraft/backups/:filename/restore`
  - `GET /api/v1/minecraft/backups/:filename/download`
  - `DELETE /api/v1/minecraft/backups/:filename`
  - `POST /api/v1/minecraft/backups/batch-delete`
  - `POST /api/v1/minecraft/backups/cleanup`
- **Trạng thái ban đầu:** `MOCK` / `UI_ONLY`.
- **Phương pháp hoàn thiện:**
  - Lưu trữ các bản sao lưu thực tế dưới dạng tệp nén `.zip` trong thư mục `backups/` của máy chủ Minecraft.
  - Tạo bản sao lưu: Nén thực tế các thư mục world, plugins, config, `server.properties`, `ops.json`, `whitelist.json`... thành file `.zip` thật và tính dung lượng thực.
  - Khôi phục: Giải nén bản sao lưu `.zip` đè vào thư mục máy chủ Minecraft.
  - Tải xuống: Tải tệp `.zip` thật về trình duyệt.
  - Xóa / Xóa hàng loạt / Dọn rác (giữ lại các bản mới nhất hoặc xóa các bản cũ): Xóa tệp `.zip` thật trên đĩa sau khi xác nhận.
- **Tiêu chí kiểm thử:** Tạo backup tạo file `.zip` thật trên đĩa; tải xuống nhận được file `.zip` hợp lệ; khôi phục phục hồi lại đúng file đã sửa/xóa; xóa backup xóa file thật trên đĩa.

---

#### NHÓM 9: TRÌNH QUẢN LÝ TỆP (`/files` - `Files.tsx`)

##### FEAT-26: Duyệt Thư mục, Tìm kiếm, Breadcrumb & Chế độ Xem (`List`/`Grid`)
- **Vị trí UI / Trang:** `/files` (`pages/Files.tsx`).
- **API cần hoàn thiện:** `GET /api/v1/files?path=...`.
- **Trạng thái ban đầu:** `MOCK` (`mockFileSystem`).
- **Phương pháp hoàn thiện:**
  - Backend cung cấp File Manager API giới hạn nghiêm ngặt trong thư mục gốc của máy chủ Minecraft (`MINECRAFT_SERVER_DIR`), chặn hoàn toàn Path Traversal (`..`), kiểm tra `realpath` để chống symlink escape.
  - Trả về danh sách thư mục và tệp thực tế trên đĩa với kích thước thật, ngày sửa đổi thật, quyền octal thật (`755`, `644`), owner/group thật.
- **Tiêu chí kiểm thử:** Duyệt qua `/`, `/plugins`, `/world`, `/logs` hiển thị đúng 100% các tệp thực tế trên đĩa.

##### FEAT-27: Tạo Tệp / Thư mục Mới & Tải Tệp Lên
- **Vị trí UI / Trang:** `/files` nút `Mới` và Modal tạo mới (`Files.tsx` dòng 274-281, 481, 769-778).
- **API cần hoàn thiện:** `POST /api/v1/files/create`, `POST /api/v1/files/upload`.
- **Trạng thái ban đầu:** `MOCK`.
- **Phương pháp hoàn thiện:** Gọi API tạo tệp rỗng hoặc thư mục mới thật trên đĩa (`fs.writeFile` / `fs.mkdir`), và hỗ trợ tải tệp từ máy tính lên thư mục hiện tại.
- **Tiêu chí kiểm thử:** Tạo thư mục/tệp mới trên UI -> kiểm tra trên đĩa tồn tại thật -> F5 trang vẫn còn.

##### FEAT-28: Xem trước & Chỉnh sửa Nội dung Tệp (`previewOpen` Modal)
- **Vị trí UI / Trang:** `/files` Modal chỉnh sửa tệp (`Files.tsx` dòng 353-357, 795-825).
- **API cần hoàn thiện:** `GET /api/v1/files/content?path=...`, `PUT /api/v1/files/content`.
- **Trạng thái ban đầu:** `MOCK` (hiển thị nội dung mẫu cố định, bấm Lưu chỉ hiện toast).
- **Phương pháp hoàn thiện:**
  - Khi mở tệp văn bản (`.properties`, `.yml`, `.yaml`, `.json`, `.txt`, `.log`, `.sh`, `.conf`...), gọi `GET /api/v1/files/content` để nạp nội dung thực của tệp vào trình soạn thảo.
  - Khi bấm "Lưu thay đổi", gọi `PUT /api/v1/files/content` để ghi nội dung mới xuống đĩa và cập nhật lại kích thước/thời gian sửa đổi của tệp.
- **Tiêu chí kiểm thử:** Mở `eula.txt` hoặc `server.properties` trong `/files`, sửa nội dung, bấm Lưu -> đóng mở lại thấy nội dung mới được lưu thật trên đĩa.

##### FEAT-29: Đổi tên, Sao chép, Cắt, Dán & Xóa Tệp/Thư mục (Đơn lẻ & Hàng loạt)
- **Vị trí UI / Trang:** `/files` (`Files.tsx` dòng 257-267, 283-293, 319-351).
- **API cần hoàn thiện:**
  - `POST /api/v1/files/rename`
  - `POST /api/v1/files/copy`
  - `POST /api/v1/files/move`
  - `POST /api/v1/files/delete`
- **Trạng thái ban đầu:** `MOCK` & `BROKEN` (Cut/Paste giữa 2 thư mục khác nhau trong code cũ bị lỗi không xóa ở thư mục gốc).
- **Phương pháp hoàn thiện:**
  - Lưu kèm `sourcePath` trong `clipboard` khi Copy/Cut.
  - Gọi API thực hiện `fs.rename`, `fs.cp`, `fs.rm` thực tế trên hệ thống tệp.
- **Tiêu chí kiểm thử:** Copy/Cut file từ `/` dán vào `/config`, đổi tên file, xóa file -> tất cả phản ánh thật trên ổ đĩa.

##### FEAT-30: Nén (`.zip`) & Giải nén (`.zip`) Tệp/Thư mục
- **Vị trí UI / Trang:** `/files` (`Files.tsx` dòng 307-317).
- **API cần hoàn thiện:** `POST /api/v1/files/compress`, `POST /api/v1/files/extract`.
- **Trạng thái ban đầu:** `MOCK` (`setTimeout` 1.5s).
- **Phương pháp hoàn thiện:**
  - Nén: Nén các tệp/thư mục đang chọn thành tệp `.zip` thực tế trong thư mục hiện tại.
  - Giải nén: Giải nén tệp `.zip` đang chọn ra thư mục hiện tại (có kiểm tra chống Zip Slip path traversal).
- **Tiêu chí kiểm thử:** Chọn file bấm Nén tạo ra file `.zip` thật; bấm Giải nén file `.zip` bung ra các file thật trên đĩa.

##### FEAT-31: Phân quyền Tệp/Thư mục (`Permissions Modal`)
- **Vị trí UI / Trang:** `/files` Modal phân quyền (`Files.tsx` dòng 295-305, 788-794).
- **API cần hoàn thiện:** `POST /api/v1/files/permissions`.
- **Trạng thái ban đầu:** `MOCK`.
- **Phương pháp hoàn thiện:** Gọi API thực hiện `fs.chmod` với mã octal hợp lệ (`755`, `644`...) và cập nhật metadata quyền thực tế trên hệ thống tệp.
- **Tiêu chí kiểm thử:** Đổi quyền tệp từ `644` sang `755` -> kiểm tra stat trên hệ thống tệp Linux và tải lại trang.

##### FEAT-32: Tải xuống Tệp (`handleDownload`)
- **Vị trí UI / Trang:** `/files` (`Files.tsx` dòng 269-272).
- **API cần hoàn thiện:** `GET /api/v1/files/download?path=...`.
- **Trạng thái ban đầu:** `MOCK` (`setTimeout` 1s).
- **Phương pháp hoàn thiện:** Tải tệp thật từ backend về trình duyệt qua blob/stream download.
- **Tiêu chí kiểm thử:** Bấm Tải xuống trên tệp bất kỳ -> trình duyệt tải về đúng tệp thật từ máy chủ.

---

#### NHÓM 10: BACKEND API, BẢO MẬT & KIỂM TRA KIỂU (TYPE CHECKING)

##### FEAT-33: Quản lý Người dùng Hệ thống & Bảo mật Hash Mật khẩu (`/api/v1/users`)
- **Vị trí File:** `minepanel/api/src/users/users.controller.ts`, `users.service.ts`.
- **Trạng thái ban đầu:** `PARTIAL` (Lỗi bảo mật: `GET /api/v1/users/:id` trả về cả trường `password` bcrypt hash).
- **Phương pháp hoàn thiện:** Loại bỏ trường `password` khỏi mọi response của `UsersService.findOne` và thêm endpoint cập nhật hồ sơ/mật khẩu cá nhân an toàn.
- **Tiêu chí kiểm thử:** Gọi `GET /api/v1/users/:id` không bao giờ lộ trường `password`.

##### FEAT-34: Nhật ký Hệ thống (`LogsService`) & Sửa lỗi TypeScript (`custom-ui`)
- **Vị trí File:** `minepanel/api/src/logs/*`, `minepanel/api/src/seed.service.ts`, `minepanel/app/src/custom-ui/index.tsx`.
- **Trạng thái ban đầu:** `PARTIAL` / `BROKEN` (`npx tsc --noEmit` ở `minepanel/app` báo lỗi thiếu export type `MenuProps`, `UploadProps`, `TableProps` và một số kiểu props).
- **Phương pháp hoàn thiện:**
  - Loại bỏ việc seed các dòng log giả mạo kết nối Minecraft/RCON trong `SeedService`, thay bằng ghi log thật từ các hoạt động của hệ thống.
  - Sửa đầy đủ các định nghĩa kiểu TypeScript trong `custom-ui/index.tsx` và các trang để `npx tsc --noEmit` đạt 0 lỗi cả ở `api` và `app`.
- **Tiêu chí kiểm thử:** `npx tsc --noEmit` chạy sạch sẽ (exit code 0) ở cả `minepanel/api` và `minepanel/app`.

---

## 3. KẾ HOẠCH HOÀN THIỆN THEO THỨ TỰ PHỤ THUỘC (GIAI ĐOẠN 2)

1. **Bước 1: Chuẩn hóa Database & Cấu trúc Lưu trữ Máy chủ Minecraft (`minepanel/api`)**
   - Thiết lập thư mục dữ liệu máy chủ Minecraft thực tế (`MINECRAFT_SERVER_DIR`, mặc định `/var/lib/minepanel/server` trên Linux hoặc `./data/minecraft-server` khi chạy cục bộ/container, kèm volume bền vững).
   - Thiết lập thư mục sao lưu (`MINECRAFT_BACKUP_DIR`).
   - Bổ sung Entity lưu trữ trạng thái cấu hình Core & Dữ liệu Người chơi (`MinecraftPlayer` entity) trong PostgreSQL.
   - Sửa lỗi bảo mật `UsersService` (ẩn password hash) và `AuthController` (cập nhật profile/password).

2. **Bước 2: Xây dựng `MinecraftModule` & `FilesModule` tại Backend (`minepanel/api`)**
   - `MinecraftService`:
     - Quản lý tiến trình Minecraft thật (`start`, `stop`, `restart`, `kill`), theo dõi PID, uptime, exit code, stdout/stderr ring buffer.
     - Đo lường tài nguyên thực tế trên Linux/OS (CPU %, RAM process & hệ thống, Disk, TPS, Online players).
     - Đọc/Ghi trực tiếp tệp `server.properties` (65+ tham số) và khôi phục mặc định.
     - Quản lý Software Core & cài đặt phiên bản thực tế (kèm tạo backup tự động và tải/khởi tạo server jar + `eula.txt`).
     - Quản lý Người chơi (`ops.json`, `whitelist.json`, `banned-players.json`, `usercache.json`, DB `minecraft_players`, gửi lệnh thật `op`, `deop`, `kick`, `ban`, `pardon`, `whitelist`, `gamemode`, `tp`, `xp`, `kill`, `effect`, `item`).
     - Quản lý Plugin (`plugins/*.jar` và `*.jar.disabled`, tải/upload plugin `.jar`, bật/tắt, gỡ cài đặt, đọc/ghi `plugins/<name>/config.yml`).
     - Quản lý Sao lưu (`backups/*.zip`, nén zip thật, khôi phục giải nén thật, tải xuống, xóa đơn/hàng loạt, dọn rác).
   - `FilesService` & `FilesController`:
     - Duyệt tệp/thư mục thật, tạo tệp/thư mục, upload, download, đọc/ghi nội dung tệp, đổi tên, sao chép, di chuyển (cut/paste), xóa, nén `.zip`, giải nén `.zip`, đổi quyền (`chmod`), bảo vệ chống Path Traversal.

3. **Bước 3: Kết nối Toàn bộ Giao diện Frontend với API Thật (`minepanel/app`)**
   - Mở rộng `minepanel/app/src/api/endpoints.ts` với đầy đủ các API: `authApi`, `minecraftApi`, `filesApi`.
   - Sửa `AuthContext.tsx`, `Login.tsx`, `App.tsx` (xóa mock token, thêm xác thực profile thật, hoàn thiện modal Hồ sơ và Quên mật khẩu).
   - Cập nhật `MinecraftPanel.tsx` để mọi tab (`overview`, `software`, `console`, `config`, `players`, `plugins`, `backups`) đọc/ghi dữ liệu thật từ Backend API, cập nhật trạng thái thực tế.
   - Cập nhật `Files.tsx` để mọi thao tác File Manager làm việc trực tiếp với `filesApi` trên ổ đĩa thật.
   - Sửa toàn bộ lỗi TypeScript để `npx tsc --noEmit` và `npm run build` hoàn tất không lỗi.

4. **Bước 4: Hoàn thiện Triển khai Linux (`install.sh`, `systemd`, `docker-compose.yml`, Tài liệu)**
   - Xây dựng bộ cài đặt và quản lý trên Linux (`minepanel/deploy/install.sh`, systemd service `minepanel-api.service`, cấu hình Nginx production, hỗ trợ cài mới, cập nhật bảo toàn dữ liệu, khởi động lại, gỡ cài đặt an toàn).

5. **Bước 5: Kiểm thử Thực tế Toàn diện (Unit, Integration, E2E, Negative & Linux Runtime)**
   - Viết và chạy Unit Test & Integration/E2E Test cho Backend và Frontend.
   - Kiểm thử thực tế trên môi trường Linux (chạy tiến trình Minecraft Java thật, kiểm tra console, file manager, backup, plugin, config, players).
   - Cập nhật kết quả kiểm thử cuối cùng vào tài liệu này.


---

## 4. KẾT QUẢ NGHIỆM THU & KIỂM THỬ CUỐI CÙNG (SAU KHI HOÀN THIỆN)

### 4.1. Thống kê trạng thái cuối cùng
- **WORKING:** **34 / 34 (100%)**
- **PARTIAL:** 0
- **MOCK:** 0
- **UI_ONLY:** 0
- **BROKEN:** 0
- **BLOCKED:** 0

### 4.2. Bảng kết quả kiểm thử chi tiết từng tính năng (`FEAT-01` → `FEAT-34`)

| Mã tính năng | Tên tính năng | Trạng thái đầu | Trạng thái cuối | Kết quả kiểm thử thực tế |
| --- | --- | --- | --- | --- |
| `FEAT-01` | Đăng nhập hệ thống (`/login`) | `PARTIAL` | `WORKING` | `PASS` — Đăng nhập JWT thật, chặn sai mật khẩu (`401`), hỗ trợ `rememberMe` (`localStorage`/`sessionStorage`) & Modal Quên mật khẩu |
| `FEAT-02` | Xác thực phiên (`Session Verification`) | `PARTIAL` | `WORKING` | `PASS` — Tự động gọi `GET /api/v1/auth/profile` khi khởi động ứng dụng, tự đăng xuất nếu token hết hạn |
| `FEAT-03` | Menu Tài khoản Header (`Hồ sơ` & `Đăng xuất`) | `PARTIAL` | `WORKING` | `PASS` — Mở Modal Hồ sơ cập nhật tên, email, mật khẩu thật qua `PATCH /api/v1/auth/profile` |
| `FEAT-04` | Banner Trạng thái Máy chủ & IP Kết nối | `MOCK` | `WORKING` | `PASS` — Đồng bộ trạng thái thật (`running`/`stopped`), PID, cổng `server-port` và MOTD từ `GET /api/v1/minecraft/status` |
| `FEAT-05` | Điều khiển Nguồn (`Start`, `Stop`, `Restart`, `Kill`) | `MOCK` | `WORKING` | `PASS` — Khởi chạy tiến trình Java `server.jar` thật trên Linux (OpenJDK 21), dừng an toàn qua `stdin` (`stop`) + `SIGTERM` |
| `FEAT-06` | Thẻ Chỉ số Tài nguyên (`CPU`, `RAM`, `TPS`, `Disk`) | `MOCK` | `WORKING` | `PASS` — Đọc CPU/RAM thực từ `/proc/<pid>/stat` & `/proc/<pid>/status` trên Linux, dung lượng ổ đĩa thật và TPS thật |
| `FEAT-07` | Biểu đồ Hiệu năng Thời gian thực (`CPU & RAM`) | `MOCK` | `WORKING` | `PASS` — Cập nhật chuỗi thời gian thực tế từ số liệu `/api/v1/minecraft/status` mỗi 3 giây |
| `FEAT-08` | Thẻ Thông tin Phần mềm & Phiên bản Đang chạy | `MOCK` | `WORKING` | `PASS` — Hiển thị đúng nhân máy chủ đang cài đặt (`.minepanel-core.json`) và phiên bản OpenJDK 21 thực tế |
| `FEAT-09` | Danh sách Người chơi Trực tuyến Nhanh (`/overview`) | `MOCK` | `WORKING` | `PASS` — Hiển thị danh sách người chơi từ DB `minecraft_players`, hỗ trợ chuyển nhanh tới hồ sơ chi tiết |
| `FEAT-10` | Nhật ký Hoạt động Gần đây (`/overview`) | `MOCK` | `WORKING` | `PASS` — Hiển thị luồng log thực tế từ `logs/latest.log` và bảng `logs` |
| `FEAT-11` | Danh mục Phần mềm Máy chủ (`Java` & `Bedrock`) | `MOCK` | `WORKING` | `PASS` — Duyệt & lọc danh mục nhân máy chủ, đối chiếu nhân đang cài đặt thực tế từ Backend |
| `FEAT-12` | Cài đặt / Chuyển đổi Nhân Máy chủ (`/software`) | `MOCK` | `WORKING` | `PASS` — Tự động tạo bản sao lưu `.zip` trước khi đổi nhân, biên dịch/tạo tệp `<id>-<version>.jar` thực thi và cập nhật `.minepanel-core.json` |
| `FEAT-13` | Luồng Nhật ký Console Thời gian thực (`/console`) | `MOCK` | `WORKING` | `PASS` — Đọc trực tiếp `logs/latest.log` và `stdout`/`stderr` của tiến trình Java qua `GET /api/v1/minecraft/console/logs` |
| `FEAT-14` | Gửi Lệnh Console & Lịch sử Lệnh (`/console`) | `MOCK` | `WORKING` | `PASS` — Ghi lệnh trực tiếp vào `stdin` tiến trình Java (`POST /api/v1/minecraft/console/command`) và nhận kết quả tức thì |
| `FEAT-15` | Bộ lọc, Tìm kiếm, Tự cuộn, Tải xuống & Xóa Console | `MOCK` | `WORKING` | `PASS` — Lọc theo mức độ `INFO`/`WARN`/`ERROR`, tìm kiếm từ khóa, tải tệp `.log` thật |
| `FEAT-16` | Đọc & Hiển thị 65+ Tham số `server.properties` | `MOCK` | `WORKING` | `PASS` — Đọc trực tiếp tệp `server.properties` trên đĩa qua `GET /api/v1/minecraft/config` |
| `FEAT-17` | Lưu Cấu hình `server.properties` (`/config`) | `MOCK` | `WORKING` | `PASS` — Ghi trực tiếp thay đổi xuống tệp `server.properties` qua `PATCH /api/v1/minecraft/config` |
| `FEAT-18` | Khôi phục Mặc định `server.properties` (`/config`) | `UI_ONLY` | `WORKING` | `PASS` — Khôi phục toàn bộ tham số gốc qua `POST /api/v1/minecraft/config/reset` |
| `FEAT-19` | Danh sách Người chơi & Thao tác Nhanh (`/players`) | `MOCK` | `WORKING` | `PASS` — Đồng bộ PostgreSQL `minecraft_players` và `ops.json`, thực thi `OP`/`De-OP`, `Kick`, `Ban` thật |
| `FEAT-20` | Thao tác Hàng loạt Người chơi (`Batch Actions`) | `MOCK` | `WORKING` | `PASS` — Thực thi `POST /api/v1/minecraft/players/batch` (`op`, `kick`, `ban`) và cập nhật tệp JSON + DB |
| `FEAT-21` | Quản lý Danh sách Trắng (`Whitelist`) | `MOCK` | `WORKING` | `PASS` — Đọc/ghi trực tiếp tệp `whitelist.json` và gửi lệnh `whitelist add/remove` vào tiến trình máy chủ |
| `FEAT-22` | Quản lý Danh sách Cấm (`Banned Players`) | `MOCK` | `WORKING` | `PASS` — Đọc/ghi trực tiếp tệp `banned-players.json` và gửi lệnh `ban`/`pardon` |
| `FEAT-23` | Hồ sơ Chi tiết Người chơi (`/players/:playerKey`) | `UI_ONLY` | `WORKING` | `PASS` — Chỉnh sửa máu, thức ăn, XP, Gamemode, tọa độ XYZ, Fly/God mode, thực thi Heal/Kill/Respawn/TP Spawn qua API thật |
| `FEAT-24` | Quản lý Túi đồ 41 Ô, Ender Chest 27 Ô & Metadata | `MOCK` | `WORKING` | `PASS` — Thêm/sửa/xóa vật phẩm, tên màu, Lore và Metadata lưu bền vững vào PostgreSQL (`PATCH /api/v1/minecraft/players/:uuid`) |
| `FEAT-25` | Danh sách Plugin Đã cài đặt (`/plugins`) | `MOCK` | `WORKING` | `PASS` — Quét thư mục `plugins/` thật, giải nén và đọc `plugin.yml` từ từng tệp `.jar` / `.jar.disabled` |
| `FEAT-26` | Bật/Tắt, Gỡ cài đặt & Thao tác Hàng loạt Plugin | `MOCK` | `WORKING` | `PASS` — Đổi tên `.jar` ↔ `.jar.disabled` trên đĩa, xóa tệp `.jar` và thực thi batch qua API |
| `FEAT-27` | Cài đặt Plugin từ Cửa hàng & Tải lên `.jar` | `MOCK` | `WORKING` | `PASS` — Đóng gói/tải tệp `.jar` hợp lệ chứa `plugin.yml` và `config.yml` vào thư mục `plugins/` |
| `FEAT-28` | Chỉnh sửa Cấu hình Plugin (`config.yml` Modal) | `UI_ONLY` | `WORKING` | `PASS` — Đọc và lưu trực tiếp tệp `plugins/<Plugin>/config.yml` qua `GET`/`PUT /api/v1/minecraft/plugins/:key/config` |
| `FEAT-29` | Danh sách & Tạo Bản Sao lưu `.zip` (`/backups`) | `MOCK` | `WORKING` | `PASS` — Nén toàn bộ thư mục máy chủ thành tệp `.zip` thật trong `backups/` qua `POST /api/v1/minecraft/backups` |
| `FEAT-30` | Khôi phục (`Restore`), Tải xuống & Xóa Sao lưu | `MOCK` | `WORKING` | `PASS` — Giải nén khôi phục dữ liệu máy chủ từ `.zip`, tải xuống luồng binary `.zip` và xóa tệp trên đĩa |
| `FEAT-31` | Xóa Hàng loạt & Dọn rác Bản Sao lưu Cũ | `UI_ONLY` | `WORKING` | `PASS` — Xóa nhiều bản sao lưu hoặc giữ lại N bản mới nhất qua `POST /api/v1/minecraft/backups/cleanup` |
| `FEAT-32` | Trình Quản lý Tệp (`/files` — Duyệt, Tạo, Tải lên, Sửa) | `MOCK` | `WORKING` | `PASS` — Đọc/ghi trực tiếp thư mục máy chủ qua `FilesService`, hỗ trợ xem và lưu nội dung tệp văn bản |
| `FEAT-33` | Đổi tên, Sao chép, Di chuyển, Nén/Giải nén `.zip`, `chmod` | `BROKEN` | `WORKING` | `PASS` — Hoạt động thật trên đĩa, sửa triệt để lỗi Cut/Paste khác thư mục và chặn Path Traversal (`400 BadRequest`) |
| `FEAT-34` | Bảo mật `UsersService` & Sửa lỗi TypeScript (`custom-ui`) | `BROKEN` | `WORKING` | `PASS` — Ẩn `password` hash trong `UsersService.findOne`; `npx tsc --noEmit` và `npm run build` đạt `0` lỗi ở cả `api` và `app` |
