import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MinecraftPlayer } from './minecraft-player.entity';
import { MinecraftService } from './minecraft.service';
import { MinecraftController } from './minecraft.controller';
import { FilesModule } from '../files/files.module';
import { LogsModule } from '../logs/logs.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([MinecraftPlayer]),
    FilesModule,
    LogsModule,
  ],
  providers: [MinecraftService],
  controllers: [MinecraftController],
  exports: [MinecraftService],
})
export class MinecraftModule {}
