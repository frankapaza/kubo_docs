import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

export type RouteTraceStatus = 'PENDIENTE' | 'EN_CURSO' | 'LISTO' | 'FALLIDO';
export type RouteTraceTrigger = 'INCIDENT' | 'MANUAL';

/** Un salto medido (lo que devuelve la sonda). */
export interface StoredRouteHop {
  hop: number;
  ip: string | null;
  host: string | null;
  sent: number;
  recv: number;
  bestMs: number;
  avgMs: number;
  worstMs: number;
  lastMs: number;
}

/** Medición de ruta tipo WinMTR desde la sonda de oficina (migración 053). */
@Entity('monitor_route_traces')
export class MonitorRouteTrace {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: number;

  @Column({ name: 'probe_id', type: 'bigint', unsigned: true })
  probeId!: number;

  @Column({ name: 'service_id', type: 'bigint', unsigned: true })
  serviceId!: number;

  @Column({ name: 'incident_id', type: 'bigint', unsigned: true, nullable: true })
  incidentId!: number | null;

  @Column({ name: 'trigger_kind', type: 'varchar', length: 10 })
  trigger!: RouteTraceTrigger;

  @Column({ type: 'varchar', length: 500 })
  target!: string;

  @Column({ name: 'duration_sec', type: 'int', unsigned: true })
  durationSec!: number;

  @Column({ type: 'varchar', length: 12, default: 'PENDIENTE' })
  status!: RouteTraceStatus;

  @Column({ name: 'requested_by', type: 'bigint', unsigned: true, nullable: true })
  requestedBy!: number | null;

  @Column({ name: 'requested_at', type: 'datetime', precision: 3 })
  requestedAt!: Date;

  @Column({ name: 'taken_at', type: 'datetime', precision: 3, nullable: true })
  takenAt!: Date | null;

  @Column({ name: 'started_at', type: 'datetime', precision: 3, nullable: true })
  startedAt!: Date | null;

  @Column({ name: 'finished_at', type: 'datetime', precision: 3, nullable: true })
  finishedAt!: Date | null;

  @Column({ name: 'resolved_ip', type: 'varchar', length: 45, nullable: true })
  resolvedIp!: string | null;

  @Column({ type: 'json', nullable: true })
  hops!: StoredRouteHop[] | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  error!: string | null;

  @Column({ name: 'evidence_id', type: 'bigint', unsigned: true, nullable: true })
  evidenceId!: number | null;
}
