import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

/** Firma de un entregable (capacitación o prototipos) sobre su versión aprobada. Migración 051. */
@Entity('deliverable_signatures')
export class DeliverableSignature {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: number;

  @Column({ name: 'deliverable_id', type: 'bigint', unsigned: true })
  deliverableId!: number;

  @Column({ name: 'version_major', type: 'int', unsigned: true })
  versionMajor!: number;

  @Column({ name: 'version_minor', type: 'int', unsigned: true })
  versionMinor!: number;

  @Column({ name: 'signer_name', type: 'varchar', length: 180 })
  signerName!: string;

  @Column({ name: 'signer_role', type: 'varchar', length: 120, nullable: true })
  signerRole!: string | null;

  @Column({ name: 'signer_document', type: 'varchar', length: 40, nullable: true })
  signerDocument!: string | null;

  @Column({ name: 'signer_email', type: 'varchar', length: 180, nullable: true })
  signerEmail!: string | null;

  @Column({ type: 'varchar', length: 10 })
  method!: 'IN_PERSON' | 'REMOTE';

  @Column({ name: 'signature_png', type: 'mediumblob', nullable: true, select: false })
  signaturePng?: Buffer | null;

  @Column({ name: 'signature_hash', type: 'char', length: 64, nullable: true })
  signatureHash!: string | null;

  @Column({ name: 'token_hash', type: 'char', length: 64, nullable: true, select: false })
  tokenHash?: string | null;

  @Column({ name: 'token_expires_at', type: 'datetime', nullable: true })
  tokenExpiresAt!: Date | null;

  @Column({ name: 'signed_at', type: 'datetime', precision: 3, nullable: true })
  signedAt!: Date | null;

  @Column({ name: 'ip_address', type: 'varchar', length: 64, nullable: true })
  ipAddress!: string | null;

  @Column({ name: 'created_by', type: 'bigint', unsigned: true, nullable: true })
  createdBy!: number | null;

  @CreateDateColumn({ name: 'created_at', precision: 3 })
  createdAt!: Date;
}
