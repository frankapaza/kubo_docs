-- =========================================================================
--  Migración 051 — Firmas de entregables (capacitación y prototipos)
-- =========================================================================
--  deliverable_signatures: firmas del acta de capacitación (ACT-CAP) y del
--  acta de aprobación de prototipos (ACT-APRO) sobre su versión aprobada.
--  Presencial (trazo en el iPad) o a distancia (enlace por correo, un solo
--  uso, 7 días). El PDF del entregable las imprime al final.
--
--  Idempotente: CREATE TABLE IF NOT EXISTS. No borra ni vacía nada.
-- =========================================================================

USE kubo_devdocs;

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS deliverable_signatures (
  id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  deliverable_id    BIGINT UNSIGNED NOT NULL,
  version_major     INT UNSIGNED    NOT NULL,
  version_minor     INT UNSIGNED    NOT NULL,
  signer_name       VARCHAR(180)    NOT NULL,
  signer_role       VARCHAR(120)    NULL,
  signer_document   VARCHAR(40)     NULL,
  signer_email      VARCHAR(180)    NULL,
  method            VARCHAR(10)     NOT NULL COMMENT 'IN_PERSON | REMOTE',
  signature_png     MEDIUMBLOB      NULL,
  signature_hash    CHAR(64)        NULL,
  token_hash        CHAR(64)        NULL,
  token_expires_at  DATETIME        NULL,
  signed_at         DATETIME(3)     NULL,
  ip_address        VARCHAR(64)     NULL,
  created_by        BIGINT UNSIGNED NULL,
  created_at        DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_deliverable_signatures_deliverable (deliverable_id, id),
  UNIQUE KEY uq_deliverable_signatures_token (token_hash),
  CONSTRAINT fk_deliverable_signatures_deliverable FOREIGN KEY (deliverable_id)
    REFERENCES project_deliverables (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
