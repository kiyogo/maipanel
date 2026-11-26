import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { User } from './users/user.entity';
import { Log } from './logs/log.entity';

@Injectable()
export class SeedService implements OnApplicationBootstrap {
  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectRepository(Log)  private readonly logRepo: Repository<Log>,
  ) {}

  async onApplicationBootstrap() {
    await this.seedUsers();
    await this.seedSystemLog();
  }

  private async seedUsers() {
    const count = await this.userRepo.count();
    if (count > 0) return;

    const email = process.env.ADMIN_EMAIL || 'admin@minepanel.com';
    const password = process.env.ADMIN_PASSWORD || 'admin123';
    const hash = await bcrypt.hash(password, 10);
    const admin = this.userRepo.create({
      name: 'Administrator',
      email,
      password: hash,
      role: 'Administrator',
      isActive: true,
    });
    await this.userRepo.save(admin);
    console.log(`🌱 [SeedService] Seeded administrator user: ${email}`);
  }

  private async seedSystemLog() {
    const count = await this.logRepo.count();
    if (count > 0) return;

    await this.logRepo.save(
      this.logRepo.create({
        level: 'INFO',
        service: 'system',
        message: 'Hệ thống quản trị Minepanel đã khởi tạo cơ sở dữ liệu thành công',
      }),
    );
  }
}
