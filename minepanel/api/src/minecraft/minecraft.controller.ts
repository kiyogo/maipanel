import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { MinecraftService } from './minecraft.service';

@Controller('minecraft')
@UseGuards(JwtAuthGuard)
export class MinecraftController {
  constructor(private readonly minecraftService: MinecraftService) {}

  @Get('status')
  async getStatus() {
    return this.minecraftService.getStatus();
  }

  @Post('start')
  async startServer() {
    return this.minecraftService.startServer();
  }

  @Post('stop')
  async stopServer() {
    return this.minecraftService.stopServer();
  }

  @Post('restart')
  async restartServer() {
    return this.minecraftService.restartServer();
  }

  @Post('kill')
  async killServer() {
    return this.minecraftService.killServer();
  }

  @Get('console/logs')
  async getConsoleLogs(@Query('limit') limit?: string) {
    const parsedLimit = limit ? parseInt(limit, 10) : 200;
    return this.minecraftService.getConsoleLogs(isNaN(parsedLimit) ? 200 : parsedLimit);
  }

  @Post('console/command')
  async sendConsoleCommand(@Body() body: { command: string }) {
    return this.minecraftService.sendConsoleCommand(body.command);
  }

  @Get('config')
  async getConfig() {
    return this.minecraftService.getServerProperties();
  }

  @Patch('config')
  async updateConfig(@Body() body: Record<string, any>) {
    return this.minecraftService.updateServerProperties(body);
  }

  @Post('config/reset')
  async resetConfig() {
    return this.minecraftService.resetServerProperties();
  }

  @Post('software/install')
  async installSoftware(
    @Body()
    body: {
      id: string;
      name: string;
      category: 'java' | 'bedrock';
      version: string;
    },
  ) {
    return this.minecraftService.installSoftwareCore(body);
  }

  @Get('players')
  async getPlayers() {
    return this.minecraftService.getAllPlayers();
  }

  @Get('players/:uuid')
  async getPlayer(@Param('uuid') uuid: string) {
    return this.minecraftService.getPlayerByUuid(uuid);
  }

  @Patch('players/:uuid')
  async updatePlayer(@Param('uuid') uuid: string, @Body() body: any) {
    return this.minecraftService.updatePlayerDetail(uuid, body);
  }

  @Post('players/:uuid/op')
  async toggleOp(@Param('uuid') uuid: string) {
    return this.minecraftService.togglePlayerOp(uuid);
  }

  @Post('players/:uuid/kick')
  async kickPlayer(@Param('uuid') uuid: string, @Body() body?: { reason?: string }) {
    return this.minecraftService.kickPlayer(uuid, body?.reason);
  }

  @Post('players/:uuid/action')
  async executePlayerAction(
    @Param('uuid') uuid: string,
    @Body() body: { action: 'heal' | 'kill' | 'respawn' | 'tp_spawn' },
  ) {
    return this.minecraftService.executePlayerAction(uuid, body.action);
  }

  @Post('players/batch')
  async batchPlayerAction(
    @Body() body: { uuids: string[]; action: 'op' | 'kick' | 'ban' },
  ) {
    return this.minecraftService.executePlayerBatch(body.action, body.uuids);
  }

  @Get('whitelist')
  async getWhitelist() {
    return this.minecraftService.getWhitelist();
  }

  @Post('whitelist')
  async addWhitelist(@Body() body: { name: string }) {
    return this.minecraftService.addWhitelist(body.name);
  }

  @Delete('whitelist/:name')
  async removeWhitelist(@Param('name') name: string) {
    return this.minecraftService.removeWhitelist(name);
  }

  @Get('bans')
  async getBans() {
    return this.minecraftService.getBans();
  }

  @Post('bans')
  async banPlayer(@Body() body: { name: string; reason?: string }) {
    return this.minecraftService.addBan(body.name, body.reason);
  }

  @Delete('bans/:name')
  async pardonPlayer(@Param('name') name: string) {
    return this.minecraftService.removeBan(name);
  }

  @Get('plugins')
  async getPlugins() {
    return this.minecraftService.getInstalledPlugins();
  }

  @Post('plugins/install')
  async installPlugin(
    @Body()
    body: {
      id?: string;
      name: string;
      version: string;
      author: string;
      desc?: string;
      imageUrl?: string;
    },
  ) {
    return this.minecraftService.installPlugin(body);
  }

  @Post('plugins/upload')
  async uploadPlugin(@Body() body: { filename: string; contentBase64: string }) {
    return this.minecraftService.uploadPluginJar(body.filename, body.contentBase64);
  }

  @Patch('plugins/:key/toggle')
  async togglePlugin(@Param('key') key: string, @Body() body: { status: boolean }) {
    return this.minecraftService.togglePlugin(key, body.status);
  }

  @Delete('plugins/:key')
  async deletePlugin(@Param('key') key: string) {
    return this.minecraftService.uninstallPlugin(key);
  }

  @Post('plugins/batch')
  async batchPluginAction(
    @Body() body: { keys: string[]; action: 'enable' | 'disable' | 'uninstall' },
  ) {
    return this.minecraftService.executePluginBatch(body.action, body.keys);
  }

  @Get('plugins/:key/config')
  async getPluginConfig(@Param('key') key: string) {
    return this.minecraftService.getPluginConfig(key);
  }

  @Put('plugins/:key/config')
  async savePluginConfig(@Param('key') key: string, @Body() body: { content: string }) {
    return this.minecraftService.savePluginConfig(key, body.content);
  }

  @Get('backups')
  async getBackups() {
    return this.minecraftService.listBackups();
  }

  @Post('backups')
  async createBackup(@Body() body?: { type?: 'Thủ công' | 'Tự động'; filename?: string }) {
    return this.minecraftService.createBackup(body?.type || 'Thủ công', body?.filename);
  }

  @Post('backups/:filename/restore')
  async restoreBackup(@Param('filename') filename: string) {
    return this.minecraftService.restoreBackup(filename);
  }

  @Delete('backups/:filename')
  async deleteBackup(@Param('filename') filename: string) {
    return this.minecraftService.deleteBackup(filename);
  }

  @Post('backups/batch-delete')
  async batchDeleteBackups(@Body() body: { filenames: string[] }) {
    return this.minecraftService.batchDeleteBackups(body.filenames);
  }

  @Post('backups/cleanup')
  async cleanupBackups(@Body() body?: { keepLatest?: number }) {
    return this.minecraftService.cleanupOldBackups(body?.keepLatest ?? 2);
  }

  @Get('backups/:filename/download')
  async downloadBackup(@Param('filename') filename: string, @Res() res: Response) {
    const info = this.minecraftService.getBackupDownloadInfo(filename);
    res.download(info.fullPath, info.filename);
  }
}
