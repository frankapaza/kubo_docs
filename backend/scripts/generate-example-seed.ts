/**
 * Genera backend/sql/migrations/049_ejemplo_ce_ticket.sql: llena, una sola
 * vez, el expediente del proyecto CE-TICKET (el sistema de tickets) con el
 * contenido de ejemplo de example-project.content.ts.
 *
 *   npx ts-node --transpile-only scripts/generate-example-seed.ts
 */
import { writeFileSync } from 'fs';
import { join } from 'path';

import { DEFAULT_TEMPLATES, sectionsFromTemplate } from '../src/modules/projects/expediente/deliverable-document';
import { EXAMPLE_DOCS } from '../src/modules/projects/expediente/example-project.content';

const PROJECT_CODE = 'CE-TICKET';
const SEED = 'ejemplo-ce-ticket';
const NOTE = 'Ejemplo del sistema de tickets: revisar y ajustar antes de aprobar';

const sql = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "''")}'`;

const inserts = Object.entries(EXAMPLE_DOCS).map(([type, bodies]) => {
  const sections = sectionsFromTemplate(DEFAULT_TEMPLATES[type]).map((s) => ({ ...s, body: bodies[s.title] ?? s.body }));
  const json = JSON.stringify({ sections });
  return `    INSERT INTO project_deliverable_versions (deliverable_id, action, version_major, version_minor, note, content_json, actor_user_id)
      SELECT d.id, 'E', 0, 1, ${sql(NOTE)}, ${sql(json)}, actor
      FROM project_deliverables d
      WHERE d.project_id = pid AND d.type = ${sql(type)} AND d.from_catalog = 1
        AND d.status = 'PENDIENTE' AND d.version_major = 0 AND d.version_minor = 0
        AND NOT EXISTS (SELECT 1 FROM project_deliverable_versions v WHERE v.deliverable_id = d.id);`;
});

const out = `-- =========================================================================
--  Migración 049 — Ejemplo real: expediente del proyecto ${PROJECT_CODE}
-- =========================================================================
--  Llena UNA SOLA VEZ los entregables pendientes del proyecto ${PROJECT_CODE}
--  (el sistema de tickets de Kubo Platform) con documentos redactados con
--  datos reales del sistema, en borrador (V0.1) para revisar y aprobar.
--  - Solo entregables del catálogo en PENDIENTE y sin versiones: lo trabajado
--    no se toca.
--  - Si el proyecto no existe o aún no tiene tipo de trabajo, no hace nada
--    (y lo intenta en el siguiente despliegue).
--  - Queda registrado en data_seeds para no repetirse.
--  Generado con backend/scripts/generate-example-seed.ts; no editar a mano.
-- =========================================================================

USE kubo_devdocs;

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS data_seeds (
  name        VARCHAR(80) NOT NULL PRIMARY KEY,
  applied_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP PROCEDURE IF EXISTS kubo_seed_049;
DELIMITER //
CREATE PROCEDURE kubo_seed_049()
BEGIN
  DECLARE pid BIGINT UNSIGNED;
  DECLARE actor BIGINT UNSIGNED;
  IF NOT EXISTS (SELECT 1 FROM data_seeds WHERE name = ${sql(SEED)}) THEN
    SET pid = (SELECT id FROM projects WHERE code = ${sql(PROJECT_CODE)} AND work_type IS NOT NULL LIMIT 1);
    SET actor = (SELECT created_by FROM projects WHERE id = pid);
    IF pid IS NOT NULL THEN
${inserts.join('\n')}
    UPDATE project_deliverables d
      SET d.status = 'BORRADOR', d.version_minor = 1
      WHERE d.project_id = pid AND d.status = 'PENDIENTE' AND d.version_major = 0 AND d.version_minor = 0
        AND EXISTS (SELECT 1 FROM project_deliverable_versions v WHERE v.deliverable_id = d.id AND v.content_json IS NOT NULL);
    INSERT INTO data_seeds (name) VALUES (${sql(SEED)});
    END IF;
  END IF;
END //
DELIMITER ;

CALL kubo_seed_049();
DROP PROCEDURE IF EXISTS kubo_seed_049;
`;

writeFileSync(join(__dirname, '..', 'sql', 'migrations', '049_ejemplo_ce_ticket.sql'), out);
console.log('ok', inserts.length, 'tipos');
