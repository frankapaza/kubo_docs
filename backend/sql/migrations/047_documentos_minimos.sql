-- =========================================================================
--  Migración 047 — Documentos mínimos de requerimientos y tickets
-- =========================================================================
--  minimum_documents: lo que una persona marcó en la lista de documentos
--  mínimos de un requerimiento o ticket — «listo» (con archivo o nota),
--  «no aplica» (con motivo) o la conformidad que el cliente dio en el
--  portal. Lo que se deduce solo (criterios, aprobación, solución con causa
--  raíz, acta firmada) no necesita fila.
--  Un requerimiento o ticket no se cierra con documentos mínimos pendientes.
--  Spec: docs/superpowers/specs/2026-11-28-metodologia-ia-hoja-de-ruta-design.md
--
--  Idempotente: CREATE TABLE IF NOT EXISTS. No borra ni vacía nada.
-- =========================================================================

USE kubo_devdocs;

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS minimum_documents (
  id                          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  subject_type                VARCHAR(10)     NOT NULL COMMENT 'WORK_ITEM | TICKET',
  subject_id                  BIGINT UNSIGNED NOT NULL,
  code                        VARCHAR(30)     NOT NULL COMMENT 'EVIDENCIA_PRUEBAS, PASE_PRODUCCION, CONFORMIDAD_CLIENTE...',
  status                      VARCHAR(10)     NOT NULL COMMENT 'LISTO | NO_APLICA',
  note                        VARCHAR(1000)   NULL,
  storage_key                 VARCHAR(255)    NULL,
  filename                    VARCHAR(255)    NULL,
  mime_type                   VARCHAR(120)    NULL,
  size_bytes                  INT UNSIGNED    NULL,
  updated_by_user_id          BIGINT UNSIGNED NULL,
  updated_by_client_user_id   BIGINT UNSIGNED NULL,
  created_at                  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at                  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_minimum_documents_subject_code (subject_type, subject_id, code),
  KEY ix_minimum_documents_subject (subject_type, subject_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
