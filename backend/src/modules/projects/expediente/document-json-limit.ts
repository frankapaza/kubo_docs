import { INestApplication } from '@nestjs/common';
import { NextFunction, Request, Response, json } from 'express';

/** Un documento entero (hasta 200 000 caracteres) pasa los 100 KB por defecto de Express. */
export const DOCUMENT_JSON_LIMIT_BYTES = 1024 * 1024;

const RUTAS_DEL_DOCUMENTO = /\/projects\/\d+\/expediente\/deliverables\/\d+\/document(\/ai-adjust)?\/?$/;

/** El conector `kdev_`: guardar el documento (1 MB) y adjuntar una imagen en base64 (5 MB → ~7 MB). */
const RUTA_DEV_DOCUMENTO = /\/dev\/expediente\/\d+\/?$/;
const RUTA_DEV_IMAGEN = /\/dev\/expediente\/\d+\/imagenes\/?$/;
export const DEV_IMAGE_JSON_LIMIT_BYTES = 7 * 1024 * 1024 + 64 * 1024;

/** Solo guardar el documento y pedir el ajuste con IA aceptan cuerpos de hasta 1 MB. */
export function registerDocumentJsonLimit(app: INestApplication): void {
  const analizador = json({ limit: DOCUMENT_JSON_LIMIT_BYTES });
  const imagen = json({ limit: DEV_IMAGE_JSON_LIMIT_BYTES });
  app.use((req: Request, res: Response, next: NextFunction) => {
    if ((req.method === 'PUT' || req.method === 'POST') && (RUTAS_DEL_DOCUMENTO.test(req.path) || RUTA_DEV_DOCUMENTO.test(req.path))) {
      analizador(req, res, next);
      return;
    }
    if (req.method === 'POST' && RUTA_DEV_IMAGEN.test(req.path)) {
      imagen(req, res, next);
      return;
    }
    next();
  });
}

export const __test = { RUTAS_DEL_DOCUMENTO, RUTA_DEV_DOCUMENTO, RUTA_DEV_IMAGEN };
