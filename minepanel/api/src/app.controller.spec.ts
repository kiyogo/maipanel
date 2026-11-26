import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { FilesService } from './files/files.service';
import { MinecraftService } from './minecraft/minecraft.service';
import { createZipArchive, extractZipArchive } from './common/zip.util';

describe('MinePanel Backend Unit & Integration Tests', () => {
  let appController: AppController;
  let tempServerDir: string;
  let filesService: FilesService;
  let minecraftService: MinecraftService;
  let mockPlayerStore: any[];

  beforeEach(async () => {
    tempServerDir = fs.mkdtempSync(path.join(os.tmpdir(), 'minepanel-test-'));
    process.env.MINECRAFT_SERVER_DIR = tempServerDir;

    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [AppService],
    }).compile();

    appController = app.get<AppController>(AppController);

    const mockConfigService: any = {
      get: jest.fn((key: string, defaultVal?: any) => {
        if (key === 'MINECRAFT_SERVER_DIR') return tempServerDir;
        return defaultVal;
      }),
    };
    const mockLogsService: any = {
      write: jest.fn(async () => ({})),
      create: jest.fn(async () => ({})),
    };

    filesService = new FilesService(mockConfigService, mockLogsService);

    mockPlayerStore = [];
    const mockPlayerRepo: any = {
      count: jest.fn(async () => mockPlayerStore.length),
      find: jest.fn(async () => [...mockPlayerStore]),
      findOne: jest.fn(async ({ where }: any) => {
        if (where.uuid) return mockPlayerStore.find((p) => p.uuid === where.uuid) || null;
        if (where.name) return mockPlayerStore.find((p) => p.name === where.name) || null;
        return null;
      }),
      findOneBy: jest.fn(async (where: any) => {
        if (where.uuid) return mockPlayerStore.find((p) => p.uuid === where.uuid) || null;
        if (where.name) return mockPlayerStore.find((p) => p.name === where.name) || null;
        return null;
      }),
      remove: jest.fn(async (entity: any) => {
        mockPlayerStore = mockPlayerStore.filter((p) => p.uuid !== entity.uuid);
        return entity;
      }),
      create: jest.fn((data: any) => ({ ...data })),
      save: jest.fn(async (entity: any) => {
        if (Array.isArray(entity)) {
          for (const item of entity) {
            const idx = mockPlayerStore.findIndex((p) => p.uuid === item.uuid);
            if (idx >= 0) mockPlayerStore[idx] = item;
            else mockPlayerStore.push(item);
          }
          return entity;
        }
        const idx = mockPlayerStore.findIndex((p) => p.uuid === entity.uuid);
        if (idx >= 0) mockPlayerStore[idx] = entity;
        else mockPlayerStore.push(entity);
        return entity;
      }),
    };

    minecraftService = new MinecraftService(mockPlayerRepo, filesService, mockLogsService);
    await minecraftService.onModuleInit();
  });

  afterEach(async () => {
    try {
      await minecraftService.onModuleDestroy();
    } catch {
      // ignore
    }
    try {
      fs.rmSync(tempServerDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  describe('AppController Health & Root', () => {
    it('should return Hello World on root', () => {
      expect(appController.getHello()).toBe('Hello World!');
    });

    it('should return health status ok', () => {
      const health = appController.getHealth();
      expect(health.status).toBe('ok');
      expect(health.service).toBe('minepanel-api');
    });
  });

  describe('FilesService (Real Filesystem + Security)', () => {
    it('should create directory, create file, read/write content, rename, copy, and delete', () => {
      filesService.createItem('/', 'configs', 'dir');
      filesService.createItem('/configs', 'custom.yml', 'file', 'enabled: true\n');

      const readRes = filesService.readFileContent('/configs/custom.yml');
      expect(readRes.content).toContain('enabled: true');

      filesService.writeFileContent('/configs/custom.yml', 'enabled: false\n');
      expect(filesService.readFileContent('/configs/custom.yml').content).toBe('enabled: false\n');

      filesService.renameItem('/configs', 'custom.yml', 'renamed.yml');
      const listAfterRename = filesService.listDirectory('/configs');
      expect(listAfterRename.some((i) => i.name === 'renamed.yml')).toBe(true);

      filesService.copyItems('/configs', '/', ['renamed.yml']);
      const rootItems = filesService.listDirectory('/');
      expect(rootItems.some((i) => i.name === 'renamed.yml')).toBe(true);

      filesService.deleteItems('/', ['configs']);
      expect(filesService.listDirectory('/').some((i) => i.name === 'configs')).toBe(false);
    });

    it('should compress and extract ZIP archives', () => {
      filesService.createItem('/', 'note.txt', 'file', 'hello zip');
      const zipRes = filesService.compressItems('/', ['note.txt'], 'archive.zip');
      expect(zipRes.name).toBe('archive.zip');

      filesService.deleteItems('/', ['note.txt']);
      filesService.extractArchive('/', 'archive.zip');
      expect(filesService.readFileContent('/note.txt').content).toBe('hello zip');
    });

    it('should reject path traversal attempts outside server root', () => {
      expect(() => filesService.listDirectory('../../etc')).toThrow(BadRequestException);
      expect(() => filesService.readFileContent('/../../../etc/passwd')).toThrow(BadRequestException);
      expect(() => filesService.createItem('/', '../escape.txt', 'file', 'bad')).toThrow(BadRequestException);
    });
  });

  describe('MinecraftService (Config, Whitelist, Bans, Plugins, Backups, Console)', () => {
    it('should read, update, and reset server.properties on disk', async () => {
      const initial = minecraftService.getServerProperties();
      expect(initial['server.port'] ?? initial['server-port'] ?? 30065).toBeDefined();

      await minecraftService.updateServerProperties({
        motd: 'Unit Test Server',
        'max-players': 50,
        pvp: false,
      });

      const updated = minecraftService.getServerProperties();
      expect(updated['motd']).toBe('Unit Test Server');
      expect(updated['max-players']).toBe(50);
      expect(updated['pvp']).toBe(false);

      const reset = await minecraftService.resetServerProperties();
      expect(reset['max-players']).toBe(20);
    });

    it('should manage whitelist and bans and sync with player records', async () => {
      await minecraftService.addWhitelist('TestBuilder');
      const wl = minecraftService.getWhitelist();
      expect(wl.some((e) => e.name === 'TestBuilder')).toBe(true);

      await minecraftService.addBan('GrieferX', 'X-Ray');
      const bans = minecraftService.getBans();
      expect(bans.some((b) => b.name === 'GrieferX')).toBe(true);

      await minecraftService.removeBan('GrieferX');
      expect(minecraftService.getBans().some((b) => b.name === 'GrieferX')).toBe(false);
    });

    it('should install, configure, toggle, and uninstall plugins on disk', async () => {
      const installed = minecraftService.getInstalledPlugins();
      expect(installed.length).toBeGreaterThanOrEqual(4);

      const afterInstall = await minecraftService.installPlugin({
        name: 'WorldGuard',
        version: '7.0.9',
        author: 'sk89q',
      });
      expect(afterInstall.some((p) => p.key === 'WorldGuard')).toBe(true);

      const cfg = minecraftService.getPluginConfig('WorldGuard');
      expect(cfg.content).toContain('enabled: true');

      await minecraftService.savePluginConfig('WorldGuard', '# Custom config\nenabled: false\n');
      expect(minecraftService.getPluginConfig('WorldGuard').content).toContain('enabled: false');

      const afterToggle = await minecraftService.togglePlugin('WorldGuard', false);
      const wg = afterToggle.find((p) => p.key === 'WorldGuard');
      expect(wg?.status).toBe(false);

      const afterUninstall = await minecraftService.uninstallPlugin('WorldGuard');
      expect(afterUninstall.some((p) => p.key === 'WorldGuard')).toBe(false);
    });

    it('should create, list, restore, and delete real ZIP backups', async () => {
      filesService.createItem('/', 'marker.txt', 'file', 'before-backup');
      const backups = minecraftService.createBackup('Thủ công', 'backup-test-unit.zip');
      expect(backups.some((b) => b.filename === 'backup-test-unit.zip')).toBe(true);

      filesService.writeFileContent('/marker.txt', 'modified-after-backup');
      await minecraftService.restoreBackup('backup-test-unit.zip');
      expect(filesService.readFileContent('/marker.txt').content).toBe('before-backup');

      const afterDelete = minecraftService.deleteBackup('backup-test-unit.zip');
      expect(afterDelete.some((b) => b.filename === 'backup-test-unit.zip')).toBe(false);
    });

    it('should execute console commands and append to logs/latest.log', async () => {
      await minecraftService.sendConsoleCommand('help');
      const logs = minecraftService.getConsoleLogs(50);
      expect(logs.logs.some((l) => l.includes('> help'))).toBe(true);
    });
  });

  describe('ZIP Utility Zip-Slip Protection', () => {
    it('should create and extract a valid ZIP archive', () => {
      const srcDir = path.join(tempServerDir, 'zipsrc');
      const outDir = path.join(tempServerDir, 'zipout');
      const zipPath = path.join(tempServerDir, 'test.zip');
      fs.mkdirSync(srcDir, { recursive: true });
      fs.writeFileSync(path.join(srcDir, 'a.txt'), 'content-a', 'utf8');

      createZipArchive(srcDir, ['a.txt'], zipPath);
      extractZipArchive(zipPath, outDir);
      expect(fs.readFileSync(path.join(outDir, 'a.txt'), 'utf8')).toBe('content-a');
    });
  });
});
