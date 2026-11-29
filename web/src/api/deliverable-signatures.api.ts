import { api } from './client';

/** Firmas del acta de capacitación y del acta de aprobación de prototipos. */
export interface DeliverableSignatureView {
  id: number;
  signerName: string;
  signerRole: string | null;
  signerDocument: string | null;
  signerEmail: string | null;
  method: 'IN_PERSON' | 'REMOTE';
  status: 'FIRMADA' | 'PENDIENTE' | 'VENCIDA';
  version: string;
  signedAt: string | null;
  expiresAt: string | null;
}

export interface DeliverableSignatures {
  signable: boolean;
  canSign: boolean;
  status: string;
  version: string;
  signatures: DeliverableSignatureView[];
}

const base = (projectId: number, id: number) => `/projects/${projectId}/expediente/deliverables/${id}/signatures`;

export const deliverableSignaturesApi = {
  list: (projectId: number, id: number) => api.get<DeliverableSignatures>(base(projectId, id)).then((r) => r.data),
  inPerson: (projectId: number, id: number, body: { signerName: string; signerRole?: string; signerDocument?: string; signaturePng: string }) =>
    api.post<DeliverableSignatures>(`${base(projectId, id)}/in-person`, body).then((r) => r.data),
  remote: (projectId: number, id: number, body: { signerName: string; signerRole?: string; signerEmail: string }) =>
    api.post<DeliverableSignatures>(`${base(projectId, id)}/remote`, body).then((r) => r.data),
  cancel: (projectId: number, id: number, signatureId: number) =>
    api.delete<DeliverableSignatures>(`${base(projectId, id)}/${signatureId}`).then((r) => r.data),
};

export interface PublicDeliverableSign {
  signerName: string;
  signerRole: string | null;
  deliverable: string;
  nomenclature: string;
  projectName: string;
  expiresAt: string | null;
}

/** Enlace del correo (sin sesión). */
export const deliverableSignPublicApi = {
  preview: (token: string) => api.get<PublicDeliverableSign>(`/deliverable-sign/${encodeURIComponent(token)}`).then((r) => r.data),
  pdfUrl: (token: string) => `${api.defaults.baseURL}/deliverable-sign/${encodeURIComponent(token)}/pdf`,
  sign: (token: string, body: { signaturePng: string; signerDocument?: string }) =>
    api.post<{ ok: true; signerName: string; signedAt: string }>(`/deliverable-sign/${encodeURIComponent(token)}/sign`, body).then((r) => r.data),
};
