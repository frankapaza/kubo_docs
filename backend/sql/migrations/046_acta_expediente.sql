-- =========================================================================
--  Migración 046 — Acta de reunión en el expediente del proyecto
-- =========================================================================
--  actas.deliverable_id: el entregable del expediente (acta de reunión o
--  acta de inicio) al que se llevó el acta aprobada. Llevarla otra vez sube
--  una versión nueva al mismo entregable.
--
--  Idempotente: columna guardada con information_schema (patrón de la 038).
-- =========================================================================

USE kubo_devdocs;

SET NAMES utf8mb4;

DROP PROCEDURE IF EXISTS kubo_add_column_046;
DELIMITER //
CREATE PROCEDURE kubo_add_column_046(
  IN p_table VARCHAR(64), IN p_column VARCHAR(64), IN p_ddl VARCHAR(512))
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = 'kubo_devdocs'
      AND TABLE_NAME = p_table AND COLUMN_NAME = p_column
  ) THEN
    SET @sql = CONCAT('ALTER TABLE ', p_table, ' ADD COLUMN ', p_ddl);
    PREPARE st FROM @sql; EXECUTE st; DEALLOCATE PREPARE st;
  END IF;
END //
DELIMITER ;

CALL kubo_add_column_046('actas', 'deliverable_id',
  "deliverable_id BIGINT UNSIGNED NULL COMMENT 'entregable del expediente al que se llevó el acta' AFTER exported_pdf_key");

DROP PROCEDURE IF EXISTS kubo_add_column_046;
