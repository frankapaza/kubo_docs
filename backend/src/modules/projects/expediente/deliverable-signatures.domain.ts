import { IsNull, Not, Repository } from 'typeorm';

import { DeliverableSignature } from './entities/deliverable-signature.entity';

/** Entregables que se firman en el sistema: capacitación (asistentes) y aprobación de prototipos (cliente). */
export const SIGNABLE_TYPES = ['ACT-CAP', 'ACT-APRO'];

/** Firma lista para el PDF (con el trazo). */
export interface PdfSignature {
  signerName: string;
  signerRole: string | null;
  signerDocument: string | null;
  method: 'IN_PERSON' | 'REMOTE';
  signedAt: Date;
  png: Buffer;
}

export function sameVersion(r: { versionMajor: number; versionMinor: number }, d: { versionMajor: number; versionMinor: number }): boolean {
  return Number(r.versionMajor) === Number(d.versionMajor) && Number(r.versionMinor) === Number(d.versionMinor);
}

/** Firmas registradas de la versión vigente, con su trazo, para el PDF. */
export async function signaturesForPdf(
  repo: Repository<DeliverableSignature>,
  d: { id: number; type: string; versionMajor: number; versionMinor: number },
): Promise<PdfSignature[]> {
  if (!SIGNABLE_TYPES.includes(d.type)) return [];
  const rows = await repo.find({
    where: { deliverableId: d.id, signedAt: Not(IsNull()) },
    select: {
      id: true,
      deliverableId: true,
      versionMajor: true,
      versionMinor: true,
      signerName: true,
      signerRole: true,
      signerDocument: true,
      method: true,
      signedAt: true,
      signaturePng: true,
    },
    order: { id: 'ASC' },
  });
  return rows
    .filter((r) => sameVersion(r, d) && r.signaturePng)
    .map((r) => ({
      signerName: r.signerName,
      signerRole: r.signerRole,
      signerDocument: r.signerDocument,
      method: r.method,
      signedAt: r.signedAt!,
      png: r.signaturePng!,
    }));
}
