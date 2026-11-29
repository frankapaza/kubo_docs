import { api } from './client';

export const STANDARD = 'NTP-ISO/IEC 29110';

export type ReqStatus = 'CUMPLE' | 'PARCIAL' | 'NO_CUMPLE' | 'NO_APLICA';
export type NcStatus = 'ABIERTA' | 'EN_TRATAMIENTO' | 'VERIFICACION' | 'CERRADA';

export interface DocRef {
  deliverableId: number;
  projectId: number;
  projectName: string;
  nomenclature: string;
  name: string;
  status: string;
}

export interface MatrixRow {
  clause: string;
  process: string;
  title: string;
  description: string;
  evidenceTypes: string[];
  status: ReqStatus | null;
  statusNote: string | null;
  suggested: ReqStatus;
  autoEvidence: { count: number; projects: number; items: DocRef[] };
  evidence: { id: number; kind: 'PROCEDURE' | 'DELIVERABLE' | 'NOTE'; note: string | null; procedure: { id: number; code: string; title: string } | null; deliverable: DocRef | null }[];
  openNonconformities: number;
}

export interface ProcedureRow {
  id: number;
  code: string;
  title: string;
  clause: string | null;
  status: 'BORRADOR' | 'VIGENTE' | 'OBSOLETO';
  version: string | null;
  approvedAt: string | null;
  reads: number;
  staff: number;
  readByMe: boolean;
}

export interface ProcedureVersion {
  id: number;
  version: string;
  contentMd?: string;
  changeNote: string | null;
  createdBy: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  createdAt: string;
}

export interface ProcedureDetail {
  id: number;
  code: string;
  title: string;
  clause: string | null;
  status: ProcedureRow['status'];
  current: ProcedureVersion | null;
  draft: ProcedureVersion | null;
  history: ProcedureVersion[];
  readers: { userId: number; name: string; readAt: string | null }[];
  readByMe: boolean;
}

export interface Nonconformity {
  id: number;
  code: string;
  origin: string;
  type: string;
  clause: string | null;
  description: string;
  rootCause: string | null;
  action: string | null;
  responsibleUserId: number | null;
  responsibleName: string | null;
  dueDate: string | null;
  status: NcStatus;
  effectivenessNote: string | null;
  auditId: number | null;
  overdue: boolean;
  createdAt: string;
}

export interface Audit {
  id: number;
  code: string;
  kind: string;
  plannedDate: string;
  scope: string;
  auditor: string;
  status: 'PLANIFICADA' | 'EJECUTADA' | 'CERRADA';
  summary: string | null;
  findings: number;
  openFindings: number;
}

export interface IsoSummary {
  requirements: number;
  cumple: number;
  parcial: number;
  noCumple: number;
  noAplica: number;
  openNonconformities: number;
  proceduresToRead: number;
}

export const isoApi = {
  summary: () => api.get<IsoSummary>('/iso/summary').then((r) => r.data),
  matrix: () => api.get<MatrixRow[]>('/iso/matrix').then((r) => r.data),
  setStatus: (clause: string, status: ReqStatus, note: string) => api.put(`/iso/matrix/${clause}/status`, { status, note }).then((r) => r.data),
  addEvidence: (clause: string, body: { kind: 'PROCEDURE' | 'NOTE'; procedureId?: number; note?: string }) =>
    api.post(`/iso/matrix/${clause}/evidence`, body).then((r) => r.data),
  removeEvidence: (id: number) => api.delete(`/iso/evidence/${id}`).then((r) => r.data),
  procedures: () => api.get<ProcedureRow[]>('/iso/procedures').then((r) => r.data),
  procedure: (id: number) => api.get<ProcedureDetail>(`/iso/procedures/${id}`).then((r) => r.data),
  createProcedure: (body: { title: string; clause?: string }) => api.post<{ id: number; code: string }>('/iso/procedures', body).then((r) => r.data),
  saveDraft: (id: number, body: { contentMd: string; changeNote?: string }) => api.post(`/iso/procedures/${id}/versions`, body).then((r) => r.data),
  approve: (id: number) => api.post<{ version: string }>(`/iso/procedures/${id}/approve`).then((r) => r.data),
  obsolete: (id: number) => api.post(`/iso/procedures/${id}/obsolete`).then((r) => r.data),
  read: (id: number) => api.post(`/iso/procedures/${id}/read`).then((r) => r.data),
  nonconformities: (status?: string) => api.get<Nonconformity[]>('/iso/nonconformities', { params: status ? { status } : {} }).then((r) => r.data),
  createNc: (body: Record<string, unknown>) => api.post<{ id: number; code: string }>('/iso/nonconformities', body).then((r) => r.data),
  updateNc: (id: number, body: Record<string, unknown>) => api.patch(`/iso/nonconformities/${id}`, body).then((r) => r.data),
  transitionNc: (id: number, to: NcStatus) => api.post(`/iso/nonconformities/${id}/transition`, { to }).then((r) => r.data),
  audits: () => api.get<Audit[]>('/iso/audits').then((r) => r.data),
  createAudit: (body: Record<string, unknown>) => api.post<{ id: number; code: string }>('/iso/audits', body).then((r) => r.data),
  updateAudit: (id: number, body: Record<string, unknown>) => api.patch(`/iso/audits/${id}`, body).then((r) => r.data),
};
