-- =========================================================================
--  Migración 052 — Desfase del reloj de cada servidor que envía logs
-- =========================================================================
--  log_installation_sources.clock_skew_seconds: cuánto va atrasado (+) o
--  adelantado (−) el reloj del servidor respecto de DevDocs, medido en el
--  último lote (mediana de sus eventos). La pantalla Instalaciones avisa si
--  pasa de 10 minutos: un servidor con la zona horaria mal puesta mandaba los
--  logs con 5–6 h de atraso y no se veían en Logs (incidente del 27/11).
--
--  Idempotente: columna guardada con information_schema (patrón de la 045).
-- =========================================================================

USE kubo_devdocs;

SET NAMES utf8mb4;

DROP PROCEDURE IF EXISTS kubo_add_column_052;
DELIMITER //
CREATE PROCEDURE kubo_add_column_052(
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

CALL kubo_add_column_052('log_installation_sources', 'clock_skew_seconds',
  "clock_skew_seconds INT NULL COMMENT 'atraso (+) o adelanto (-) del reloj del servidor en el ultimo lote' AFTER appender_version");

DROP PROCEDURE IF EXISTS kubo_add_column_052;
