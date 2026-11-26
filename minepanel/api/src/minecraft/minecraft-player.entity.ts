import { Entity, PrimaryColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('minecraft_players')
export class MinecraftPlayer {
  @PrimaryColumn()
  uuid: string;

  @Column()
  name: string;

  @Column({ default: 25 })
  ping: number;

  @Column({ default: '0h 00m' })
  playtime: string;

  @Column({ default: 'Overworld' })
  dimension: string;

  @Column({ default: false })
  isOp: boolean;

  @Column({ default: true })
  isOnline: boolean;

  @Column({ type: 'float', default: 20 })
  health: number;

  @Column({ default: 20 })
  food: number;

  @Column({ default: 0 })
  xpLevel: number;

  @Column({ type: 'float', default: 0 })
  xpProgress: number;

  @Column({ default: 'survival' })
  gamemode: 'survival' | 'creative' | 'adventure' | 'spectator';

  @Column({ type: 'float', default: 0 })
  posX: number;

  @Column({ type: 'float', default: 64 })
  posY: number;

  @Column({ type: 'float', default: 0 })
  posZ: number;

  @Column({ default: false })
  flyMode: boolean;

  @Column({ default: false })
  godMode: boolean;

  @Column({ type: 'text', default: '[]' })
  inventoryJson: string;

  @Column({ type: 'text', default: '[]' })
  enderChestJson: string;

  @Column({ type: 'text', default: '[]' })
  customMetaJson: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
