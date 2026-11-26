import { Controller, Get, Post, Put, Body, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import * as fs from 'fs';
import * as path from 'path';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { FilesService } from './files.service';

@UseGuards(JwtAuthGuard)
@Controller('files')
export class FilesController {
  constructor(private readonly filesService: FilesService) {}

  @Get()
  listRoot(@Query('path') dirPath = '/') {
    const items = this.filesService.listDirectory(dirPath);
    return { path: dirPath, items };
  }

  @Get('list')
  list(@Query('path') dirPath = '/') {
    const items = this.filesService.listDirectory(dirPath);
    return { path: dirPath, items };
  }

  @Post('create')
  create(
    @Body()
    body: {
      path?: string;
      parentPath?: string;
      name: string;
      type: 'file' | 'dir' | 'directory';
      content?: string;
    },
  ) {
    const dir = body.parentPath || body.path || '/';
    const normalizedType = body.type === 'directory' || body.type === 'dir' ? 'dir' : 'file';
    return this.filesService.createItem(dir, body.name, normalizedType, body.content);
  }

  @Post('upload')
  upload(
    @Body()
    body: {
      path?: string;
      parentPath?: string;
      name: string;
      contentBase64: string;
    },
  ) {
    const dir = body.parentPath || body.path || '/';
    return this.filesService.uploadFile(dir, body.name, body.contentBase64);
  }

  @Get('content')
  getContent(@Query('path') filePath: string) {
    return this.filesService.readFileContent(filePath);
  }

  @Put('content')
  saveContent(@Body() body: { path: string; content: string }) {
    return this.filesService.writeFileContent(body.path, body.content);
  }

  @Post('rename')
  rename(
    @Body()
    body: {
      path: string;
      oldName?: string;
      newName: string;
    },
  ) {
    if (body.oldName) {
      return this.filesService.renameItem(body.path || '/', body.oldName, body.newName);
    }
    const clean = (body.path || '').replace(/\\/g, '/');
    const parentDir = path.posix.dirname(clean) || '/';
    const oldName = path.posix.basename(clean);
    return this.filesService.renameItem(parentDir, oldName, body.newName);
  }

  @Post('delete')
  remove(
    @Body()
    body: {
      path?: string;
      names?: string[];
      paths?: string[];
    },
  ) {
    if (Array.isArray(body.paths) && body.paths.length > 0) {
      let total = 0;
      for (const fullVirtual of body.paths) {
        const clean = (fullVirtual || '').replace(/\\/g, '/');
        const parentDir = path.posix.dirname(clean) || '/';
        const name = path.posix.basename(clean);
        const res = this.filesService.deleteItems(parentDir, [name]);
        total += res.deleted;
      }
      return { deleted: total };
    }
    return this.filesService.deleteItems(body.path || '/', body.names || []);
  }

  @Post('copy')
  copy(
    @Body()
    body: {
      sourceDir?: string;
      targetDir?: string;
      names?: string[];
      sourcePaths?: string[];
      destinationDir?: string;
    },
  ) {
    if (Array.isArray(body.sourcePaths) && body.sourcePaths.length > 0) {
      const dest = body.destinationDir || '/';
      let copied = 0;
      for (const sp of body.sourcePaths) {
        const clean = (sp || '').replace(/\\/g, '/');
        const srcDir = path.posix.dirname(clean) || '/';
        const name = path.posix.basename(clean);
        const res = this.filesService.copyItems(srcDir, dest, [name]);
        copied += res.copied;
      }
      return { copied };
    }
    return this.filesService.copyItems(body.sourceDir || '/', body.targetDir || '/', body.names || []);
  }

  @Post('move')
  move(
    @Body()
    body: {
      sourceDir?: string;
      targetDir?: string;
      names?: string[];
      sourcePaths?: string[];
      destinationDir?: string;
    },
  ) {
    if (Array.isArray(body.sourcePaths) && body.sourcePaths.length > 0) {
      const dest = body.destinationDir || '/';
      let moved = 0;
      for (const sp of body.sourcePaths) {
        const clean = (sp || '').replace(/\\/g, '/');
        const srcDir = path.posix.dirname(clean) || '/';
        const name = path.posix.basename(clean);
        const res = this.filesService.moveItems(srcDir, dest, [name]);
        moved += res.moved;
      }
      return { moved };
    }
    return this.filesService.moveItems(body.sourceDir || '/', body.targetDir || '/', body.names || []);
  }

  @Post('compress')
  compress(
    @Body()
    body: {
      path?: string;
      names?: string[];
      paths?: string[];
      destinationDir?: string;
      archiveName?: string;
    },
  ) {
    if (Array.isArray(body.paths) && body.paths.length > 0) {
      const firstClean = (body.paths[0] || '').replace(/\\/g, '/');
      const baseDir = body.destinationDir || path.posix.dirname(firstClean) || '/';
      const names = body.paths.map((p) => path.posix.basename((p || '').replace(/\\/g, '/')));
      return this.filesService.compressItems(baseDir, names, body.archiveName);
    }
    return this.filesService.compressItems(body.path || '/', body.names || [], body.archiveName);
  }

  @Post('extract')
  extract(
    @Body()
    body: {
      path?: string;
      name?: string;
      archivePath?: string;
      destinationDir?: string;
    },
  ) {
    if (body.archivePath) {
      const clean = body.archivePath.replace(/\\/g, '/');
      const dir = body.destinationDir || path.posix.dirname(clean) || '/';
      const name = path.posix.basename(clean);
      return this.filesService.extractArchive(dir, name);
    }
    return this.filesService.extractArchive(body.path || '/', body.name || '');
  }

  @Post('chmod')
  chmod(
    @Body()
    body: {
      path: string;
      name?: string;
      mode?: string;
      permission?: string;
      owner?: string;
      group?: string;
    },
  ) {
    const perm = body.mode || body.permission || '644';
    if (body.name) {
      return this.filesService.updatePermissions(body.path || '/', body.name, perm, body.owner, body.group);
    }
    const clean = (body.path || '').replace(/\\/g, '/');
    const dir = path.posix.dirname(clean) || '/';
    const name = path.posix.basename(clean);
    return this.filesService.updatePermissions(dir, name, perm, body.owner, body.group);
  }

  @Post('permissions')
  permissions(
    @Body()
    body: {
      path: string;
      name?: string;
      mode?: string;
      permission?: string;
      owner?: string;
      group?: string;
    },
  ) {
    return this.chmod(body);
  }

  @Get('download')
  download(@Query('path') filePath: string, @Res() res: Response) {
    const info = this.filesService.getDownloadFileInfo(filePath);
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(info.filename)}"`);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', info.size);
    const stream = fs.createReadStream(info.fullPath);
    stream.pipe(res);
  }
}
