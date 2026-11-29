-- =========================================================================
--  Migración 050 — Repositorio vinculado a un proyecto (MCP del expediente)
-- =========================================================================
--  dev_repos.project_id: el proyecto de Kubo cuyo expediente trabaja Claude
--  desde ese repositorio (ver, redactar borradores y adjuntar evidencias por
--  el conector `kdev_`). Opcional: sin proyecto, el repo sigue sirviendo solo
--  para tickets y requerimientos.
--
--  Idempotente: columna e índice guardados con information_schema (patrón de
--  la 045). No borra ni vacía nada.
-- =========================================================================

USE kubo_devdocs;

SET NAMES utf8mb4;

DROP PROCEDURE IF EXISTS kubo_add_column_050;
DELIMITER //
CREATE PROCEDURE kubo_add_column_050(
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

CALL kubo_add_column_050('dev_repos', 'project_id',
  "project_id BIGINT UNSIGNED NULL COMMENT 'proyecto cuyo expediente se trabaja desde este repo' AFTER client_system_id");

DROP PROCEDURE IF EXISTS kubo_add_column_050;

DROP PROCEDURE IF EXISTS kubo_add_index_050;
DELIMITER //
CREATE PROCEDURE kubo_add_index_050()
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = 'kubo_devdocs'
      AND TABLE_NAME = 'dev_repos' AND INDEX_NAME = 'ix_dev_repos_project'
  ) THEN
    ALTER TABLE dev_repos ADD INDEX ix_dev_repos_project (project_id);
  END IF;
END //
DELIMITER ;

CALL kubo_add_index_050();

DROP PROCEDURE IF EXISTS kubo_add_index_050;
