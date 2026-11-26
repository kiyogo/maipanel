import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { User } from './user.entity';
import { CreateUserDto, UpdateUserDto, UpdateProfileDto } from './user.dto';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly repo: Repository<User>,
  ) {}

  async findAll(): Promise<Omit<User, 'password'>[]> {
    const users = await this.repo.find({ order: { createdAt: 'DESC' } });
    return users.map(({ password: _, ...u }) => u as Omit<User, 'password'>);
  }

  async findOneEntity(id: string): Promise<User> {
    const user = await this.repo.findOneBy({ id });
    if (!user) throw new NotFoundException(`Không tìm thấy người dùng #${id}`);
    return user;
  }

  async findOne(id: string): Promise<Omit<User, 'password'>> {
    const user = await this.findOneEntity(id);
    const { password: _, ...result } = user;
    return result as Omit<User, 'password'>;
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.repo.findOneBy({ email: email.trim() });
  }

  async create(dto: CreateUserDto): Promise<Omit<User, 'password'>> {
    const existing = await this.findByEmail(dto.email);
    if (existing) throw new ConflictException('Email đã được sử dụng');

    const hash = await bcrypt.hash(dto.password, 10);
    const user = this.repo.create({ ...dto, password: hash });
    const saved = await this.repo.save(user);
    const { password: _, ...result } = saved;
    return result as Omit<User, 'password'>;
  }

  async update(id: string, dto: UpdateUserDto): Promise<Omit<User, 'password'>> {
    const user = await this.findOneEntity(id);
    if (dto.name !== undefined) user.name = dto.name;
    if (dto.role !== undefined) user.role = dto.role;
    if (dto.isActive !== undefined) user.isActive = dto.isActive;
    if (dto.password) {
      user.password = await bcrypt.hash(dto.password, 10);
    }
    const saved = await this.repo.save(user);
    const { password: _, ...result } = saved;
    return result as Omit<User, 'password'>;
  }

  async updateProfile(id: string, dto: UpdateProfileDto): Promise<Omit<User, 'password'>> {
    const user = await this.findOneEntity(id);
    if (dto.name && dto.name.trim()) {
      user.name = dto.name.trim();
    }
    if (dto.newPassword) {
      if (!dto.currentPassword) {
        throw new BadRequestException('Vui lòng nhập mật khẩu hiện tại');
      }
      const match = await bcrypt.compare(dto.currentPassword, user.password);
      if (!match) {
        throw new BadRequestException('Mật khẩu hiện tại không đúng');
      }
      user.password = await bcrypt.hash(dto.newPassword, 10);
    }
    const saved = await this.repo.save(user);
    const { password: _, ...result } = saved;
    return result as Omit<User, 'password'>;
  }

  async remove(id: string): Promise<void> {
    const user = await this.findOneEntity(id);
    await this.repo.remove(user);
  }

  async updateLastLogin(id: string): Promise<void> {
    await this.repo.update(id, { lastLoginAt: new Date() });
  }
}
