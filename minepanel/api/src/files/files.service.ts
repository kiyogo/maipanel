import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as path from 'path';
import { createZipArchive, extractZipArchive } from '../common/zip.util';
import { LogsService } from '../logs/logs.service';

export interface FileItemDto {
  key: string;
  name: string;
  type: 'dir' | 'file';
  size: string;
  sizeBytes: number;
  modified: string;
  owner: string;
  group: string;
  permission: string;
  mime: string;
}

@Injectable()
export class FilesService {
  private readonly serverRoot: string;
  private readonly metaStorePath: string;

  constructor(
    private readonly config: ConfigService,
    private readonly logsService: LogsService,
  ) {
    const rawDir = this.config.get<string>(
      'MINECRAFT_SERVER_DIR',
      path.resolve(process.cwd(), 'data', 'minecraft-server'),
    );
    fs.mkdirSync(rawDir, { recursive: true });
    this.serverRoot = fs.realpathSync(rawDir);
    this.metaStorePath = path.join(this.serverRoot, '.minepanel-fs-meta.json');
  }

  getServerRoot(): string {
    return this.serverRoot;
  }

  private loadMetaStore(): Record<string, { owner?: string; group?: string; permission?: string }> {
    try {
      if (fs.existsSync(this.metaStorePath)) {
        return JSON.parse(fs.readFileSync(this.metaStorePath, 'utf8'));
      }
    } catch {}
    return {};
  }

  private saveMetaStore(data: Record<string, { owner?: string; group?: string; permission?: string }>): void {
    try {
      fs.writeFileSync(this.metaStorePath, JSON.stringify(data, null, 2), 'utf8');
    } catch {}
  }

  /**
   * Safely resolves a relative virtual path (e.g. '/plugins/Essentials') inside serverRoot.
   * Rejects any path traversal or symlink escape outside serverRoot.
   */
  resolveSafePath(virtualPath: string, childName?: string): string {
    if (!virtualPath) virtualPath = '/';
    if (virtualPath.includes('\0') || (childName && childName.includes('\0'))) {
      throw new BadRequestException('Đường dẫn chứa ký tự không hợp lệ');
    }

    // Disallow '..' segments explicitly
    const rawSegments = virtualPath.replace(/\\/g, '/').split('/').filter(Boolean);
    if (rawSegments.some((seg) => seg === '..' || seg === '.')) {
      throw new BadRequestException('Đường dẫn không hợp lệ (Path Traversal bị chặn)');
    }

    if (childName !== undefined) {
      const cleanChild = childName.trim();
      if (!cleanChild || cleanChild === '.' || cleanChild === '..' || cleanChild.includes('/') || cleanChild.includes('\\')) {
        throw new BadRequestException('Tên tệp hoặc thư mục không hợp lệ');
      }
      rawSegments.push(cleanChild);
    }

    const candidate = path.resolve(this.serverRoot, ...rawSegments);
    if (candidate !== this.serverRoot && !candidate.startsWith(this.serverRoot + path.sep)) {
      throw new BadRequestException('Truy cập ngoài phạm vi thư mục máy chủ bị từ chối');
    }

    // Check symlink escape for existing paths or parent directory
    const checkTarget = fs.existsSync(candidate) ? candidate : path.dirname(candidate);
    if (fs.existsSync(checkTarget)) {
      const realTarget = fs.realpathSync(checkTarget);
      if (realTarget !== this.serverRoot && !realTarget.startsWith(this.serverRoot + path.sep)) {
        throw new BadRequestException('Liên kết tượng trưng (symlink) ngoài phạm vi bị từ chối');
      }
    }

    return candidate;
  }

  formatBytes(bytes: number): string {
    if (bytes === 0) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    const kb = bytes / 1024;
    if (kb < 1024) return `${kb.toFixed(1)} KB`;
    const mb = kb / 1024;
    if (mb < 1024) return `${mb.toFixed(1)} MB`;
    const gb = mb / 1024;
    return `${gb.toFixed(2)} GB`;
  }

  formatDate(d: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  private getDirectorySize(dirPath: string, depth = 0): number {
    if (depth > 3) return 0;
    let total = 0;
    try {
      const entries = fs.readdirSync(dirPath, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name.startsWith('.minepanel')) continue;
        const full = path.join(dirPath, entry.name);
        if (entry.isSymbolicLink()) continue;
        if (entry.isFile()) {
          total += fs.statSync(full).size;
        } else if (entry.isDirectory()) {
          total += this.getDirectorySize(full, depth + 1);
        }
      }
    } catch {}
    return total;
  }

  private detectMime(name: string, isDir: boolean): string {
    if (isDir) return 'inode/directory';
    const ext = path.extname(name).toLowerCase();
    const map: Record<string, string> = {
      '.properties': 'text/plain',
      '.txt': 'text/plain',
      '.log': 'text/plain',
      '.yml': 'text/yaml',
      '.yaml': 'text/yaml',
      '.json': 'application/json',
      '.jar': 'application/java-archive',
      '.zip': 'application/zip',
      '.gz': 'application/gzip',
      '.dat': 'application/octet-stream',
      '.lock': 'text/plain',
      '.sh': 'application/x-sh',
      '.js': 'application/javascript',
      '.css': 'text/css',
      '.html': 'text/html',
    };
    return map[ext] || 'application/octet-stream';
  }

  listDirectory(virtualPath = '/'): FileItemDto[] {
    const targetDir = this.resolveSafePath(virtualPath);
    if (!fs.existsSync(targetDir)) {
      throw new NotFoundException(`Thư mục không tồn tại: ${virtualPath}`);
    }
    const stat = fs.statSync(targetDir);
    if (!stat.isDirectory()) {
      throw new BadRequestException(`Đường dẫn không phải là thư mục: ${virtualPath}`);
    }

    const metaStore = this.loadMetaStore();
    const entries = fs.readdirSync(targetDir, { withFileTypes: true });
    const items: FileItemDto[] = [];

    const normalizedVirtual = virtualPath === '/' ? '' : '/' + virtualPath.replace(/\\/g, '/').split('/').filter(Boolean).join('/');

    for (const entry of entries) {
      if (entry.name.startsWith('.minepanel')) continue;
      const fullPath = path.join(targetDir, entry.name);
      let itemStat: fs.Stats;
      try {
        itemStat = fs.statSync(fullPath);
      } catch {
        continue;
      }

      const isDir = itemStat.isDirectory();
      const itemKey = `${normalizedVirtual}/${entry.name}`;
      const sizeBytes = isDir ? this.getDirectorySize(fullPath) : itemStat.size;
      const modeOctal = (itemStat.mode & 0o777).toString(8).padStart(3, '0');
      const customMeta = metaStore[itemKey] || {};

      items.push({
        key: itemKey,
        name: entry.name,
        type: isDir ? 'dir' : 'file',
        size: this.formatBytes(sizeBytes),
        sizeBytes,
        modified: this.formatDate(itemStat.mtime),
        owner: customMeta.owner || 'minepanel',
        group: customMeta.group || 'minepanel',
        permission: customMeta.permission || (modeOctal === '000' ? (isDir ? '755' : '644') : modeOctal),
        mime: this.detectMime(entry.name, isDir),
      });
    }

    // Sort directories first, then alphabetically by name
    items.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    return items;
  }

  createItem(virtualPath: string, name: string, type: 'file' | 'dir', content = ''): FileItemDto {
    const targetPath = this.resolveSafePath(virtualPath, name);
    if (fs.existsSync(targetPath)) {
      throw new BadRequestException(`Tệp hoặc thư mục "${name}" đã tồn tại`);
    }

    if (type === 'dir') {
      fs.mkdirSync(targetPath, { recursive: true });
    } else {
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.writeFileSync(targetPath, content, 'utf8');
    }

    this.logsService.write('INFO', 'files', `Đã tạo ${type === 'dir' ? 'thư mục' : 'tệp'} ${name} tại ${virtualPath}`);
    const list = this.listDirectory(virtualPath);
    return list.find((i) => i.name === name)!;
  }

  uploadFile(virtualPath: string, name: string, contentBase64: string): FileItemDto {
    const targetPath = this.resolveSafePath(virtualPath, name);
    const buffer = Buffer.from(contentBase64, 'base64');
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, buffer);

    this.logsService.write('INFO', 'files', `Đã tải lên tệp ${name} (${this.formatBytes(buffer.length)}) tại ${virtualPath}`);
    const list = this.listDirectory(virtualPath);
    return list.find((i) => i.name === name)!;
  }

  readFileContent(virtualFilePath: string): { path: string; name: string; content: string; size: number; modified: string } {
    const targetPath = this.resolveSafePath(virtualFilePath);
    if (!fs.existsSync(targetPath)) {
      throw new NotFoundException(`Tệp không tồn tại: ${virtualFilePath}`);
    }
    const stat = fs.statSync(targetPath);
    if (stat.isDirectory()) {
      throw new BadRequestException('Không thể đọc nội dung văn bản của thư mục');
    }
    if (stat.size > 5 * 1024 * 1024) {
      throw new BadRequestException('Tệp quá lớn để mở trong trình soạn thảo văn bản (> 5MB)');
    }

    const content = fs.readFileSync(targetPath, 'utf8');
    return {
      path: virtualFilePath,
      name: path.basename(targetPath),
      content,
      size: stat.size,
      modified: this.formatDate(stat.mtime),
    };
  }

  writeFileContent(virtualFilePath: string, content: string): { path: string; name: string; size: number; modified: string } {
    const targetPath = this.resolveSafePath(virtualFilePath);
    if (fs.existsSync(targetPath) && fs.statSync(targetPath).isDirectory()) {
      throw new BadRequestException('Không thể ghi đè nội dung văn bản lên thư mục');
    }
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, content ?? '', 'utf8');
    const stat = fs.statSync(targetPath);

    this.logsService.write('INFO', 'files', `Đã cập nhật nội dung tệp ${virtualFilePath}`);
    return {
      path: virtualFilePath,
      name: path.basename(targetPath),
      size: stat.size,
      modified: this.formatDate(stat.mtime),
    };
  }

  renameItem(virtualPath: string, oldName: string, newName: string): FileItemDto {
    const srcPath = this.resolveSafePath(virtualPath, oldName);
    const destPath = this.resolveSafePath(virtualPath, newName);
    if (!fs.existsSync(srcPath)) {
      throw new NotFoundException(`Không tìm thấy "${oldName}"`);
    }
    if (fs.existsSync(destPath) && srcPath !== destPath) {
      throw new BadRequestException(`Tên mới "${newName}" đã tồn tại`);
    }

    fs.renameSync(srcPath, destPath);
    this.logsService.write('INFO', 'files', `Đã đổi tên "${oldName}" thành "${newName}" tại ${virtualPath}`);
    const list = this.listDirectory(virtualPath);
    return list.find((i) => i.name === newName)!;
  }

  deleteItems(virtualPath: string, names: string[]): { deleted: number } {
    if (!Array.isArray(names) || names.length === 0) {
      throw new BadRequestException('Danh sách xóa trống');
    }
    let deleted = 0;
    for (const name of names) {
      const targetPath = this.resolveSafePath(virtualPath, name);
      if (targetPath === this.serverRoot) {
        throw new BadRequestException('Không thể xóa thư mục gốc');
      }
      if (fs.existsSync(targetPath)) {
        fs.rmSync(targetPath, { recursive: true, force: true });
        deleted++;
      }
    }
    this.logsService.write('INFO', 'files', `Đã xóa ${deleted} mục tại ${virtualPath}`);
    return { deleted };
  }

  copyItems(sourceDir: string, targetDir: string, names: string[]): { copied: number } {
    if (!Array.isArray(names) || names.length === 0) {
      throw new BadRequestException('Danh sách sao chép trống');
    }
    let copied = 0;
    for (const name of names) {
      const srcPath = this.resolveSafePath(sourceDir, name);
      if (!fs.existsSync(srcPath)) continue;

      let destName = name;
      let destPath = this.resolveSafePath(targetDir, destName);
      if (srcPath === destPath || fs.existsSync(destPath)) {
        const ext = path.extname(name);
        const base = path.basename(name, ext);
        let counter = 1;
        while (fs.existsSync(destPath)) {
          destName = `${base}_copy${counter > 1 ? counter : ''}${ext}`;
          destPath = this.resolveSafePath(targetDir, destName);
          counter++;
        }
      }

      fs.cpSync(srcPath, destPath, { recursive: true });
      copied++;
    }
    this.logsService.write('INFO', 'files', `Đã sao chép ${copied} mục từ ${sourceDir} sang ${targetDir}`);
    return { copied };
  }

  moveItems(sourceDir: string, targetDir: string, names: string[]): { moved: number } {
    if (!Array.isArray(names) || names.length === 0) {
      throw new BadRequestException('Danh sách di chuyển trống');
    }
    let moved = 0;
    for (const name of names) {
      const srcPath = this.resolveSafePath(sourceDir, name);
      if (!fs.existsSync(srcPath)) continue;
      const destPath = this.resolveSafePath(targetDir, name);
      if (srcPath === destPath) continue;

      if (fs.existsSync(destPath)) {
        fs.rmSync(destPath, { recursive: true, force: true });
      }
      try {
        fs.renameSync(srcPath, destPath);
      } catch {
        fs.cpSync(srcPath, destPath, { recursive: true });
        fs.rmSync(srcPath, { recursive: true, force: true });
      }
      moved++;
    }
    this.logsService.write('INFO', 'files', `Đã di chuyển ${moved} mục từ ${sourceDir} sang ${targetDir}`);
    return { moved };
  }

  compressItems(virtualPath: string, names: string[], archiveName?: string): FileItemDto {
    if (!Array.isArray(names) || names.length === 0) {
      throw new BadRequestException('Vui lòng chọn ít nhất một mục để nén');
    }
    const baseDir = this.resolveSafePath(virtualPath);
    for (const name of names) {
      const check = this.resolveSafePath(virtualPath, name);
      if (!fs.existsSync(check)) {
        throw new NotFoundException(`Mục "${name}" không tồn tại`);
      }
    }

    let zipFileName = archiveName?.trim() || (names.length === 1 ? `${names[0]}.zip` : `archive-${Date.now()}.zip`);
    if (!zipFileName.toLowerCase().endsWith('.zip')) {
      zipFileName += '.zip';
    }
    const outputZipPath = this.resolveSafePath(virtualPath, zipFileName);
    createZipArchive(baseDir, names, outputZipPath);

    this.logsService.write('INFO', 'files', `Đã nén ${names.length} mục thành ${zipFileName} tại ${virtualPath}`);
    const list = this.listDirectory(virtualPath);
    return list.find((i) => i.name === zipFileName)!;
  }

  extractArchive(virtualPath: string, name: string): { extractedCount: number } {
    const zipPath = this.resolveSafePath(virtualPath, name);
    if (!fs.existsSync(zipPath)) {
      throw new NotFoundException(`Không tìm thấy tệp nén "${name}"`);
    }
    const targetDir = this.resolveSafePath(virtualPath);
    const extracted = extractZipArchive(zipPath, targetDir);

    this.logsService.write('INFO', 'files', `Đã giải nén ${name} (${extracted.length} tệp) tại ${virtualPath}`);
    return { extractedCount: extracted.length };
  }

  updatePermissions(
    virtualPath: string,
    name: string,
    permission: string,
    owner?: string,
    group?: string,
  ): FileItemDto {
    const targetPath = this.resolveSafePath(virtualPath, name);
    if (!fs.existsSync(targetPath)) {
      throw new NotFoundException(`Không tìm thấy "${name}"`);
    }

    const cleanPerm = (permission || '').trim();
    if (!/^[0-7]{3,4}$/.test(cleanPerm)) {
      throw new BadRequestException('Mã phân quyền không hợp lệ (ví dụ hợp lệ: 755, 644)');
    }

    try {
      fs.chmodSync(targetPath, parseInt(cleanPerm, 8));
    } catch {}

    const normalizedVirtual = virtualPath === '/' ? '' : '/' + virtualPath.replace(/\\/g, '/').split('/').filter(Boolean).join('/');
    const itemKey = `${normalizedVirtual}/${name}`;
    const metaStore = this.loadMetaStore();
    metaStore[itemKey] = {
      permission: cleanPerm,
      owner: owner?.trim() || metaStore[itemKey]?.owner || 'minepanel',
      group: group?.trim() || metaStore[itemKey]?.group || 'minepanel',
    };
    this.saveMetaStore(metaStore);

    this.logsService.write('INFO', 'files', `Đã cập nhật phân quyền ${name} thành ${cleanPerm}`);
    const list = this.listDirectory(virtualPath);
    return list.find((i) => i.name === name)!;
  }

  getDownloadFileInfo(virtualFilePath: string): { fullPath: string; filename: string; size: number } {
    const targetPath = this.resolveSafePath(virtualFilePath);
    if (!fs.existsSync(targetPath)) {
      throw new NotFoundException(`Tệp không tồn tại: ${virtualFilePath}`);
    }
    const stat = fs.statSync(targetPath);
    if (stat.isDirectory()) {
      throw new BadRequestException('Không thể tải xuống trực tiếp thư mục, vui lòng nén (.zip) trước');
    }
    return {
      fullPath: targetPath,
      filename: path.basename(targetPath),
      size: stat.size,
    };
  }
}
