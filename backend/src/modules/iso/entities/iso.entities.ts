import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import type { NcStatus } from '../domain/iso';

/** Entidades del módulo de calidad (migración 048). */

@Entity('iso_procedures')
export class IsoProcedure {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: number;

  @Column({ type: 'varchar', length: 20 })
  code!: string;

  @Column({ type: 'varchar', length: 200 })
  title!: string;

  @Column({ type: 'varchar', length: 40 })
  standard!: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  clause!: string | null;

  @Column({ name: 'owner_user_id', type: 'bigint', unsigned: true, nullable: true })
  ownerUserId!: number | null;

  @Column({ type: 'varchar', length: 10, default: 'BORRADOR' })
  status!: 'BORRADOR' | 'VIGENTE' | 'OBSOLETO';

  @Column({ name: 'current_version_id', type: 'bigint', unsigned: true, nullable: true })
  currentVersionId!: number | null;

  @Column({ name: 'created_by', type: 'bigint', unsigned: true, nullable: true })
  createdBy!: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt!: Date;
}

@Entity('iso_procedure_versions')
export class IsoProcedureVersion {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: number;

  @Column({ name: 'procedure_id', type: 'bigint', unsigned: true })
  procedureId!: number;

  @Column({ name: 'version_major', type: 'int', unsigned: true })
  versionMajor!: number;

  @Column({ name: 'version_minor', type: 'int', unsigned: true })
  versionMinor!: number;

  @Column({ name: 'content_md', type: 'mediumtext' })
  contentMd!: string;

  @Column({ name: 'change_note', type: 'varchar', length: 1000, nullable: true })
  changeNote!: string | null;

  @Column({ name: 'created_by', type: 'bigint', unsigned: true, nullable: true })
  createdBy!: number | null;

  @Column({ name: 'approved_by', type: 'bigint', unsigned: true, nullable: true })
  approvedBy!: number | null;

  @Column({ name: 'approved_at', type: 'datetime', precision: 3, nullable: true })
  approvedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;
}

@Entity('iso_procedure_reads')
export class IsoProcedureRead {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: number;

  @Column({ name: 'version_id', type: 'bigint', unsigned: true })
  versionId!: number;

  @Column({ name: 'user_id', type: 'bigint', unsigned: true })
  userId!: number;

  @CreateDateColumn({ name: 'read_at', type: 'datetime', precision: 3 })
  readAt!: Date;
}

@Entity('iso_requirement_status')
export class IsoRequirementStatus {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: number;

  @Column({ type: 'varchar', length: 40 })
  standard!: string;

  @Column({ type: 'varchar', length: 20 })
  clause!: string;

  @Column({ type: 'varchar', length: 10 })
  status!: string;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  note!: string | null;

  @Column({ name: 'updated_by', type: 'bigint', unsigned: true, nullable: true })
  updatedBy!: number | null;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt!: Date;
}

@Entity('iso_evidence')
export class IsoEvidence {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: number;

  @Column({ type: 'varchar', length: 40 })
  standard!: string;

  @Column({ type: 'varchar', length: 20 })
  clause!: string;

  @Column({ type: 'varchar', length: 12 })
  kind!: 'PROCEDURE' | 'DELIVERABLE' | 'NOTE';

  @Column({ name: 'procedure_id', type: 'bigint', unsigned: true, nullable: true })
  procedureId!: number | null;

  @Column({ name: 'deliverable_id', type: 'bigint', unsigned: true, nullable: true })
  deliverableId!: number | null;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  note!: string | null;

  @Column({ name: 'created_by', type: 'bigint', unsigned: true, nullable: true })
  createdBy!: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;
}

@Entity('iso_audits')
export class IsoAudit {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: number;

  @Column({ type: 'varchar', length: 20 })
  code!: string;

  @Column({ type: 'varchar', length: 40 })
  standard!: string;

  @Column({ type: 'varchar', length: 10, default: 'INTERNA' })
  kind!: string;

  @Column({ name: 'planned_date', type: 'date' })
  plannedDate!: string;

  @Column({ type: 'varchar', length: 1000 })
  scope!: string;

  @Column({ type: 'varchar', length: 180 })
  auditor!: string;

  @Column({ type: 'varchar', length: 12, default: 'PLANIFICADA' })
  status!: string;

  @Column({ type: 'text', nullable: true })
  summary!: string | null;

  @Column({ name: 'created_by', type: 'bigint', unsigned: true, nullable: true })
  createdBy!: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt!: Date;
}

@Entity('iso_nonconformities')
export class IsoNonconformity {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: number;

  @Column({ type: 'varchar', length: 20 })
  code!: string;

  @Column({ type: 'varchar', length: 12 })
  origin!: string;

  @Column({ type: 'varchar', length: 12 })
  type!: string;

  @Column({ type: 'varchar', length: 40 })
  standard!: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  clause!: string | null;

  @Column({ type: 'text' })
  description!: string;

  @Column({ name: 'root_cause', type: 'text', nullable: true })
  rootCause!: string | null;

  @Column({ type: 'text', nullable: true })
  action!: string | null;

  @Column({ name: 'responsible_user_id', type: 'bigint', unsigned: true, nullable: true })
  responsibleUserId!: number | null;

  @Column({ name: 'due_date', type: 'date', nullable: true })
  dueDate!: string | null;

  @Column({ type: 'varchar', length: 14, default: 'ABIERTA' })
  status!: NcStatus;

  @Column({ name: 'effectiveness_note', type: 'text', nullable: true })
  effectivenessNote!: string | null;

  @Column({ name: 'closed_at', type: 'datetime', precision: 3, nullable: true })
  closedAt!: Date | null;

  @Column({ name: 'audit_id', type: 'bigint', unsigned: true, nullable: true })
  auditId!: number | null;

  @Column({ name: 'created_by', type: 'bigint', unsigned: true, nullable: true })
  createdBy!: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt!: Date;
}
