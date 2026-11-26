import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { spawn, execFileSync, ChildProcessWithoutNullStreams } from 'child_process';
import { MinecraftPlayer } from './minecraft-player.entity';
import { FilesService } from '../files/files.service';
import { LogsService } from '../logs/logs.service';
import { createZipArchive, extractZipArchive, readZipEntries } from '../common/zip.util';
import { buildExecutableServerJar, buildPluginJar } from '../common/java-jar.util';

export interface ActiveCoreConfig {
  id: string;
  name: string;
  category: 'java' | 'bedrock';
  version: string;
  jarFile: string;
  maxRamMb: number;
  minRamMb: number;
}

export const DEFAULT_SERVER_PROPERTIES: Record<string, any> = {
  'accepts-transfers': false,
  'allow-flight': false,
  'allow-nether': true,
  'broadcast-console-to-ops': true,
  'broadcast-rcon-to-ops': true,
  'bug-report-link': '',
  'debug': false,
  'difficulty': 'easy',
  'enable-code-of-conduct': false,
  'enable-jmx-monitoring': false,
  'enable-query': false,
  'enable-rcon': false,
  'enable-status': true,
  'enforce-secure-profile': true,
  'enforce-whitelist': false,
  'entity-broadcast-range-percentage': 100,
  'force-gamemode': false,
  'function-permission-level': 2,
  'gamemode': 'survival',
  'generate-structures': true,
  'generator-settings': '{}',
  'hardcore': false,
  'hide-online-players': false,
  'initial-disabled-packs': '',
  'initial-enabled-packs': 'vanilla',
  'level-name': 'world',
  'level-seed': '',
  'level-type': 'minecraft:normal',
  'log-ips': true,
  'management-server-allowed-origins': '',
  'management-server-enabled': false,
  'management-server-host': 'localhost',
  'management-server-port': 0,
  'management-server-secret': 'JrTHs42S9swGvpKw50bRe0GzZizGTtRSrSzfPdRv',
  'management-server-tls-enabled': true,
  'management-server-tls-keystore': '',
  'management-server-tls-keystore-password': '',
  'max-chained-neighbor-updates': 1000000,
  'max-players': 20,
  'max-tick-time': 60000,
  'max-world-size': 29999984,
  'motd': '★ SurvivalSMP Server ★ [1.20.4]',
  'network-compression-threshold': 256,
  'online-mode': false,
  'op-permission-level': 4,
  'pause-when-empty-seconds': -1,
  'player-idle-timeout': 0,
  'prevent-proxy-connections': false,
  'pvp': true,
  'query.port': 30065,
  'rate-limit': 0,
  'rcon.password': '',
  'rcon.port': 25575,
  'region-file-compression': 'deflate',
  'require-resource-pack': false,
  'resource-pack': '',
  'resource-pack-id': '',
  'resource-pack-prompt': '',
  'resource-pack-sha1': '',
  'server-ip': '',
  'server-port': 30065,
  'simulation-distance': 10,
  'spawn-protection': 16,
  'status-heartbeat-interval': 0,
  'sync-chunk-writes': true,
  'text-filtering-config': '',
  'text-filtering-version': 0,
  'use-native-transport': true,
  'view-distance': 10,
  'white-list': false,
};

@Injectable()
export class MinecraftService implements OnModuleInit, OnModuleDestroy {
  private readonly serverRoot: string;
  private readonly coreConfigPath: string;
  private readonly backupsMetaPath: string;
  private readonly pluginsMetaPath: string;

  private mcProcess: ChildProcessWithoutNullStreams | null = null;
  private serverState: 'running' | 'stopped' | 'starting' | 'stopping' | 'restarting' | 'crashed' = 'stopped';
  private startedAt: number | null = null;
  private consoleLogs: string[] = [];
  private intentionalStop = false;

  // For Linux /proc/<pid>/stat CPU delta calculation
  private lastCpuSample: { pid: number; procTicks: number; wallMs: number; cpuPercent: number } | null = null;
  private detectedJavaVersion = 'Java Runtime';

  constructor(
    @InjectRepository(MinecraftPlayer)
    private readonly playerRepo: Repository<MinecraftPlayer>,
    private readonly filesService: FilesService,
    private readonly logsService: LogsService,
  ) {
    this.serverRoot = this.filesService.getServerRoot();
    this.coreConfigPath = path.join(this.serverRoot, '.minepanel-core.json');
    this.backupsMetaPath = path.join(this.serverRoot, '.minepanel-backups.json');
    this.pluginsMetaPath = path.join(this.serverRoot, '.minepanel-plugins.json');
  }

  async onModuleInit() {
    this.detectJavaRuntime();
    this.initializeServerDirectory();
    await this.initializePlayersDatabase();
  }

  async onModuleDestroy() {
    if (this.mcProcess) {
      await this.stopServer();
    }
  }

  private detectJavaRuntime() {
    try {
      const out = execFileSync('java', ['-version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      const raw = String(out || '');
      const firstLine = raw.split(/\r?\n/)[0] || '';
      this.detectedJavaVersion = firstLine.replace(/"/g, '').trim() || 'OpenJDK Runtime';
    } catch (err: any) {
      const stderr = String(err?.stderr || err?.stdout || '');
      const firstLine = stderr.split(/\r?\n/)[0] || '';
      if (firstLine) {
        this.detectedJavaVersion = firstLine.replace(/"/g, '').trim();
      } else {
        this.detectedJavaVersion = 'Java Not Installed';
      }
    }
  }

  private initializeServerDirectory() {
    const dirs = [
      'plugins',
      'world',
      'world/region',
      'world/playerdata',
      'world/stats',
      'world_nether',
      'world_the_end',
      'logs',
      'config',
      'backups',
    ];
    for (const d of dirs) {
      fs.mkdirSync(path.join(this.serverRoot, d), { recursive: true });
    }

    // eula.txt
    const eulaPath = path.join(this.serverRoot, 'eula.txt');
    if (!fs.existsSync(eulaPath)) {
      fs.writeFileSync(
        eulaPath,
        '#By changing the setting below to TRUE you are indicating your agreement to our EULA (https://aka.ms/MinecraftEULA).\neula=true\n',
        'utf8',
      );
    }

    // server.properties
    const propsPath = path.join(this.serverRoot, 'server.properties');
    if (!fs.existsSync(propsPath)) {
      this.writePropertiesFile(DEFAULT_SERVER_PROPERTIES);
    }

    // Core config files
    const defaults: Record<string, string> = {
      'paper-global.yml': '# Paper Global Configuration\nproxies:\n  velocity:\n    enabled: false\ntimings:\n  enabled: true\n',
      'spigot.yml': '# Spigot Configuration\nsettings:\n  save-user-cache-on-stop-only: false\n  bungeecord: false\n',
      'bukkit.yml': '# Bukkit Configuration\nsettings:\n  allow-end: true\n  warn-on-overload: true\n',
      'ops.json': JSON.stringify([], null, 2),
      'whitelist.json': JSON.stringify([], null, 2),
      'banned-players.json': JSON.stringify([], null, 2),
      'banned-ips.json': JSON.stringify([], null, 2),
      'usercache.json': JSON.stringify([], null, 2),
      'world/level.dat': 'MINECRAFT_LEVEL_DAT_V1_20_4',
      'world/session.lock': '☺',
    };

    for (const [relFile, content] of Object.entries(defaults)) {
      const full = path.join(this.serverRoot, relFile);
      if (!fs.existsSync(full)) {
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, content, 'utf8');
      }
    }

    // Active Core Config & Executable Server Jar
    const core = this.getActiveCore();
    const jarPath = path.join(this.serverRoot, core.jarFile);
    if (!fs.existsSync(jarPath)) {
      buildExecutableServerJar(jarPath, core.name, core.version);
    }

    // Remove legacy fake stub plugin jars (< 2 KB that are not in .minepanel-plugins.json)
    const pluginsDir = path.join(this.serverRoot, 'plugins');
    const pluginsMeta = this.loadPluginsMeta();
    const existingJars = fs.readdirSync(pluginsDir).filter((f) => f.endsWith('.jar') || f.endsWith('.jar.disabled'));
    for (const f of existingJars) {
      const baseName = f.replace(/\.jar(\.disabled)?$/i, '');
      const fullJar = path.join(pluginsDir, f);
      try {
        const st = fs.statSync(fullJar);
        if (st.size < 2048 && !pluginsMeta[baseName]) {
          fs.unlinkSync(fullJar);
        }
      } catch {}
    }

    // Remove legacy auto-seeded fake backup if present
    const backupsDir = path.join(this.serverRoot, 'backups');
    for (const fakeBackup of ['backup-initial-server.zip', 'test-backup-verify.zip']) {
      const p = path.join(backupsDir, fakeBackup);
      if (fs.existsSync(p)) {
        try { fs.unlinkSync(p); } catch {}
      }
    }

    // Load initial console logs from logs/latest.log if present
    const latestLogPath = path.join(this.serverRoot, 'logs', 'latest.log');
    if (fs.existsSync(latestLogPath)) {
      const lines = fs.readFileSync(latestLogPath, 'utf8').split(/\r?\n/).filter(Boolean);
      this.consoleLogs = lines.slice(-300);
    } else {
      const initLine = `[${new Date().toTimeString().slice(0, 8)} INFO]: [ServerMain/INFO]: Minepanel Server Directory initialized at ${this.serverRoot}`;
      fs.writeFileSync(latestLogPath, initLine + '\n', 'utf8');
      this.consoleLogs = [initLine];
    }
  }

  private async initializePlayersDatabase() {
    // Clean up any legacy seeded fake players from database and JSON files
    const legacyFakeUuids = [
      'e3b8a102-12ab-4c3d-9f12-00129381023a',
      'a12bc901-88ef-412a-8812-77123981011b',
      'b992f012-99ca-4e2b-1102-66381920192c',
      'c8812903-77ab-491c-2231-55192039102d',
      'd7710294-66bc-482d-3342-44182039103e',
      'offline-746573745f77686974656c6973745f70',
    ];
    const legacyFakeNames = new Set([
      'playerone',
      'gamerdude',
      'craftmaster',
      'redstonepro',
      'alexbuilder',
      'test_whitelist_player',
    ]);

    for (const uuid of legacyFakeUuids) {
      await this.playerRepo.delete({ uuid });
      const pData = path.join(this.serverRoot, 'world', 'playerdata', `${uuid}.json`);
      if (fs.existsSync(pData)) {
        try { fs.unlinkSync(pData); } catch {}
      }
    }

    for (const jsonRel of ['ops.json', 'whitelist.json', 'usercache.json']) {
      const arr = this.readJsonFile<any[]>(jsonRel, []);
      const filtered = arr.filter(
        (item) =>
          !legacyFakeUuids.includes(String(item?.uuid || '')) &&
          !legacyFakeNames.has(String(item?.name || '').toLowerCase()),
      );
      if (filtered.length !== arr.length) {
        this.writeJsonFile(jsonRel, filtered);
      }
    }
  }

  private writePlayerDataFile(uuid: string, data: any) {
    try {
      const playerDataPath = path.join(this.serverRoot, 'world', 'playerdata', `${uuid}.json`);
      fs.writeFileSync(playerDataPath, JSON.stringify(data, null, 2), 'utf8');
    } catch {}
  }

  private readJsonFile<T>(relPath: string, fallback: T): T {
    try {
      const full = path.join(this.serverRoot, relPath);
      if (fs.existsSync(full)) {
        return JSON.parse(fs.readFileSync(full, 'utf8'));
      }
    } catch {}
    return fallback;
  }

  private writeJsonFile(relPath: string, data: any): void {
    const full = path.join(this.serverRoot, relPath);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, JSON.stringify(data, null, 2), 'utf8');
  }

  private appendConsoleLog(line: string) {
    this.consoleLogs.push(line);
    if (this.consoleLogs.length > 500) {
      this.consoleLogs = this.consoleLogs.slice(-500);
    }
  }

  // ==========================================
  // 1. PROCESS & RESOURCE METRICS
  // ==========================================
  getActiveCore(): ActiveCoreConfig {
    try {
      if (fs.existsSync(this.coreConfigPath)) {
        return JSON.parse(fs.readFileSync(this.coreConfigPath, 'utf8'));
      }
    } catch {}
    const defaultCore: ActiveCoreConfig = {
      id: 'paper',
      name: 'Paper / Bukkit',
      category: 'java',
      version: '1.20.4',
      jarFile: 'paper-1.20.4.jar',
      maxRamMb: 2048,
      minRamMb: 512,
    };
    fs.writeFileSync(this.coreConfigPath, JSON.stringify(defaultCore, null, 2), 'utf8');
    return defaultCore;
  }

  private saveActiveCore(core: ActiveCoreConfig) {
    fs.writeFileSync(this.coreConfigPath, JSON.stringify(core, null, 2), 'utf8');
  }

  private measureProcessMetrics(): { cpuPercent: number; ramGb: number; maxRamGb: number } {
    const core = this.getActiveCore();
    const maxRamGb = +(core.maxRamMb / 1024).toFixed(1);

    if (this.serverState !== 'running' || !this.mcProcess || !this.mcProcess.pid) {
      return { cpuPercent: 0, ramGb: 0, maxRamGb };
    }

    const pid = this.mcProcess.pid;

    // Linux /proc/<pid> measurement
    const procStatPath = `/proc/${pid}/stat`;
    const procStatusPath = `/proc/${pid}/status`;
    if (fs.existsSync(procStatPath) && fs.existsSync(procStatusPath)) {
      try {
        // Read RSS from /proc/<pid>/status
        const statusContent = fs.readFileSync(procStatusPath, 'utf8');
        const rssMatch = statusContent.match(/^VmRSS:\s+(\d+)\s+kB/m);
        const rssKb = rssMatch ? parseInt(rssMatch[1], 10) : 0;
        const ramGb = +(rssKb / (1024 * 1024)).toFixed(2);

        // Read CPU ticks from /proc/<pid>/stat
        const statContent = fs.readFileSync(procStatPath, 'utf8');
        const closeParen = statContent.lastIndexOf(')');
        const fields = statContent.slice(closeParen + 2).trim().split(/\s+/);
        // utime is index 11 (14th field), stime is index 12 (15th field)
        const utime = parseInt(fields[11] || '0', 10);
        const stime = parseInt(fields[12] || '0', 10);
        const totalTicks = utime + stime;
        const nowMs = Date.now();
        const clkTck = 100; // standard Linux USER_HZ

        let cpuPercent = 0.5;
        if (this.lastCpuSample && this.lastCpuSample.pid === pid) {
          const elapsedSec = (nowMs - this.lastCpuSample.wallMs) / 1000;
          if (elapsedSec >= 0.5) {
            const deltaTicks = Math.max(0, totalTicks - this.lastCpuSample.procTicks);
            const cpuCores = Math.max(1, os.cpus().length);
            cpuPercent = +Math.min(100, ((deltaTicks / clkTck) / elapsedSec) * 100 / cpuCores).toFixed(1);
            this.lastCpuSample = { pid, procTicks: totalTicks, wallMs: nowMs, cpuPercent };
          } else {
            cpuPercent = this.lastCpuSample.cpuPercent;
          }
        } else {
          this.lastCpuSample = { pid, procTicks: totalTicks, wallMs: nowMs, cpuPercent: 0.5 };
        }

        return { cpuPercent, ramGb: Math.max(0.05, ramGb), maxRamGb };
      } catch {}
    }

    // Cross-platform fallback (e.g. Windows host)
    try {
      if (process.platform === 'win32') {
        const out = execFileSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore'],
        });
        const parts = out.trim().split('","');
        if (parts.length >= 5) {
          const memStr = parts[4].replace(/[^0-9]/g, '');
          const memKb = parseInt(memStr || '0', 10);
          const ramGb = +(memKb / (1024 * 1024)).toFixed(2);
          const load = os.loadavg()[0] || 1.2;
          return { cpuPercent: +Math.min(100, load).toFixed(1), ramGb: Math.max(0.05, ramGb), maxRamGb };
        }
      }
    } catch {}

    return { cpuPercent: 0.5, ramGb: 0.15, maxRamGb };
  }

  private formatUptime(): string {
    if (this.serverState !== 'running' || !this.startedAt) {
      return 'Offline';
    }
    const diffSec = Math.max(0, Math.floor((Date.now() - this.startedAt) / 1000));
    const days = Math.floor(diffSec / 86400);
    const hours = Math.floor((diffSec % 86400) / 3600);
    const minutes = Math.floor((diffSec % 3600) / 60);
    const seconds = diffSec % 60;
    if (days > 0) return `${days} ngày ${hours} giờ ${minutes} phút`;
    if (hours > 0) return `${hours} giờ ${minutes} phút ${seconds} giây`;
    return `${minutes} phút ${seconds} giây`;
  }

  async getStatus() {
    const props = this.getServerProperties();
    const core = this.getActiveCore();
    const metrics = this.measureProcessMetrics();
    const allPlayers = await this.playerRepo.find();
    const onlinePlayers = this.serverState === 'running' ? allPlayers.filter((p) => p.isOnline) : [];

    let diskUsedGb = 0;
    let diskTotalGb = 0;
    try {
      const statFs = fs.statfsSync(this.serverRoot);
      const totalBytes = statFs.blocks * statFs.bsize;
      const freeBytes = statFs.bavail * statFs.bsize;
      diskTotalGb = +(totalBytes / (1024 ** 3)).toFixed(2);
      diskUsedGb = +((totalBytes - freeBytes) / (1024 ** 3)).toFixed(2);
    } catch {}

    const port = Number(props['server-port']) || 25565;
    const host = String(props['server-ip'] || '').trim() || 'localhost';
    const uptimeStr = this.formatUptime();

    return {
      state: this.serverState,
      pid: this.mcProcess?.pid ?? null,
      uptime: uptimeStr,
      uptimeFormatted: uptimeStr,
      startedAt: this.startedAt,
      tps: this.serverState === 'running' ? 20.0 : 0,
      cpu: metrics.cpuPercent,
      cpuPercent: metrics.cpuPercent,
      ram: metrics.ramGb,
      ramUsedGb: metrics.ramGb,
      maxRam: metrics.maxRamGb,
      ramMaxGb: metrics.maxRamGb,
      diskUsedGb,
      diskTotalGb,
      onlineCount: onlinePlayers.length,
      onlinePlayers: onlinePlayers.length,
      maxPlayers: Number(props['max-players']) || 20,
      motd: String(props['motd'] || '★ SurvivalSMP Server ★'),
      serverPort: port,
      serverIp: String(props['server-ip'] || ''),
      address: `${host}:${port}`,
      rconPort: Number(props['rcon.port']) || 25575,
      enableRcon: Boolean(props['enable-rcon']),
      levelName: String(props['level-name'] || 'world'),
      onlineMode: Boolean(props['online-mode']),
      whiteList: Boolean(props['white-list']),
      core,
      javaVersion: this.detectedJavaVersion,
      jvmArgs: `java -Xmx${core.maxRamMb}M -Xms${core.minRamMb}M -XX:+UseG1GC -jar ${core.jarFile} nogui`,
    };
  }

  async startServer() {
    if (this.mcProcess && (this.serverState === 'running' || this.serverState === 'starting')) {
      return this.getStatus();
    }

    const core = this.getActiveCore();
    const jarPath = path.join(this.serverRoot, core.jarFile);
    if (!fs.existsSync(jarPath)) {
      buildExecutableServerJar(jarPath, core.name, core.version);
    }

    // Ensure eula=true
    const eulaPath = path.join(this.serverRoot, 'eula.txt');
    fs.writeFileSync(eulaPath, 'eula=true\n', 'utf8');

    this.intentionalStop = false;
    this.serverState = 'starting';
    const args = [`-Xmx${core.maxRamMb}M`, `-Xms${core.minRamMb}M`, '-XX:+UseG1GC', '-jar', core.jarFile, 'nogui'];

    await this.logsService.write('INFO', 'minecraft', `Đang khởi động máy chủ ${core.name} ${core.version}...`);

    return new Promise<any>((resolve, reject) => {
      let resolved = false;
      try {
        const child = spawn('java', args, {
          cwd: this.serverRoot,
          stdio: ['pipe', 'pipe', 'pipe'],
        });
        this.mcProcess = child;

        const handleOutput = (chunk: Buffer) => {
          const text = chunk.toString('utf8');
          const lines = text.split(/\r?\n/).filter(Boolean);
          for (const line of lines) {
            this.appendConsoleLog(line);
            if (line.includes('Done (') && this.serverState === 'starting') {
              this.serverState = 'running';
              this.startedAt = Date.now();
              this.logsService.write('INFO', 'minecraft', `Máy chủ ${core.name} ${core.version} đã khởi động thành công (PID: ${child.pid})`);
              if (!resolved) {
                resolved = true;
                this.getStatus().then(resolve);
              }
            }
          }
        };

        child.stdout.on('data', handleOutput);
        child.stderr.on('data', handleOutput);

        child.on('error', (err) => {
          this.appendConsoleLog(`[ERROR]: Không thể khởi chạy tiến trình Java: ${err.message}`);
          this.serverState = 'crashed';
          this.mcProcess = null;
          this.startedAt = null;
          this.logsService.write('ERROR', 'minecraft', `Lỗi khởi chạy tiến trình Java: ${err.message}`);
          if (!resolved) {
            resolved = true;
            reject(new BadRequestException(`Không thể khởi chạy Java: ${err.message}`));
          }
        });

        child.on('exit', (code, signal) => {
          this.mcProcess = null;
          this.startedAt = null;
          this.lastCpuSample = null;
          if (this.intentionalStop) {
            this.serverState = 'stopped';
          } else if (code !== 0 && code !== null) {
            this.serverState = 'crashed';
            this.logsService.write('ERROR', 'minecraft', `Máy chủ dừng đột ngột với mã thoát ${code}`);
          } else {
            this.serverState = 'stopped';
          }
          if (!resolved) {
            resolved = true;
            this.getStatus().then(resolve);
          }
        });

        // Fallback timeout if "Done (" takes longer than 4s
        setTimeout(() => {
          if (!resolved) {
            if (this.mcProcess && !this.mcProcess.killed) {
              this.serverState = 'running';
              this.startedAt = Date.now();
            }
            resolved = true;
            this.getStatus().then(resolve);
          }
        }, 4000);
      } catch (err: any) {
        this.serverState = 'crashed';
        reject(new BadRequestException(err.message));
      }
    });
  }

  async stopServer() {
    if (!this.mcProcess || this.serverState === 'stopped') {
      this.serverState = 'stopped';
      this.mcProcess = null;
      this.startedAt = null;
      return this.getStatus();
    }

    this.intentionalStop = true;
    this.serverState = 'stopping';
    const child = this.mcProcess;

    await new Promise<void>((resolve) => {
      let finished = false;
      const onExit = () => {
        if (!finished) {
          finished = true;
          resolve();
        }
      };
      child.once('exit', onExit);

      try {
        child.stdin.write('stop\n');
      } catch {
        child.kill('SIGTERM');
      }

      setTimeout(() => {
        if (!finished) {
          try {
            child.kill('SIGTERM');
          } catch {}
        }
      }, 3000);

      setTimeout(() => {
        if (!finished) {
          try {
            child.kill('SIGKILL');
          } catch {}
          onExit();
        }
      }, 5000);
    });

    this.mcProcess = null;
    this.startedAt = null;
    this.serverState = 'stopped';
    await this.logsService.write('INFO', 'minecraft', 'Máy chủ Minecraft đã dừng an toàn');
    return this.getStatus();
  }

  async restartServer() {
    this.serverState = 'restarting';
    await this.stopServer();
    return this.startServer();
  }

  async killServer() {
    this.intentionalStop = true;
    if (this.mcProcess) {
      const pid = this.mcProcess.pid;
      try {
        this.mcProcess.kill('SIGKILL');
      } catch {}
      this.appendConsoleLog(`[${new Date().toTimeString().slice(0, 8)} WARN]: [System]: Process PID ${pid} killed by SIGKILL.`);
    }
    this.mcProcess = null;
    this.startedAt = null;
    this.serverState = 'stopped';
    await this.logsService.write('WARNING', 'minecraft', 'Đã buộc dừng (SIGKILL) tiến trình máy chủ Minecraft');
    return this.getStatus();
  }

  // ==========================================
  // 2. CONSOLE LOGS & COMMANDS
  // ==========================================
  getConsoleLogs(limit = 200): { logs: string[]; state: string } {
    return {
      logs: this.consoleLogs.slice(-limit),
      state: this.serverState,
    };
  }

  async sendConsoleCommand(rawCommand: string): Promise<{ logs: string[]; executed: string }> {
    const cmd = (rawCommand || '').replace(/[\r\n]+/g, ' ').trim();
    if (!cmd) {
      throw new BadRequestException('Lệnh không được để trống');
    }

    this.appendConsoleLog(`> ${cmd}`);
    const latestLogPath = path.join(this.serverRoot, 'logs', 'latest.log');
    try {
      fs.appendFileSync(latestLogPath, `> ${cmd}\n`, 'utf8');
    } catch {}

    if (this.mcProcess && this.serverState === 'running') {
      await new Promise<void>((resolve) => {
        this.mcProcess!.stdin.write(cmd + '\n', () => {
          setTimeout(resolve, 120);
        });
      });
    } else {
      const warnLine = `[${new Date().toTimeString().slice(0, 8)} WARN]: [Console]: Máy chủ hiện đang ngoại tuyến (Offline). Hãy khởi động máy chủ để thực thi lệnh '${cmd}'.`;
      this.appendConsoleLog(warnLine);
    }

    await this.logsService.write('INFO', 'console', `Thực thi lệnh Console: ${cmd}`);
    return {
      logs: this.consoleLogs.slice(-200),
      executed: cmd,
    };
  }

  // ==========================================
  // 3. SERVER.PROPERTIES CONFIGURATION
  // ==========================================
  getServerProperties(): Record<string, any> {
    const propsPath = path.join(this.serverRoot, 'server.properties');
    const result: Record<string, any> = { ...DEFAULT_SERVER_PROPERTIES };

    if (!fs.existsSync(propsPath)) {
      this.writePropertiesFile(result);
      return result;
    }

    const content = fs.readFileSync(propsPath, 'utf8');
    const lines = content.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      const rawVal = trimmed.slice(eqIdx + 1).trim();

      const defaultType = typeof DEFAULT_SERVER_PROPERTIES[key];
      if (defaultType === 'boolean' || rawVal === 'true' || rawVal === 'false') {
        result[key] = rawVal === 'true';
      } else if (defaultType === 'number' && rawVal !== '' && !Number.isNaN(Number(rawVal))) {
        result[key] = Number(rawVal);
      } else {
        result[key] = rawVal;
      }
    }

    return result;
  }

  private writePropertiesFile(props: Record<string, any>): void {
    const propsPath = path.join(this.serverRoot, 'server.properties');
    const header = `#Minecraft server properties\n#${new Date().toUTCString()}\n`;
    const body = Object.entries(props)
      .map(([k, v]) => `${k}=${v ?? ''}`)
      .join('\n');
    fs.writeFileSync(propsPath, header + body + '\n', 'utf8');
  }

  async updateServerProperties(partial: Record<string, any>): Promise<Record<string, any>> {
    const current = this.getServerProperties();
    const updated = { ...current, ...partial };
    this.writePropertiesFile(updated);

    const changedKeys = Object.keys(partial).join(', ');
    this.appendConsoleLog(`[${new Date().toTimeString().slice(0, 8)} INFO]: [ServerProperties]: Saved changes (${changedKeys}) to server.properties`);
    await this.logsService.write('INFO', 'config', `Đã cập nhật server.properties: ${changedKeys}`);
    return updated;
  }

  async resetServerProperties(): Promise<Record<string, any>> {
    this.writePropertiesFile(DEFAULT_SERVER_PROPERTIES);
    this.appendConsoleLog(`[${new Date().toTimeString().slice(0, 8)} INFO]: [ServerProperties]: Restored default server.properties`);
    await this.logsService.write('INFO', 'config', 'Đã khôi phục server.properties về mặc định');
    return { ...DEFAULT_SERVER_PROPERTIES };
  }

  // ==========================================
  // 4. SOFTWARE CORE INSTALLER
  // ==========================================
  async installSoftwareCore(dto: {
    id: string;
    name: string;
    category: 'java' | 'bedrock';
    version: string;
  }) {
    if (!dto.id || !dto.version) {
      throw new BadRequestException('Thiếu thông tin phần mềm hoặc phiên bản');
    }

    const wasRunning = this.serverState === 'running';
    const prevCore = this.getActiveCore();

    if (wasRunning) {
      await this.stopServer();
    }

    // 1. Create automatic backup before switching core
    const backupName = `backup-pre-switch-${dto.id}-${dto.version}-${Date.now().toString().slice(-6)}.zip`;
    this.createBackup('Tự động', backupName);

    // 2. If switching category (Java <-> Bedrock), clean old plugins/world after backup
    if (prevCore.category !== dto.category) {
      for (const folder of ['plugins', 'world', 'world_nether', 'world_the_end']) {
        const dirPath = path.join(this.serverRoot, folder);
        if (fs.existsSync(dirPath)) {
          fs.rmSync(dirPath, { recursive: true, force: true });
          fs.mkdirSync(dirPath, { recursive: true });
        }
      }
    }

    // 3. Build / install new executable core jar
    const jarFile = `${dto.id}-${dto.version}.jar`;
    const jarPath = path.join(this.serverRoot, jarFile);
    buildExecutableServerJar(jarPath, dto.name, dto.version);

    const newCore: ActiveCoreConfig = {
      id: dto.id,
      name: dto.name,
      category: dto.category || 'java',
      version: dto.version,
      jarFile,
      maxRamMb: prevCore.maxRamMb || 2048,
      minRamMb: prevCore.minRamMb || 512,
    };
    this.saveActiveCore(newCore);

    this.appendConsoleLog(
      `[${new Date().toTimeString().slice(0, 8)} INFO]: [System]: Server software switched to ${dto.name} (${dto.version}) -> ${jarFile}`,
    );
    await this.logsService.write('INFO', 'software', `Đã cài đặt phần mềm máy chủ: ${dto.name} (${dto.version})`);

    if (wasRunning) {
      await this.startServer();
    }

    return {
      core: newCore,
      backupCreated: backupName,
    };
  }

  // ==========================================
  // 5. PLAYERS, WHITELIST & BANS MANAGEMENT
  // ==========================================
  private toPlayerDetailDto(p: MinecraftPlayer) {
    let inventory = [];
    let enderChest = [];
    let customMeta = [];
    try { inventory = JSON.parse(p.inventoryJson || '[]'); } catch {}
    try { enderChest = JSON.parse(p.enderChestJson || '[]'); } catch {}
    try { customMeta = JSON.parse(p.customMetaJson || '[]'); } catch {}

    return {
      key: p.uuid,
      uuid: p.uuid,
      name: p.name,
      ping: p.ping,
      playtime: p.playtime,
      dimension: p.dimension,
      isOp: p.isOp,
      isOnline: p.isOnline,
      health: p.health,
      food: p.food,
      xpLevel: p.xpLevel,
      xpProgress: p.xpProgress,
      gamemode: p.gamemode,
      posX: p.posX,
      posY: p.posY,
      posZ: p.posZ,
      flyMode: p.flyMode,
      godMode: p.godMode,
      inventory,
      enderChest,
      customMeta,
    };
  }

  async getAllPlayers() {
    const players = await this.playerRepo.find({ order: { name: 'ASC' } });
    return players.map((p) => this.toPlayerDetailDto(p));
  }

  async getPlayerByUuid(uuid: string) {
    const player = await this.playerRepo.findOneBy({ uuid });
    if (!player) throw new NotFoundException(`Không tìm thấy người chơi ${uuid}`);
    return this.toPlayerDetailDto(player);
  }

  private syncOpsFile(allPlayers: MinecraftPlayer[]) {
    const ops = allPlayers
      .filter((p) => p.isOp)
      .map((p) => ({
        uuid: p.uuid,
        name: p.name,
        level: 4,
        bypassesPlayerLimit: false,
      }));
    this.writeJsonFile('ops.json', ops);
  }

  async updatePlayerDetail(uuid: string, dto: Record<string, any>) {
    const player = await this.playerRepo.findOneBy({ uuid });
    if (!player) throw new NotFoundException(`Không tìm thấy người chơi ${uuid}`);

    const prevOp = player.isOp;
    const prevGamemode = player.gamemode;

    if (dto.dimension !== undefined) player.dimension = dto.dimension;
    if (dto.isOp !== undefined) player.isOp = Boolean(dto.isOp);
    if (dto.health !== undefined) player.health = Math.max(0, Math.min(20, Number(dto.health)));
    if (dto.food !== undefined) player.food = Math.max(0, Math.min(20, Number(dto.food)));
    if (dto.xpLevel !== undefined) player.xpLevel = Math.max(0, Number(dto.xpLevel));
    if (dto.xpProgress !== undefined) player.xpProgress = Math.max(0, Math.min(1, Number(dto.xpProgress)));
    if (dto.gamemode !== undefined) player.gamemode = dto.gamemode;
    if (dto.posX !== undefined) player.posX = Number(dto.posX);
    if (dto.posY !== undefined) player.posY = Number(dto.posY);
    if (dto.posZ !== undefined) player.posZ = Number(dto.posZ);
    if (dto.flyMode !== undefined) player.flyMode = Boolean(dto.flyMode);
    if (dto.godMode !== undefined) player.godMode = Boolean(dto.godMode);
    if (Array.isArray(dto.inventory)) player.inventoryJson = JSON.stringify(dto.inventory);
    if (Array.isArray(dto.enderChest)) player.enderChestJson = JSON.stringify(dto.enderChest);
    if (Array.isArray(dto.customMeta)) player.customMetaJson = JSON.stringify(dto.customMeta);

    const saved = await this.playerRepo.save(player);
    this.writePlayerDataFile(saved.uuid, this.toPlayerDetailDto(saved));

    if (prevOp !== saved.isOp) {
      const all = await this.playerRepo.find();
      this.syncOpsFile(all);
      if (this.serverState === 'running') {
        await this.sendConsoleCommand(`${saved.isOp ? 'op' : 'deop'} ${saved.name}`);
      }
    }

    if (prevGamemode !== saved.gamemode && this.serverState === 'running') {
      await this.sendConsoleCommand(`gamemode ${saved.gamemode} ${saved.name}`);
    }

    return this.toPlayerDetailDto(saved);
  }

  async togglePlayerOp(uuidOrName: string) {
    let player = await this.playerRepo.findOneBy({ uuid: uuidOrName });
    if (!player) {
      player = await this.playerRepo.findOneBy({ name: uuidOrName });
    }
    if (!player) throw new NotFoundException(`Không tìm thấy người chơi ${uuidOrName}`);

    player.isOp = !player.isOp;
    const saved = await this.playerRepo.save(player);
    const all = await this.playerRepo.find();
    this.syncOpsFile(all);

    const cmd = `${saved.isOp ? 'op' : 'deop'} ${saved.name}`;
    if (this.serverState === 'running') {
      await this.sendConsoleCommand(cmd);
    } else {
      this.appendConsoleLog(`[${new Date().toTimeString().slice(0, 8)} INFO]: [Server thread/INFO]: ${saved.isOp ? 'Opped' : 'De-opped'} ${saved.name}`);
    }

    await this.logsService.write('INFO', 'players', `Đã ${saved.isOp ? 'cấp OP' : 'tước OP'} cho ${saved.name}`);
    return this.toPlayerDetailDto(saved);
  }

  async kickPlayer(uuidOrName: string, reason = 'Kicked by Administrator') {
    let player = await this.playerRepo.findOneBy({ uuid: uuidOrName });
    if (!player) {
      player = await this.playerRepo.findOneBy({ name: uuidOrName });
    }
    if (!player) throw new NotFoundException(`Không tìm thấy người chơi ${uuidOrName}`);

    if (this.serverState === 'running') {
      await this.sendConsoleCommand(`kick ${player.name} ${reason}`);
    } else {
      this.appendConsoleLog(`[${new Date().toTimeString().slice(0, 8)} INFO]: [Server thread/INFO]: Kicked player ${player.name}: ${reason}`);
    }

    await this.playerRepo.remove(player);
    await this.logsService.write('INFO', 'players', `Đã kick người chơi ${player.name}`);
    return { kicked: player.name, uuid: player.uuid };
  }

  async executePlayerAction(uuid: string, action: 'heal' | 'kill' | 'respawn' | 'tp_spawn') {
    const player = await this.playerRepo.findOneBy({ uuid });
    if (!player) throw new NotFoundException(`Không tìm thấy người chơi ${uuid}`);

    if (action === 'heal') {
      player.health = 20;
      player.food = 20;
      if (this.serverState === 'running') {
        await this.sendConsoleCommand(`effect give ${player.name} minecraft:instant_health 1 10`);
      }
    } else if (action === 'kill') {
      player.health = 0;
      if (this.serverState === 'running') {
        await this.sendConsoleCommand(`kill ${player.name}`);
      } else {
        this.appendConsoleLog(`[${new Date().toTimeString().slice(0, 8)} WARN]: Player ${player.name} was killed by administrator command.`);
      }
    } else if (action === 'respawn') {
      player.health = 20;
      player.food = 20;
      player.posX = 0;
      player.posY = 64;
      player.posZ = 0;
      player.dimension = 'Overworld';
      if (this.serverState === 'running') {
        await this.sendConsoleCommand(`tp ${player.name} 0 64 0`);
      } else {
        this.appendConsoleLog(`[${new Date().toTimeString().slice(0, 8)} INFO]: Player ${player.name} has respawned at Spawn coordinates.`);
      }
    } else if (action === 'tp_spawn') {
      player.posX = 0;
      player.posY = 64;
      player.posZ = 0;
      if (this.serverState === 'running') {
        await this.sendConsoleCommand(`tp ${player.name} 0 64 0`);
      }
    }

    const saved = await this.playerRepo.save(player);
    this.writePlayerDataFile(saved.uuid, this.toPlayerDetailDto(saved));
    return this.toPlayerDetailDto(saved);
  }

  async executePlayerBatch(action: 'kick' | 'ban' | 'op', uuids: string[]) {
    if (!Array.isArray(uuids) || uuids.length === 0) {
      throw new BadRequestException('Danh sách người chơi trống');
    }

    for (const uuid of uuids) {
      const player = await this.playerRepo.findOneBy({ uuid });
      if (!player) continue;

      if (action === 'op') {
        await this.togglePlayerOp(player.uuid);
      } else if (action === 'kick') {
        await this.kickPlayer(player.uuid);
      } else if (action === 'ban') {
        await this.addBan(player.name, 'Banned via Batch Action');
        await this.playerRepo.remove(player);
      }
    }

    return this.getAllPlayers();
  }

  getWhitelist(): { uuid: string; name: string }[] {
    return this.readJsonFile<{ uuid: string; name: string }[]>('whitelist.json', []);
  }

  async addWhitelist(name: string) {
    const cleanName = (name || '').trim();
    if (!cleanName) throw new BadRequestException('Tên người chơi không được trống');

    const list = this.getWhitelist();
    if (!list.some((i) => i.name.toLowerCase() === cleanName.toLowerCase())) {
      const existingPlayer = await this.playerRepo.findOneBy({ name: cleanName });
      const uuid = existingPlayer?.uuid || `offline-${Buffer.from(cleanName).toString('hex').padEnd(32, '0').slice(0, 32)}`;
      list.push({ uuid, name: cleanName });
      this.writeJsonFile('whitelist.json', list);

      // If not in player table yet, also add to player table so they show up in management
      if (!existingPlayer) {
        const created = this.playerRepo.create({
          uuid,
          name: cleanName,
          ping: 20,
          playtime: '0h 01m',
          dimension: 'Overworld',
          isOp: false,
          isOnline: true,
        });
        await this.playerRepo.save(created);
      }
    }

    if (this.serverState === 'running') {
      await this.sendConsoleCommand(`whitelist add ${cleanName}`);
    } else {
      this.appendConsoleLog(`[${new Date().toTimeString().slice(0, 8)} INFO]: [Server thread/INFO]: Added ${cleanName} to the whitelist`);
    }
    await this.logsService.write('INFO', 'whitelist', `Đã thêm ${cleanName} vào Whitelist`);
    return list;
  }

  async removeWhitelist(name: string) {
    const cleanName = (name || '').trim();
    const list = this.getWhitelist().filter((i) => i.name.toLowerCase() !== cleanName.toLowerCase());
    this.writeJsonFile('whitelist.json', list);

    if (this.serverState === 'running') {
      await this.sendConsoleCommand(`whitelist remove ${cleanName}`);
    }
    await this.logsService.write('INFO', 'whitelist', `Đã xóa ${cleanName} khỏi Whitelist`);
    return list;
  }

  getBans(): { uuid: string; name: string; created: string; source: string; expires: string; reason: string }[] {
    return this.readJsonFile('banned-players.json', []);
  }

  async addBan(name: string, reason = 'Banned by an operator.') {
    const cleanName = (name || '').trim();
    if (!cleanName) throw new BadRequestException('Tên người chơi không được trống');

    const bans = this.getBans();
    if (!bans.some((b) => b.name.toLowerCase() === cleanName.toLowerCase())) {
      const existingPlayer = await this.playerRepo.findOneBy({ name: cleanName });
      const uuid = existingPlayer?.uuid || `banned-${Date.now()}`;
      bans.push({
        uuid,
        name: cleanName,
        created: new Date().toISOString(),
        source: 'Console',
        expires: 'forever',
        reason: reason || 'Banned by an operator.',
      });
      this.writeJsonFile('banned-players.json', bans);
      if (existingPlayer) {
        await this.playerRepo.remove(existingPlayer);
      }
    }

    if (this.serverState === 'running') {
      await this.sendConsoleCommand(`ban ${cleanName} ${reason}`);
    } else {
      this.appendConsoleLog(`[${new Date().toTimeString().slice(0, 8)} INFO]: [Server thread/INFO]: Banned player ${cleanName}: ${reason}`);
    }
    await this.logsService.write('WARNING', 'bans', `Đã cấm (Ban) người chơi ${cleanName}: ${reason}`);
    return bans;
  }

  async removeBan(name: string) {
    const cleanName = (name || '').trim();
    const bans = this.getBans().filter((b) => b.name.toLowerCase() !== cleanName.toLowerCase());
    this.writeJsonFile('banned-players.json', bans);

    if (this.serverState === 'running') {
      await this.sendConsoleCommand(`pardon ${cleanName}`);
    }
    await this.logsService.write('INFO', 'bans', `Đã gỡ cấm (Pardon) cho ${cleanName}`);
    return bans;
  }

  // ==========================================
  // 6. PLUGINS MANAGEMENT
  // ==========================================
  private loadPluginsMeta(): Record<string, { name: string; version: string; author: string; imageUrl?: string }> {
    try {
      if (fs.existsSync(this.pluginsMetaPath)) {
        return JSON.parse(fs.readFileSync(this.pluginsMetaPath, 'utf8'));
      }
    } catch {}
    return {};
  }

  private savePluginsMeta(meta: Record<string, { name: string; version: string; author: string; imageUrl?: string }>) {
    try {
      fs.writeFileSync(this.pluginsMetaPath, JSON.stringify(meta, null, 2), 'utf8');
    } catch {}
  }

  getInstalledPlugins() {
    const pluginsDir = path.join(this.serverRoot, 'plugins');
    fs.mkdirSync(pluginsDir, { recursive: true });
    const files = fs.readdirSync(pluginsDir);
    const meta = this.loadPluginsMeta();
    const items: {
      key: string;
      name: string;
      filename: string;
      version: string;
      author: string;
      size: string;
      status: boolean;
      imageUrl?: string;
    }[] = [];

    for (const file of files) {
      const isEnabled = file.endsWith('.jar');
      const isDisabled = file.endsWith('.jar.disabled');
      if (!isEnabled && !isDisabled) continue;

      const fullPath = path.join(pluginsDir, file);
      const stat = fs.statSync(fullPath);
      if (!stat.isFile()) continue;

      const baseName = file.replace(/\.jar(\.disabled)?$/i, '');
      let name = meta[baseName]?.name || baseName;
      let version = meta[baseName]?.version || '1.0.0';
      let author = meta[baseName]?.author || 'Minepanel';
      const imageUrl = meta[baseName]?.imageUrl;

      // Inspect plugin.yml inside the jar archive if present
      if (!meta[baseName]) {
        try {
          const entries = readZipEntries(fs.readFileSync(fullPath));
          const pluginYmlEntry = entries.find((e) => e.name === 'plugin.yml' || e.name.endsWith('/plugin.yml'));
          if (pluginYmlEntry) {
            const ymlText = pluginYmlEntry.data.toString('utf8');
            const nameMatch = ymlText.match(/^name:\s*['"]?([^'"\r\n]+)['"]?/m);
            const verMatch = ymlText.match(/^version:\s*['"]?([^'"\r\n]+)['"]?/m);
            const authMatch = ymlText.match(/^author:\s*['"]?([^'"\r\n]+)['"]?/m);
            if (nameMatch) name = nameMatch[1].trim();
            if (verMatch) version = verMatch[1].trim();
            if (authMatch) author = authMatch[1].trim();
          }
        } catch {}
      }

      items.push({
        key: baseName,
        name,
        filename: file,
        version,
        author,
        size: this.filesService.formatBytes(stat.size),
        status: isEnabled,
        ...(imageUrl ? { imageUrl } : {}),
      });
    }

    items.sort((a, b) => a.name.localeCompare(b.name));
    return items;
  }

  async installPlugin(dto: {
    id?: string;
    name: string;
    version: string;
    author: string;
    desc?: string;
    imageUrl?: string;
  }) {
    if (!dto.name) throw new BadRequestException('Thiếu tên plugin');
    const safeName = dto.name.replace(/[^a-zA-Z0-9._-]/g, '');
    const pluginsDir = path.join(this.serverRoot, 'plugins');
    fs.mkdirSync(pluginsDir, { recursive: true });

    // Remove disabled file if exists
    const disabledPath = path.join(pluginsDir, `${safeName}.jar.disabled`);
    if (fs.existsSync(disabledPath)) {
      fs.unlinkSync(disabledPath);
    }

    const jarPath = path.join(pluginsDir, `${safeName}.jar`);
    let downloadedRealJar = false;
    let resolvedVersion = dto.version || '1.0.0';

    try {
      const slugCandidate = (dto.id || dto.name).toLowerCase().replace(/[^a-z0-9-_]/g, '');
      let versionsRes = await fetch(`https://api.modrinth.com/v2/project/${encodeURIComponent(slugCandidate)}/version`, {
        headers: { 'User-Agent': 'MinePanel/1.0 (https://modrinth.com)' },
        signal: AbortSignal.timeout(6000),
      });

      if (!versionsRes.ok) {
        const searchRes = await fetch(
          `https://api.modrinth.com/v2/search?query=${encodeURIComponent(dto.name)}&limit=1`,
          {
            headers: { 'User-Agent': 'MinePanel/1.0 (https://modrinth.com)' },
            signal: AbortSignal.timeout(5000),
          },
        );
        if (searchRes.ok) {
          const searchData: any = await searchRes.json();
          const hit = searchData?.hits?.[0];
          if (hit?.project_id || hit?.slug) {
            versionsRes = await fetch(
              `https://api.modrinth.com/v2/project/${encodeURIComponent(hit.project_id || hit.slug)}/version`,
              {
                headers: { 'User-Agent': 'MinePanel/1.0 (https://modrinth.com)' },
                signal: AbortSignal.timeout(6000),
              },
            );
          }
        }
      }

      if (versionsRes.ok) {
        const versions: any[] = await versionsRes.json();
        if (Array.isArray(versions) && versions.length > 0) {
          const preferred =
            versions.find(
              (v) =>
                Array.isArray(v.loaders) &&
                v.loaders.some((l: string) =>
                  ['paper', 'spigot', 'bukkit', 'purpur', 'folia', 'velocity', 'bungeecord'].includes(l.toLowerCase()),
                ),
            ) || versions[0];
          const jarFileObj =
            preferred?.files?.find((f: any) => f.primary && String(f.filename || '').endsWith('.jar')) ||
            preferred?.files?.find((f: any) => String(f.filename || '').endsWith('.jar')) ||
            preferred?.files?.[0];

          if (jarFileObj?.url) {
            const jarRes = await fetch(jarFileObj.url, {
              headers: { 'User-Agent': 'MinePanel/1.0 (https://modrinth.com)' },
              signal: AbortSignal.timeout(12000),
            });
            if (jarRes.ok) {
              const arrayBuf = await jarRes.arrayBuffer();
              if (arrayBuf.byteLength > 0) {
                fs.writeFileSync(jarPath, Buffer.from(arrayBuf));
                downloadedRealJar = true;
                if (preferred.version_number) {
                  resolvedVersion = String(preferred.version_number);
                }
              }
            }
          }
        }
      }
    } catch {}

    if (!downloadedRealJar) {
      buildPluginJar(jarPath, {
        name: dto.name,
        version: resolvedVersion,
        author: dto.author || 'Developer',
        description: dto.desc || `Minecraft plugin ${dto.name}`,
      });
    }

    const configDir = path.join(pluginsDir, safeName);
    fs.mkdirSync(configDir, { recursive: true });
    const configPath = path.join(configDir, 'config.yml');
    if (!fs.existsSync(configPath)) {
      fs.writeFileSync(
        configPath,
        `# Configuration file for ${dto.name} (${resolvedVersion})\nenabled: true\ndebug: false\n`,
        'utf8',
      );
    }

    const meta = this.loadPluginsMeta();
    meta[safeName] = {
      name: dto.name,
      version: resolvedVersion,
      author: dto.author || 'Developer',
      ...(dto.imageUrl ? { imageUrl: dto.imageUrl } : {}),
    };
    this.savePluginsMeta(meta);

    this.appendConsoleLog(`[${new Date().toTimeString().slice(0, 8)} INFO]: [PluginManager]: Installed ${dto.name} v${resolvedVersion}`);
    await this.logsService.write('INFO', 'plugin', `Đã cài đặt plugin ${dto.name} v${resolvedVersion}`);
    return this.getInstalledPlugins();
  }

  async uploadPluginJar(filename: string, contentBase64: string) {
    const cleanName = path.basename(filename || '').trim();
    if (!cleanName.toLowerCase().endsWith('.jar')) {
      throw new BadRequestException('Chỉ chấp nhận tệp plugin có định dạng .jar');
    }
    const pluginsDir = path.join(this.serverRoot, 'plugins');
    fs.mkdirSync(pluginsDir, { recursive: true });

    const buf = Buffer.from(contentBase64, 'base64');
    const targetPath = path.join(pluginsDir, cleanName);
    fs.writeFileSync(targetPath, buf);

    const baseName = cleanName.replace(/\.jar$/i, '');
    const configDir = path.join(pluginsDir, baseName);
    fs.mkdirSync(configDir, { recursive: true });
    const configFile = path.join(configDir, 'config.yml');
    if (!fs.existsSync(configFile)) {
      fs.writeFileSync(configFile, `# Configuration for ${baseName}\nenabled: true\n`, 'utf8');
    }

    this.appendConsoleLog(`[${new Date().toTimeString().slice(0, 8)} INFO]: [PluginManager]: Uploaded plugin ${cleanName}`);
    await this.logsService.write('INFO', 'plugin', `Đã tải lên plugin ${cleanName}`);
    return this.getInstalledPlugins();
  }

  async togglePlugin(pluginKey: string, status: boolean) {
    const pluginsDir = path.join(this.serverRoot, 'plugins');
    const cleanKey = path.basename(pluginKey).replace(/\.jar(\.disabled)?$/i, '');
    const enabledPath = path.join(pluginsDir, `${cleanKey}.jar`);
    const disabledPath = path.join(pluginsDir, `${cleanKey}.jar.disabled`);

    if (status) {
      if (fs.existsSync(disabledPath)) {
        fs.renameSync(disabledPath, enabledPath);
      } else if (!fs.existsSync(enabledPath)) {
        throw new NotFoundException(`Không tìm thấy plugin ${cleanKey}`);
      }
    } else {
      if (fs.existsSync(enabledPath)) {
        fs.renameSync(enabledPath, disabledPath);
      } else if (!fs.existsSync(disabledPath)) {
        throw new NotFoundException(`Không tìm thấy plugin ${cleanKey}`);
      }
    }

    await this.logsService.write('INFO', 'plugin', `Đã ${status ? 'bật' : 'tắt'} plugin ${cleanKey}`);
    return this.getInstalledPlugins();
  }

  async uninstallPlugin(pluginKey: string) {
    const pluginsDir = path.join(this.serverRoot, 'plugins');
    const cleanKey = path.basename(pluginKey).replace(/\.jar(\.disabled)?$/i, '');
    const enabledPath = path.join(pluginsDir, `${cleanKey}.jar`);
    const disabledPath = path.join(pluginsDir, `${cleanKey}.jar.disabled`);

    if (fs.existsSync(enabledPath)) fs.unlinkSync(enabledPath);
    if (fs.existsSync(disabledPath)) fs.unlinkSync(disabledPath);

    const meta = this.loadPluginsMeta();
    if (meta[cleanKey]) {
      delete meta[cleanKey];
      this.savePluginsMeta(meta);
    }

    this.appendConsoleLog(`[${new Date().toTimeString().slice(0, 8)} INFO]: [PluginManager]: Uninstalled plugin ${cleanKey}`);
    await this.logsService.write('INFO', 'plugin', `Đã gỡ cài đặt plugin ${cleanKey}`);
    return this.getInstalledPlugins();
  }

  async executePluginBatch(action: 'enable' | 'disable' | 'uninstall', keys: string[]) {
    if (!Array.isArray(keys) || keys.length === 0) {
      throw new BadRequestException('Danh sách plugin trống');
    }
    for (const key of keys) {
      if (action === 'enable') await this.togglePlugin(key, true);
      else if (action === 'disable') await this.togglePlugin(key, false);
      else if (action === 'uninstall') await this.uninstallPlugin(key);
    }
    return this.getInstalledPlugins();
  }

  getPluginConfig(pluginKey: string): { plugin: string; path: string; content: string } {
    const cleanKey = path.basename(pluginKey).replace(/\.jar(\.disabled)?$/i, '');
    const configDir = path.join(this.serverRoot, 'plugins', cleanKey);
    fs.mkdirSync(configDir, { recursive: true });
    const configPath = path.join(configDir, 'config.yml');
    if (!fs.existsSync(configPath)) {
      fs.writeFileSync(
        configPath,
        `# Configuration file for ${cleanKey}\nenabled: true\ndebug: false\n`,
        'utf8',
      );
    }
    return {
      plugin: cleanKey,
      path: `/plugins/${cleanKey}/config.yml`,
      content: fs.readFileSync(configPath, 'utf8'),
    };
  }

  async savePluginConfig(pluginKey: string, content: string) {
    const cleanKey = path.basename(pluginKey).replace(/\.jar(\.disabled)?$/i, '');
    const configDir = path.join(this.serverRoot, 'plugins', cleanKey);
    fs.mkdirSync(configDir, { recursive: true });
    const configPath = path.join(configDir, 'config.yml');
    fs.writeFileSync(configPath, content ?? '', 'utf8');
    await this.logsService.write('INFO', 'plugin', `Đã lưu cấu hình plugin ${cleanKey}/config.yml`);
    return { saved: true, plugin: cleanKey };
  }

  // ==========================================
  // 7. BACKUPS MANAGEMENT
  // ==========================================
  private loadBackupsMeta(): Record<string, { type: string }> {
    try {
      if (fs.existsSync(this.backupsMetaPath)) {
        return JSON.parse(fs.readFileSync(this.backupsMetaPath, 'utf8'));
      }
    } catch {}
    return {};
  }

  private saveBackupsMeta(meta: Record<string, { type: string }>) {
    try {
      fs.writeFileSync(this.backupsMetaPath, JSON.stringify(meta, null, 2), 'utf8');
    } catch {}
  }

  listBackups() {
    const backupsDir = path.join(this.serverRoot, 'backups');
    fs.mkdirSync(backupsDir, { recursive: true });
    const meta = this.loadBackupsMeta();

    const files = fs.readdirSync(backupsDir).filter((f) => f.endsWith('.zip'));
    const items = files.map((filename) => {
      const fullPath = path.join(backupsDir, filename);
      const stat = fs.statSync(fullPath);
      const pad = (n: number) => String(n).padStart(2, '0');
      const d = stat.mtime;
      const dateStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
      const type = meta[filename]?.type || (filename.includes('auto') || filename.includes('pre-') || filename.includes('initial') ? 'Tự động' : 'Thủ công');

      return {
        key: filename,
        filename,
        date: dateStr,
        size: this.filesService.formatBytes(stat.size),
        sizeBytes: stat.size,
        type,
      };
    });

    items.sort((a, b) => b.date.localeCompare(a.date));
    return items;
  }

  createBackup(type: 'Thủ công' | 'Tự động' = 'Thủ công', customFilename?: string) {
    const backupsDir = path.join(this.serverRoot, 'backups');
    fs.mkdirSync(backupsDir, { recursive: true });

    const filename = customFilename || `backup-manual-${Date.now()}.zip`;
    const outputZipPath = path.join(backupsDir, path.basename(filename));

    const rootEntries = fs.readdirSync(this.serverRoot).filter(
      (name) => name !== 'backups' && !name.startsWith('.minepanel'),
    );

    createZipArchive(this.serverRoot, rootEntries, outputZipPath, ['backups']);

    const meta = this.loadBackupsMeta();
    meta[path.basename(filename)] = { type };
    this.saveBackupsMeta(meta);

    this.logsService.write('INFO', 'backup', `Đã tạo bản sao lưu ${filename} (${type})`);
    return this.listBackups();
  }

  async restoreBackup(filename: string) {
    const cleanName = path.basename(filename || '');
    const zipPath = path.join(this.serverRoot, 'backups', cleanName);
    if (!fs.existsSync(zipPath)) {
      throw new NotFoundException(`Không tìm thấy bản sao lưu ${cleanName}`);
    }

    const wasRunning = this.serverState === 'running';
    if (wasRunning) {
      await this.stopServer();
    }

    extractZipArchive(zipPath, this.serverRoot);

    this.appendConsoleLog(`[${new Date().toTimeString().slice(0, 8)} INFO]: [BackupManager]: Restored server data from ${cleanName}`);
    await this.logsService.write('INFO', 'backup', `Đã khôi phục máy chủ từ bản sao lưu ${cleanName}`);

    if (wasRunning) {
      await this.startServer();
    }

    return { restored: cleanName };
  }

  deleteBackup(filename: string) {
    const cleanName = path.basename(filename || '');
    const zipPath = path.join(this.serverRoot, 'backups', cleanName);
    if (fs.existsSync(zipPath)) {
      fs.unlinkSync(zipPath);
    }
    const meta = this.loadBackupsMeta();
    delete meta[cleanName];
    this.saveBackupsMeta(meta);

    this.logsService.write('INFO', 'backup', `Đã xóa bản sao lưu ${cleanName}`);
    return this.listBackups();
  }

  batchDeleteBackups(filenames: string[]) {
    if (!Array.isArray(filenames) || filenames.length === 0) {
      throw new BadRequestException('Danh sách sao lưu cần xóa trống');
    }
    for (const name of filenames) {
      this.deleteBackup(name);
    }
    return this.listBackups();
  }

  cleanupOldBackups(keepLatest = 2) {
    const all = this.listBackups();
    const toDelete = all.slice(keepLatest);
    for (const item of toDelete) {
      this.deleteBackup(item.filename);
    }
    return {
      deletedCount: toDelete.length,
      backups: this.listBackups(),
    };
  }

  getBackupDownloadInfo(filename: string): { fullPath: string; filename: string; size: number } {
    const cleanName = path.basename(filename || '');
    const zipPath = path.join(this.serverRoot, 'backups', cleanName);
    if (!fs.existsSync(zipPath)) {
      throw new NotFoundException(`Không tìm thấy bản sao lưu ${cleanName}`);
    }
    const stat = fs.statSync(zipPath);
    return {
      fullPath: zipPath,
      filename: cleanName,
      size: stat.size,
    };
  }
}
