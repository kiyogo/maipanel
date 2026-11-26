import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';

// Precompute CRC32 table
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

export function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dateToDos(d: Date): { time: number; date: number } {
  const year = Math.max(1980, d.getFullYear());
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const hours = d.getHours();
  const minutes = d.getMinutes();
  const seconds = Math.floor(d.getSeconds() / 2);

  const time = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const date = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { time, date };
}

export interface ZipEntryInput {
  name: string; // Forward-slash relative path inside zip
  data: Buffer;
  isDirectory?: boolean;
  mtime?: Date;
}

export function buildZipBuffer(entries: ZipEntryInput[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const cleanName = entry.name.replace(/\\/g, '/').replace(/^\/+/, '');
    const normalizedName = entry.isDirectory && !cleanName.endsWith('/') ? `${cleanName}/` : cleanName;
    const nameBuf = Buffer.from(normalizedName, 'utf8');
    const mtime = entry.mtime || new Date();
    const { time, date } = dateToDos(mtime);

    const rawData = entry.isDirectory ? Buffer.alloc(0) : entry.data;
    const crc = entry.isDirectory ? 0 : crc32(rawData);
    const compressed = entry.isDirectory || rawData.length === 0 ? Buffer.alloc(0) : zlib.deflateRawSync(rawData);
    const useDeflate = !entry.isDirectory && rawData.length > 0 && compressed.length < rawData.length;
    const finalData = useDeflate ? compressed : rawData;
    const method = useDeflate ? 8 : 0;

    // Local file header (30 bytes + name)
    const localHeader = Buffer.alloc(30 + nameBuf.length);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(time, 10);
    localHeader.writeUInt16LE(date, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(finalData.length, 18);
    localHeader.writeUInt32LE(rawData.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len
    nameBuf.copy(localHeader, 30);

    localParts.push(localHeader, finalData);

    // Central directory header (46 bytes + name)
    const centralHeader = Buffer.alloc(46 + nameBuf.length);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(time, 12);
    centralHeader.writeUInt16LE(date, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(finalData.length, 20);
    centralHeader.writeUInt32LE(rawData.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra len
    centralHeader.writeUInt16LE(0, 32); // comment len
    centralHeader.writeUInt16LE(0, 34); // disk number
    centralHeader.writeUInt16LE(0, 36); // internal attr
    centralHeader.writeUInt32LE(entry.isDirectory ? 0x10 : 0, 38); // external attr
    centralHeader.writeUInt32LE(offset, 42);
    nameBuf.copy(centralHeader, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + finalData.length;
  }

  const centralSize = centralParts.reduce((acc, b) => acc + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

function collectEntriesRecursive(baseDir: string, relPath: string, entries: ZipEntryInput[], excludeDirs: Set<string>) {
  const fullPath = path.join(baseDir, relPath);
  if (!fs.existsSync(fullPath)) return;
  const stat = fs.lstatSync(fullPath);
  if (stat.isSymbolicLink()) return;

  const zipRel = relPath.replace(/\\/g, '/');
  if (stat.isDirectory()) {
    if (excludeDirs.has(path.basename(fullPath))) return;
    if (zipRel) {
      entries.push({ name: zipRel, data: Buffer.alloc(0), isDirectory: true, mtime: stat.mtime });
    }
    const children = fs.readdirSync(fullPath);
    for (const child of children) {
      const childRel = zipRel ? `${zipRel}/${child}` : child;
      collectEntriesRecursive(baseDir, childRel, entries, excludeDirs);
    }
  } else if (stat.isFile()) {
    const data = fs.readFileSync(fullPath);
    entries.push({ name: zipRel, data, isDirectory: false, mtime: stat.mtime });
  }
}

export function createZipArchive(baseDir: string, relativeTargets: string[], outputZipPath: string, excludeDirNames: string[] = []): void {
  const entries: ZipEntryInput[] = [];
  const excludeSet = new Set(excludeDirNames);
  for (const target of relativeTargets) {
    collectEntriesRecursive(baseDir, target, entries, excludeSet);
  }
  const buf = buildZipBuffer(entries);
  fs.mkdirSync(path.dirname(outputZipPath), { recursive: true });
  fs.writeFileSync(outputZipPath, buf);
}

export function readZipEntries(zipBuffer: Buffer): { name: string; isDirectory: boolean; data: Buffer }[] {
  // Find End of Central Directory (EOCD) signature 0x06054b50 from end
  let eocdOffset = -1;
  const minEocdOffset = Math.max(0, zipBuffer.length - 65557);
  for (let i = zipBuffer.length - 22; i >= minEocdOffset; i--) {
    if (zipBuffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Tệp nén ZIP không hợp lệ (không tìm thấy EOCD)');
  }

  const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
  const centralDirOffset = zipBuffer.readUInt32LE(eocdOffset + 16);
  const result: { name: string; isDirectory: boolean; data: Buffer }[] = [];

  let ptr = centralDirOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (ptr + 46 > zipBuffer.length || zipBuffer.readUInt32LE(ptr) !== 0x02014b50) {
      break;
    }
    const method = zipBuffer.readUInt16LE(ptr + 10);
    const compressedSize = zipBuffer.readUInt32LE(ptr + 20);
    const nameLen = zipBuffer.readUInt16LE(ptr + 28);
    const extraLen = zipBuffer.readUInt16LE(ptr + 30);
    const commentLen = zipBuffer.readUInt16LE(ptr + 32);
    const localHeaderOffset = zipBuffer.readUInt32LE(ptr + 42);
    const name = zipBuffer.subarray(ptr + 46, ptr + 46 + nameLen).toString('utf8');

    const localNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compData = zipBuffer.subarray(dataStart, dataStart + compressedSize);

    const isDirectory = name.endsWith('/');
    let data: Buffer = Buffer.alloc(0);
    if (!isDirectory && compressedSize > 0) {
      if (method === 0) {
        data = Buffer.from(compData);
      } else if (method === 8) {
        data = zlib.inflateRawSync(compData);
      } else {
        throw new Error(`Phương thức nén không hỗ trợ: ${method}`);
      }
    }

    result.push({ name, isDirectory, data });
    ptr += 46 + nameLen + extraLen + commentLen;
  }

  return result;
}

export function extractZipArchive(zipPath: string, targetDir: string): string[] {
  const zipBuffer = fs.readFileSync(zipPath);
  const entries = readZipEntries(zipBuffer);
  const resolvedTarget = path.resolve(targetDir);
  const extracted: string[] = [];

  for (const entry of entries) {
    const cleanEntryName = entry.name.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!cleanEntryName) continue;

    const destPath = path.resolve(resolvedTarget, cleanEntryName);
    if (destPath !== resolvedTarget && !destPath.startsWith(resolvedTarget + path.sep)) {
      throw new Error(`Phát hiện đường dẫn không an toàn trong tệp ZIP: ${entry.name}`);
    }

    if (entry.isDirectory) {
      fs.mkdirSync(destPath, { recursive: true });
    } else {
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.writeFileSync(destPath, entry.data);
      extracted.push(cleanEntryName);
    }
  }

  return extracted;
}
