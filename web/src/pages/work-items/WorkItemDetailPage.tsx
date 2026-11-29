import { Link, Navigate, useParams } from 'react-router-dom';

import WorkItemPanel from './WorkItemPanel';

/**
 * Pantalla propia de un requerimiento (`/work-items/:id`), como la de un
 * ticket: el contenido a la izquierda y estado, responsables y documentos
 * mínimos a la derecha. Se puede compartir por enlace.
 */
export default function WorkItemDetailPage() {
  const id = Number(useParams().workItemId);
  if (!Number.isInteger(id) || id <= 0) return <Navigate to="/work-items" replace />;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <Link to="/work-items" style={{ fontSize: 13, color: 'var(--k-muted)', textDecoration: 'none' }}>
        ← Requerimientos
      </Link>
      <WorkItemPanel key={id} workItemId={id} variant="page" />
    </div>
  );
}
