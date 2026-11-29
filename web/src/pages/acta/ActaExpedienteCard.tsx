import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { api } from '../../api/client';
import type { Acta } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { toast } from '../../ui/Toast';

type Target = 'AUTO' | 'ACT_INI' | 'ACT_REU';

function errorText(e: unknown, fallback: string): string {
  const m = (e as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' ') : m ?? fallback;
}

/**
 * «Agregar al expediente»: el acta aprobada pasa al expediente del proyecto
 * como acta de reunión (o acta de inicio), con su nomenclatura, aprobada y,
 * si todas las firmas están completas, firmada.
 */
export default function ActaExpedienteCard({
  acta,
  projectId,
  canLead,
}: {
  acta: Acta & { deliverableId?: number | null };
  projectId: number | undefined;
  canLead: boolean;
}) {
  const qc = useQueryClient();
  const [target, setTarget] = useState<Target>('AUTO');
  const [last, setLast] = useState<string | null>(null);
  const approved = acta.status === 'APPROVED' || acta.status === 'EXPORTED';
  const linked = !!acta.deliverableId;

  const send = useMutation({
    mutationFn: () =>
      api.post<{ nomenclature: string; deliverable: { statusLabel?: string } }>(`/actas/${acta.id}/expediente`, { target }).then((r) => r.data),
    onSuccess: (r) => {
      setLast(r.nomenclature);
      qc.invalidateQueries({ queryKey: ['acta'] });
      qc.invalidateQueries({ queryKey: ['expediente', projectId] });
      toast.success(`En el expediente como ${r.nomenclature}.`);
    },
    onError: (e) => toast.error(errorText(e, 'No se pudo llevar el acta al expediente.')),
  });

  if (!projectId) return null;
  return (
    <Card>
      <CardHeader title="Expediente del proyecto" />
      <CardBody>
        {!approved ? (
          <p className="text-sm text-slate-600">Cuando el acta esté aprobada podrás llevarla al expediente del proyecto, con su nomenclatura y su historial.</p>
        ) : !canLead ? (
          <p className="text-sm text-slate-600">Llevarla al expediente lo hace quien dirige el proyecto (administrador, product owner o scrum master).</p>
        ) : (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-slate-600">
              {linked
                ? 'Esta acta ya está en el expediente. Llevarla otra vez sube una versión nueva al mismo entregable.'
                : 'Crea el entregable en el expediente con el PDF del acta (nomenclatura KUBO-…), aprobado; si todas las firmas están completas, queda firmado.'}
            </p>
            {!linked && (
              <label className="text-xs text-slate-600 flex flex-col gap-1 max-w-sm">
                Registrar como
                <select className="border border-slate-300 rounded-md px-2 py-1.5 text-sm bg-white" value={target} onChange={(e) => setTarget(e.target.value as Target)}>
                  <option value="AUTO">Automático (acta de inicio si la reunión es de inicio)</option>
                  <option value="ACT_REU">Acta de reunión (nueva en el expediente)</option>
                  <option value="ACT_INI">Acta de inicio del proyecto</option>
                </select>
              </label>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <Button loading={send.isPending} onClick={() => send.mutate()}>
                {linked ? 'Actualizar en el expediente' : 'Agregar al expediente'}
              </Button>
              <Link to={`/projects/${projectId}/expediente`} className="text-sm text-kubo-primary hover:underline">
                Ver expediente
              </Link>
              {last && <span className="text-xs text-emerald-700">Guardada como {last}</span>}
            </div>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
