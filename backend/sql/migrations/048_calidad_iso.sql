-- =========================================================================
--  Migración 048 — Calidad (ISO): procedimientos, matriz, no conformidades
--  y auditorías. Genérico por norma; empieza con NTP-ISO/IEC 29110.
-- =========================================================================
--  - iso_procedures / iso_procedure_versions / iso_procedure_reads:
--    procedimientos internos con versiones (x.y), aprobación y «leído».
--  - iso_requirement_status / iso_evidence: matriz requisito → evidencia
--    (estado por requisito y evidencias enlazadas: procedimiento, entregable
--    del expediente o nota). Los requisitos de cada norma viven en el código.
--  - iso_audits / iso_nonconformities: auditorías y no conformidades con
--    causa raíz, acción y verificación de eficacia.
--  Spec: docs/superpowers/specs/2026-11-28-metodologia-ia-hoja-de-ruta-design.md
--
--  Idempotente: CREATE TABLE IF NOT EXISTS. No borra ni vacía nada.
-- =========================================================================

USE kubo_devdocs;

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS iso_procedures (
  id                  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  code                VARCHAR(20)     NOT NULL COMMENT 'PR-01, PR-02...',
  title               VARCHAR(200)    NOT NULL,
  standard            VARCHAR(40)     NOT NULL,
  clause              VARCHAR(20)     NULL COMMENT 'requisito al que responde (PM.1, SI.5...)',
  owner_user_id       BIGINT UNSIGNED NULL,
  status              VARCHAR(10)     NOT NULL DEFAULT 'BORRADOR' COMMENT 'BORRADOR | VIGENTE | OBSOLETO',
  current_version_id  BIGINT UNSIGNED NULL COMMENT 'versión aprobada vigente',
  created_by          BIGINT UNSIGNED NULL,
  created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_iso_procedures_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS iso_procedure_versions (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  procedure_id    BIGINT UNSIGNED NOT NULL,
  version_major   INT UNSIGNED    NOT NULL,
  version_minor   INT UNSIGNED    NOT NULL,
  content_md      MEDIUMTEXT      NOT NULL,
  change_note     VARCHAR(1000)   NULL,
  created_by      BIGINT UNSIGNED NULL,
  approved_by     BIGINT UNSIGNED NULL,
  approved_at     DATETIME(3)     NULL,
  created_at      DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_iso_procedure_versions_procedure (procedure_id, id),
  UNIQUE KEY uq_iso_procedure_versions_number (procedure_id, version_major, version_minor),
  CONSTRAINT fk_iso_procedure_versions_procedure FOREIGN KEY (procedure_id)
    REFERENCES iso_procedures (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS iso_procedure_reads (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  version_id  BIGINT UNSIGNED NOT NULL,
  user_id     BIGINT UNSIGNED NOT NULL,
  read_at     DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_iso_procedure_reads (version_id, user_id),
  CONSTRAINT fk_iso_procedure_reads_version FOREIGN KEY (version_id)
    REFERENCES iso_procedure_versions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS iso_requirement_status (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  standard    VARCHAR(40)     NOT NULL,
  clause      VARCHAR(20)     NOT NULL,
  status      VARCHAR(10)     NOT NULL COMMENT 'CUMPLE | PARCIAL | NO_CUMPLE | NO_APLICA',
  note        VARCHAR(1000)   NULL,
  updated_by  BIGINT UNSIGNED NULL,
  updated_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_iso_requirement_status (standard, clause)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS iso_evidence (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  standard        VARCHAR(40)     NOT NULL,
  clause          VARCHAR(20)     NOT NULL,
  kind            VARCHAR(12)     NOT NULL COMMENT 'PROCEDURE | DELIVERABLE | NOTE',
  procedure_id    BIGINT UNSIGNED NULL,
  deliverable_id  BIGINT UNSIGNED NULL,
  note            VARCHAR(1000)   NULL,
  created_by      BIGINT UNSIGNED NULL,
  created_at      DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_iso_evidence_clause (standard, clause)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS iso_audits (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  code          VARCHAR(20)     NOT NULL COMMENT 'AU-0001',
  standard      VARCHAR(40)     NOT NULL,
  kind          VARCHAR(10)     NOT NULL DEFAULT 'INTERNA' COMMENT 'INTERNA | EXTERNA',
  planned_date  DATE            NOT NULL,
  scope         VARCHAR(1000)   NOT NULL,
  auditor       VARCHAR(180)    NOT NULL,
  status        VARCHAR(12)     NOT NULL DEFAULT 'PLANIFICADA' COMMENT 'PLANIFICADA | EJECUTADA | CERRADA',
  summary       TEXT            NULL,
  created_by    BIGINT UNSIGNED NULL,
  created_at    DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at    DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_iso_audits_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS iso_nonconformities (
  id                    BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  code                  VARCHAR(20)     NOT NULL COMMENT 'NC-0001',
  origin                VARCHAR(12)     NOT NULL COMMENT 'AUDITORIA | INTERNA | CLIENTE',
  type                  VARCHAR(12)     NOT NULL COMMENT 'MAYOR | MENOR | OBSERVACION | MEJORA',
  standard              VARCHAR(40)     NOT NULL,
  clause                VARCHAR(20)     NULL,
  description           TEXT            NOT NULL,
  root_cause            TEXT            NULL,
  action                TEXT            NULL,
  responsible_user_id   BIGINT UNSIGNED NULL,
  due_date              DATE            NULL,
  status                VARCHAR(14)     NOT NULL DEFAULT 'ABIERTA' COMMENT 'ABIERTA | EN_TRATAMIENTO | VERIFICACION | CERRADA',
  effectiveness_note    TEXT            NULL COMMENT 'verificación de eficacia al cerrar',
  closed_at             DATETIME(3)     NULL,
  audit_id              BIGINT UNSIGNED NULL,
  created_by            BIGINT UNSIGNED NULL,
  created_at            DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at            DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_iso_nonconformities_code (code),
  KEY ix_iso_nonconformities_status (status),
  KEY ix_iso_nonconformities_audit (audit_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
