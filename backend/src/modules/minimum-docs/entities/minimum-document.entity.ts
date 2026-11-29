import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import type { SubjectType } from '../domain/minimum-docs';

/** Lo que se marcó a mano en la lista de documentos mínimos (migración 047). */
@Entity('minimum_documents')
export class MinimumDocument {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: number;

  @Column({ name: 'subject_type', type: 'varchar', length: 10 })
  subjectType!: SubjectType;

  @Column({ name: 'subject_id', type: 'bigint', unsigned: true })
  subjectId!: number;

  @Column({ type: 'varchar', length: 30 })
  code!: string;

  @Column({ type: 'varchar', length: 10 })
  status!: 'LISTO' | 'NO_APLICA' | 'OCURRIO';

  @Column({ type: 'varchar', length: 1000, nullable: true })
  note!: string | null;

  @Column({ name: 'storage_key', type: 'varchar', length: 255, nullable: true })
  storageKey!: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  filename!: string | null;

  @Column({ name: 'mime_type', type: 'varchar', length: 120, nullable: true })
  mimeType!: string | null;

  @Column({ name: 'size_bytes', type: 'int', unsigned: true, nullable: true })
  sizeBytes!: number | null;

  @Column({ name: 'updated_by_user_id', type: 'bigint', unsigned: true, nullable: true })
  updatedByUserId!: number | null;

  @Column({ name: 'updated_by_client_user_id', type: 'bigint', unsigned: true, nullable: true })
  updatedByClientUserId!: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt!: Date;
}
