-- =========================================================================
--  Migración 053 — Mediciones de ruta tipo WinMTR desde la sonda de oficina
-- =========================================================================
--  monitor_route_traces: cada pedido de medición (automático al abrirse un
--  incidente o manual desde la web), lo que midió la sonda salto por salto y
--  su estado. La sonda toma los pendientes en el `sync` y devuelve el
--  resultado; la web lo muestra y lo copia en el formato que pide el
--  proveedor (WinMTR).
--
--  Idempotente: CREATE TABLE IF NOT EXISTS. No borra ni vacía nada.
-- =========================================================================

USE kubo_devdocs;

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS monitor_route_traces (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  probe_id      BIGINT UNSIGNED NOT NULL,
  service_id    BIGINT UNSIGNED NOT NULL,
  incident_id   BIGINT UNSIGNED NULL,
  trigger_kind  VARCHAR(10)     NOT NULL COMMENT 'INCIDENT | MANUAL',
  target        VARCHAR(500)    NOT NULL,
  duration_sec  INT UNSIGNED    NOT NULL,
  status        VARCHAR(12)     NOT NULL DEFAULT 'PENDIENTE' COMMENT 'PENDIENTE | EN_CURSO | LISTO | FALLIDO',
  requested_by  BIGINT UNSIGNED NULL,
  requested_at  DATETIME(3)     NOT NULL,
  taken_at      DATETIME(3)     NULL,
  started_at    DATETIME(3)     NULL,
  finished_at   DATETIME(3)     NULL,
  resolved_ip   VARCHAR(45)     NULL,
  hops          JSON            NULL,
  error         VARCHAR(500)    NULL,
  evidence_id   BIGINT UNSIGNED NULL,
  KEY ix_route_traces_probe_status (probe_id, status),
  KEY ix_route_traces_service (service_id, id),
  KEY ix_route_traces_incident (incident_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
