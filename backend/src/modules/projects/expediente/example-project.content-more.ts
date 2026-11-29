/**
 * Resto de entregables del ejemplo «sistema de tickets» (ver
 * example-project.content.ts). Datos reales del sistema; las personas son las
 * del equipo Kubo y el área usuaria es la mesa de ayuda (proyecto interno).
 */

const PARTICIPANTS =
  '| Nombre | Cargo | Correo | Teléfono | Asistencia |\n| --- | --- | --- | --- | --- |\n| Frank Apaza | Gerente y jefe de proyecto | — | — | Asistió |\n| Equipo de soporte Kubo | Mesa de ayuda (usuario) | — | — | Asistió |\n| Equipo de desarrollo Kubo | Desarrollo | — | — | Asistió |';

const SIGNATURES =
  '| Rol | Nombre | Cargo | DNI | Firma | Fecha |\n| --- | --- | --- | --- | --- | --- |\n| Por Kubo | Frank Apaza | Gerente y jefe de proyecto | — | Firma en Kubo Platform | 28/11/2026 |\n| Por el área usuaria | Equipo de soporte Kubo | Mesa de ayuda | — | Firma en Kubo Platform | 28/11/2026 |';

export const EXAMPLE_DOCS_MORE: Record<string, Record<string, string>> = {
  'ACT-APRO': {
    'Datos de la sesión': '**Fecha:** 12/11/2026, 11:00 (hora de Perú) · **Lugar o enlace:** Google Meet',
    Participantes: PARTICIPANTS,
    'Prototipos revisados':
      '- Bandeja de tickets con orden por vencimiento del SLA (versión 2)\n- Detalle del ticket con conversación, ficha y reloj de SLA (versión 3)\n- Portal del cliente: alta de ticket, conversación y adjuntos (versión 2)',
    Observaciones: '- Mostrar la prioridad P1 a P4 junto al código del ticket.\n- En el portal, el cliente no debe ver las notas internas.',
    Conformidad: 'La mesa de ayuda dio su conformidad con las dos observaciones, que se incorporaron antes de construir.',
    Firmas: SIGNATURES,
  },
  'DOC-SER': {
    Introducción: 'Servicios de la API REST del sistema de tickets (prefijo /api/v1), consumidos por la web del equipo, el portal y las integraciones.',
    'Servicios expuestos':
      '| Método | Ruta | Uso |\n| --- | --- | --- |\n| GET | /tickets | Bandeja con filtros por estado, prioridad y cliente |\n| GET | /tickets/:id | Detalle del ticket |\n| POST | /tickets/:id/transition | Cambio de estado (resolver exige solución, causa raíz y acción) |\n| GET | /minimum-docs/tickets/:id | Documentos mínimos del ticket |\n| POST | /portal/tickets | Alta desde el portal del cliente |\n| POST | /portal/tickets/:id/conformidad | Conformidad del cliente |',
    Autenticación: 'Token JWT del equipo en la cabecera Authorization; el portal usa su propio token de cliente y solo ve los tickets de su empresa.',
    'Mensajes y códigos de error': '- 400: datos inválidos (mensaje en español)\n- 401: sin sesión\n- 403: sin permiso\n- 404: no existe o no es del cliente\n- 409: estado no permitido (p. ej. cerrar sin documentos mínimos)',
    Ejemplos: 'Cerrar un ticket sin evidencia responde 409 con: «No se puede cerrar el ticket: falta evidencia de la corrección…».',
  },
  'EVD-PUN': {
    Alcance: 'Pruebas unitarias e integración del backend (dominio, servicios y controladores) y compilación de la web.',
    Herramientas: 'Jest en el backend y el compilador de TypeScript en la web; se ejecutan en GitHub Actions en cada cambio.',
    Resultados: 'Última ejecución: 3 526 pruebas aprobadas, 0 fallidas; compilación de la web sin errores.',
    Cobertura: 'Módulos de tickets, SLA, portal, documentos mínimos y expediente cubiertos por pruebas de dominio y de servicio; herramienta: Jest.',
  },
  'MAN-USU': {
    Introducción: 'Manual para la mesa de ayuda: cómo atender un ticket de principio a fin en Kubo Platform.',
    'Acceso al sistema': 'Ingrese a docs.kuboti.com con su correo y contraseña; el menú «Tickets» muestra la bandeja.',
    Funcionalidades:
      '**Paso 1.** En la bandeja, abra el ticket que vence primero (la lista se ordena por SLA).\n\n**Paso 2.** Revise la ficha (cliente, sistema, prioridad) y tome el ticket con «Atender».\n\n**Paso 3.** Converse con el cliente desde «Conversación»; use «Nota interna» para lo que el cliente no debe ver.\n\n**Paso 4.** Si espera al cliente, cambie a «Espera cliente»: el reloj del SLA se pausa.\n\n**Paso 5.** Resuelva registrando la solución, la causa raíz y la acción correctiva.\n\n**Paso 6.** Complete los documentos mínimos (evidencia y conformidad) y cierre el ticket.',
    'Preguntas frecuentes': '- **¿Por qué no puedo cerrar?** Falta algún documento mínimo; el ticket indica cuál.\n- **¿El cliente no responde?** A los 3 días en «Resuelto» su conformidad es tácita.',
    Soporte: 'Consultas sobre el sistema: equipo de desarrollo de Kubo, por un requerimiento en el tablero.',
  },
  'PRU-FUN': {
    Alcance: 'Pruebas funcionales del ciclo del ticket, el SLA, el portal y los documentos mínimos.',
    'Ambiente de pruebas': 'Ambiente local con Docker (base de datos de pruebas) y verificación posterior en producción.',
    'Casos de prueba':
      '| ID | HU / Req. | Precondiciones | Pasos | Datos | Esperado | Obtenido | Estado | Ejecutor | Fecha |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n| CP-01 | RF-01 | Buzón de soporte configurado | Enviar un correo al buzón | Correo de un cliente | Se crea el ticket con su cliente | Ticket creado | Aprobado | Equipo de desarrollo | 21/11/2026 |\n| CP-02 | RF-04 | Ticket en atención | Resolver sin causa raíz | — | El sistema lo impide | Mensaje de campos obligatorios | Aprobado | Equipo de desarrollo | 21/11/2026 |\n| CP-03 | RF-05 | Ticket resuelto sin evidencia | Cerrar | — | Responde qué falta | «Falta evidencia de la corrección» | Aprobado | Equipo de desarrollo | 28/11/2026 |\n| CP-04 | RF-06 | Ticket resuelto | Confirmar en el portal | Usuario del cliente | Conformidad registrada | Conformidad del cliente lista | Aprobado | Equipo de desarrollo | 28/11/2026 |',
    Resultados: 'Los 4 casos aprobados.',
    Observaciones: 'Sin observaciones abiertas.',
  },
  'INF-PRU': {
    Resumen: 'El sistema de tickets cumple los criterios de aceptación definidos; no quedan defectos abiertos de severidad alta.',
    'Alcance y versión probada': 'Versión en producción del 28/11/2026 (rama main).',
    'Criterios de entrada y salida': '**Entrada:** pruebas automáticas en verde y despliegue local. **Salida:** casos funcionales aprobados y verificación en producción.',
    Métricas: '| Casos ejecutados | Aprobados | Fallidos | Bloqueados | Defectos abiertos |\n| --- | --- | --- | --- | --- |\n| 4 | 4 | 0 | 0 | 0 |',
    'Defectos por severidad y estado': 'Sin defectos abiertos. Los encontrados en revisión (p. ej. conformidad que se arrastraba al reabrir) se corrigieron antes de publicar.',
    'Riesgos residuales': 'Dictado y escaneo de texto dependen del navegador del usuario; se validan en el iPad.',
    Dictamen: 'Apto para producción: los casos críticos del ciclo del ticket están aprobados.',
  },
  'ACT-USU': {
    'Datos de la conformidad': '**Fecha:** 28/11/2026 · **Lugar o enlace:** Oficina Kubo',
    Participantes: PARTICIPANTS,
    'Entregables recibidos':
      '| Entregable | Nomenclatura | Versión |\n| --- | --- | --- |\n| Sistema de tickets en producción | — | 28/11/2026 |\n| Manual de usuario | MAN-USU | 0.1 |\n| Manual de despliegue | MAN-DES | 0.1 |',
    'Criterios de aceptación verificados': '- Prioridad y SLA en todos los tickets\n- Resolución con causa raíz obligatoria\n- Cierre con documentos mínimos\n- Portal del cliente operativo',
    Observaciones: 'Ninguna pendiente.',
    Dictamen: 'Conforme.',
    Firmas: SIGNATURES,
  },
  'SOL-PAP': {
    'Datos de la solicitud': 'Solicitante: equipo de desarrollo Kubo · Fecha: 28/11/2026 · Sistema: Kubo Platform (docs.kuboti.com)',
    'Versión a desplegar': 'Rama main con la entrega de documentos mínimos (solicitud de cambio #29 en GitHub).',
    'Cambios incluidos': 'Documentos mínimos de requerimientos y tickets, bloqueo de cierre, conformidad del cliente en el portal.',
    'Pruebas realizadas': 'Pruebas automáticas del backend en verde, compilación de la web y prueba de punta a punta en local.',
    'Respaldo previo y migraciones de base de datos': 'Respaldo de la base antes del despliegue; migración 047 (tabla minimum_documents), idempotente.',
    'Ventana e indisponibilidad': 'Despliegue en horario de baja demanda; indisponibilidad menor a 2 minutos al reiniciar los servicios.',
    'Plan de despliegue y reversión': 'Despliegue automático con GitHub Actions; reversión revirtiendo la fusión y volviendo a desplegar.',
    Aprobaciones: SIGNATURES,
  },
  'MAT-TRA': {
    Introducción: 'Trazabilidad de los requerimientos del sistema de tickets a su diseño, componente y prueba.',
    'Matriz de trazabilidad':
      '| Requerimiento | Historia o diseño | Componente | Caso de prueba | Estado |\n| --- | --- | --- | --- | --- |\n| RF-01 | HU-01 | Correo entrante | CP-01 | Verificado |\n| RF-04 | HU-02 | Transiciones del ticket | CP-02 | Verificado |\n| RF-05 | HU-04 | Documentos mínimos | CP-03 | Verificado |\n| RF-06 | HU-04 | Portal del cliente | CP-04 | Verificado |',
    Observaciones: 'RF-02 y RF-03 (prioridad y SLA) se verifican con las pruebas automáticas del cálculo de SLA.',
  },
  'INF-SOL': {
    'Datos del incidente o requerimiento': 'Ticket KB-0030 · Módulo de Cobranza (Financobro) · 27/11/2026 · P2',
    'Descripción del problema': 'El monitoreo detectó la caída del servicio de Cobranza del cliente.',
    'Causa raíz': 'Reinicio del servidor del cliente sin levantar el servicio automáticamente.',
    'Solución aplicada': 'Se levantó el servicio y se verificó su respuesta desde el monitoreo.',
    'Acción correctiva y preventiva': 'Configurar el inicio automático del servicio y alertar si no responde tras un reinicio.',
    'Pruebas y evidencia': 'El monitoreo registró el servicio en línea a los pocos minutos.',
    'Pase a producción': 'Sin cambio de código: ajuste de configuración en el servidor del cliente.',
  },
  'ACT-REU': {
    'Datos de la reunión': '**Fecha:** 24/11/2026, 10:00 (hora de Perú) · **Lugar o enlace:** Google Meet',
    Participantes: PARTICIPANTS,
    'Objetivo de la reunión': 'Revisar el avance semanal del sistema de tickets y priorizar la siguiente entrega.',
    'Temas tratados': '1. Avance del portal de clientes\n2. Alertas de SLA en riesgo\n3. Documentos mínimos para cerrar',
    Acuerdos:
      '| # | Acuerdo | Responsable | Fecha |\n| --- | --- | --- | --- |\n| 1 | Priorizar los documentos mínimos para la próxima entrega | Jefe de proyecto | 24/11/2026 |\n| 2 | Probar el portal con un cliente real | Mesa de ayuda | 26/11/2026 |',
    Compromisos:
      '| # | Compromiso | Responsable | Fecha límite |\n| --- | --- | --- | --- |\n| 1 | Publicar la entrega de documentos mínimos | Equipo de desarrollo | 2026-11-28 |\n| 2 | Recoger observaciones del cliente piloto | Mesa de ayuda | 2026-11-27 |',
    'Próxima reunión': '**Fecha:** 01/12/2026, 10:00 · **Temas:** capacitación y conformidad.',
    Firmas: SIGNATURES,
  },
  'INF-GES': {
    Periodo: 'Del 03/11/2026 al 28/11/2026.',
    'Avance planificado frente al real': 'Planificado: 85 % · Real: 90 % (las entregas se publicaron antes de lo previsto).',
    Hitos: '- Núcleo de tickets y SLA: cumplido\n- Portal y correo entrante: cumplido\n- Documentos mínimos: cumplido (28/11/2026)',
    'Cambios aprobados': 'Se agregó la conformidad del cliente en el portal (solicitud de cambio SOL-CAM).',
    'Estado de compromisos': 'Todos los compromisos de la reunión del 24/11/2026 cumplidos.',
    Riesgos:
      '| Riesgo | Probabilidad | Impacto | Respuesta | Responsable | Estado |\n| --- | --- | --- | --- | --- | --- |\n| Clientes que reportan por WhatsApp | Alta | Medio | Capacitar y derivar al portal | Mesa de ayuda | Abierto |\n| Tickets antiguos sin documentos al cerrar | Media | Bajo | Cierre en lote del administrador | Jefe de proyecto | Mitigado |',
    'Próximos pasos': 'Capacitación del equipo y de los clientes en el portal (semana del 01/12/2026).',
  },
  'SOL-CAM': {
    'Datos de la solicitud': 'SOL-CAM-01 · Solicitante: mesa de ayuda · Fecha: 20/11/2026 · Prioridad: media',
    'Descripción del cambio': 'Que el cliente confirme desde el portal que su ticket quedó resuelto.',
    Justificación: 'Hoy la conformidad se pide por correo y no queda registrada en el ticket.',
    'Alternativas evaluadas': '- Confirmación por correo (descartada: no queda trazada)\n- Botón en el portal (elegida)',
    Impacto: 'Alcance: un botón y un registro nuevos. Tiempo: dentro de la entrega de documentos mínimos. Costo: sin costo adicional. Calidad: mejora la trazabilidad. Riesgos: ninguno relevante.',
    'Documentos y entregables afectados': 'Documento de análisis (RF-06), manual de usuario y casos de prueba (CP-04).',
    Decisión: 'Aprobada por el jefe de proyecto el 20/11/2026.',
  },
  'ACT-CIE': {
    'Datos del proyecto': 'Sistema de tickets de Kubo Platform · Inicio: 03/11/2026 · Cierre de la fase: 28/11/2026',
    Participantes: PARTICIPANTS,
    'Objetivos y resultados': 'Objetivo: atender las incidencias con SLA medibles y trazabilidad. Resultado: sistema en producción con tickets, portal, SLA y documentos mínimos.',
    'Entregables aceptados':
      '| Entregable | Nomenclatura | Versión |\n| --- | --- | --- |\n| Acta de conformidad | ACT-USU | 0.1 |\n| Informe de pruebas | INF-PRU | 0.1 |\n| Manual de despliegue | MAN-DES | 0.1 |',
    'Pendientes, garantía y soporte': 'Garantía del 01/12/2026 al 28/02/2027; soporte por la mesa de ayuda. Pendiente: capacitación (responsable: jefe de proyecto).',
    'Lecciones aprendidas': '- Publicar por entregas cortas reduce el riesgo.\n- La revisión independiente encontró errores importantes antes de producción.',
    Firmas: SIGNATURES,
  },
  'ACT-CAP': {
    'Datos de la capacitación': '**Fecha:** 01/12/2026, 15:00 (hora de Perú) · **Lugar o enlace:** Oficina Kubo · **Duración:** 2 horas',
    Participantes: PARTICIPANTS,
    Temas: '1. Bandeja y SLA\n2. Conversación y notas internas\n3. Resolución con causa raíz\n4. Documentos mínimos y cierre\n5. Portal del cliente',
    Evaluación: 'Ejercicio práctico: cada participante atendió y cerró un ticket de prueba. Resultado: aprobado.',
    Firmas: SIGNATURES,
  },
  'ACT-TRA': {
    'Datos de la transferencia': '**Fecha:** 28/11/2026 · **Lugar o enlace:** Oficina Kubo',
    Participantes: PARTICIPANTS,
    'Componentes transferidos': 'Sistema de tickets en producción, manuales de usuario y de despliegue, y el repositorio del código.',
    'Accesos entregados': 'Cuentas de la mesa de ayuda en Kubo Platform (rol de soporte); los accesos al servidor los mantiene el equipo de desarrollo. No se registran contraseñas en este documento.',
    Conformidad: 'La mesa de ayuda recibe el sistema conforme, sin observaciones, el 28/11/2026.',
    Firmas: SIGNATURES,
  },
};
