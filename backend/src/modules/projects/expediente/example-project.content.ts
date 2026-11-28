import { EXAMPLE_DOCS_MORE } from './example-project.content-more';

/**
 * Contenido del proyecto de ejemplo «Kubo Platform · Sistema de tickets»: el
 * propio sistema de tickets de esta plataforma, documentado con la
 * metodología para que el equipo vea un expediente real y completo.
 * Cada clave es el título de una sección de la plantilla Kubo de ese tipo.
 */

export const EXAMPLE_PROJECT = {
  // La nomenclatura antepone «KUBO-»: el código no la repite (KUBO-KPT-0001-ACT-INI).
  code: 'KPT',
  /** Si otro proyecto real ya usa «KPT», el ejemplo usa este. */
  fallbackCode: 'KPT-EJEMPLO',
  name: 'Kubo Platform · Sistema de tickets',
  description:
    'Proyecto de ejemplo: el sistema de tickets de Kubo Platform documentado con la metodología (expediente ágil con sus entregables).',
};

const EXAMPLE_DOCS_BASE: Record<string, Record<string, string>> = {
  'ACT-INI': {
    'Datos de la reunión': '**Fecha:** 03/11/2026, 10:00 (hora de Perú)\n\n**Lugar o enlace:** Oficina Kubo y Google Meet\n\n**Duración:** 1 hora 30 minutos',
    Participantes:
      '| Nombre | Cargo | Correo | Teléfono | Asistencia |\n| --- | --- | --- | --- | --- |\n| Frank Apaza | Gerente y jefe de proyecto | — | — | Asistió |\n| Equipo de soporte Kubo | Mesa de ayuda | — | — | Asistió |\n| Equipo de desarrollo Kubo | Desarrollo | — | — | Asistió |',
    'Antecedentes y justificación':
      'La atención de incidencias de los clientes se registraba en correos y hojas de cálculo, sin tiempos de respuesta medibles ni trazabilidad de la causa raíz. Se requiere un sistema de tickets propio, integrado con el portal de clientes y con el monitoreo de servidores.',
    'Objetivo del proyecto':
      'Implementar el sistema de tickets de Kubo Platform para registrar, atender y cerrar las incidencias de los clientes con acuerdos de nivel de servicio (SLA) medibles y trazabilidad completa.',
    Alcance:
      '**Incluye:** registro de tickets (web, portal del cliente y correo entrante), prioridad por impacto y urgencia, SLA de respuesta y resolución, asignación a agentes, conversación con el cliente y adjuntos, resolución con causa raíz y acción correctiva, documentos mínimos y cierre, integración con Jira y tickets automáticos del monitoreo.\n\n**No incluye:** facturación de horas de soporte ni aplicación móvil nativa.',
    'Entregables principales':
      '- Módulo de tickets en la web del equipo\n- Portal de clientes (tickets, conversación, adjuntos y conformidad)\n- Correo entrante que crea tickets\n- Tablero de SLA y alertas de riesgo\n- Manual de despliegue y manual de usuario',
    'Supuestos y restricciones':
      '- El cliente usa el portal o el correo de soporte para reportar.\n- Despliegue en el servidor actual con Docker Compose.\n- Sin costos de licencias: tecnologías de código abierto.',
    'Riesgos iniciales':
      '| Riesgo | Probabilidad | Impacto | Respuesta | Responsable | Estado |\n| --- | --- | --- | --- | --- | --- |\n| Clientes que siguen reportando por WhatsApp | Alta | Medio | Capacitar y responder con el enlace al portal | Soporte | Abierto |\n| SLA mal calculado en feriados | Media | Alto | Pausa del reloj en espera del cliente y revisión mensual | Desarrollo | Abierto |\n| Correos de respuesta automática que crean tickets | Media | Medio | Filtro de autorespuestas en el correo entrante | Desarrollo | Mitigado |',
    'Criterios de aceptación del proyecto':
      '- Todo ticket tiene prioridad P1 a P4 y fechas de SLA.\n- No se puede resolver sin solución, causa raíz y acción correctiva.\n- No se puede cerrar sin sus documentos mínimos.\n- El cliente ve y responde sus tickets desde el portal.',
    'Cronograma de alto nivel':
      '| Actividad | Responsable | Inicio | Fin |\n| --- | --- | --- | --- |\n| Núcleo de tickets y SLA | Desarrollo | 2026-11-03 | 2026-11-14 |\n| Portal de clientes y correo entrante | Desarrollo | 2026-11-10 | 2026-11-21 |\n| Integración con Jira y monitoreo | Desarrollo | 2026-11-17 | 2026-11-24 |\n| Documentos mínimos y cierre | Desarrollo | 2026-11-24 | 2026-11-28 |\n| Capacitación y puesta en producción | Soporte | 2026-11-27 | 2026-12-04 |',
    'Roles y responsables':
      '| Rol | Responsable | Correo |\n| --- | --- | --- |\n| Jefe de proyecto | Frank Apaza | — |\n| Mesa de ayuda | Equipo de soporte Kubo | — |\n| Desarrollo | Equipo de desarrollo Kubo | — |',
    Acuerdos:
      '| # | Acuerdo | Responsable | Fecha |\n| --- | --- | --- | --- |\n| 1 | Trabajar en entregas semanales publicadas en producción | Jefe de proyecto | 2026-11-03 |\n| 2 | Toda entrega pasa por revisión independiente antes de publicarse | Desarrollo | 2026-11-03 |',
    Firmas:
      '| Rol | Nombre | Cargo | DNI | Firma | Fecha |\n| --- | --- | --- | --- | --- | --- |\n| Por Kubo | Frank Apaza | Gerente y jefe de proyecto | — | Firma en Kubo Platform | 03/11/2026 |\n| Por el área usuaria | Equipo de soporte Kubo | Mesa de ayuda | — | Firma en Kubo Platform | 03/11/2026 |',
  },
  'PLA-PRO': {
    'Introducción y objetivos':
      'Este plan describe cómo se construye y opera el sistema de tickets de Kubo Platform. Objetivo: atender las incidencias de los clientes dentro de los SLA acordados, con trazabilidad desde el registro hasta la conformidad.',
    'Alcance y entregables':
      'Se entrega en iteraciones semanales, cada una publicada en producción (docs.kuboti.com) tras pasar las pruebas automáticas y una revisión independiente. Criterio de aceptación de cada entrega: pruebas en verde, despliegue exitoso y verificación en producción.',
    'Organización del proyecto':
      '| Rol | Responsable | Correo |\n| --- | --- | --- |\n| Jefe de proyecto | Frank Apaza | — |\n| Mesa de ayuda (usuario) | Equipo de soporte Kubo | — |\n| Desarrollo | Equipo de desarrollo Kubo | — |',
    'Cronograma e hitos':
      '| Actividad | Responsable | Inicio | Fin |\n| --- | --- | --- | --- |\n| Núcleo de tickets y SLA | Desarrollo | 2026-11-03 | 2026-11-14 |\n| Portal de clientes y correo entrante | Desarrollo | 2026-11-10 | 2026-11-21 |\n| Monitoreo e integraciones | Desarrollo | 2026-11-17 | 2026-11-24 |\n| Documentos mínimos y cierre | Desarrollo | 2026-11-24 | 2026-11-28 |\n| Capacitación | Soporte | 2026-12-01 | 2026-12-04 |',
    'Gestión de riesgos':
      '| Riesgo | Probabilidad | Impacto | Respuesta | Responsable | Estado |\n| --- | --- | --- | --- | --- | --- |\n| Clientes que siguen reportando por WhatsApp | Alta | Medio | Capacitar y derivar al portal | Mesa de ayuda | Abierto |\n| SLA mal calculado en feriados | Media | Alto | Pausa en espera del cliente y revisión mensual | Desarrollo | Abierto |',
    'Gestión de cambios':
      'Los cambios de alcance se registran como requerimientos en el tablero; los que afectan el plan se documentan como solicitud de cambio en el expediente y los aprueba el jefe de proyecto.',
    Comunicaciones:
      '- Seguimiento semanal con acta de reunión en el expediente.\n- Avisos automáticos por correo (SLA en riesgo, tickets nuevos, respuestas).\n- Informe de gestión mensual.',
    'Gestión de la calidad':
      'Pruebas automáticas del backend (más de 3 500) y compilación de la web en cada cambio; revisión independiente del código; documentos mínimos obligatorios para cerrar requerimientos y tickets.',
    'Gestión de la configuración':
      'Repositorio Git con ramas por entrega y solicitudes de cambio (pull requests); migraciones SQL numeradas e idempotentes; ambientes local (Docker) y producción.',
  },
  'DOC-ANA': {
    Introducción: 'Este documento describe el análisis funcional del sistema de tickets de Kubo Platform.',
    Objetivo: 'Registrar, priorizar, atender y cerrar las incidencias de los clientes con SLA medibles.',
    Alcance: 'Tickets del equipo, portal de clientes, correo entrante, SLA, asignación, conversación, resolución, documentos mínimos, Jira y monitoreo.',
    Referencias: '- Acta de inicio (ACT-INI)\n- Metodología Kubo (NTP-ISO/IEC 12207 e ISO/IEC 29110)',
    'Descripción general': 'Aplicación web con portal para clientes, integrada al monitoreo de servidores y al correo de soporte.',
    'Descripción de la solución':
      'Cada ticket recorre los estados NUEVO → TRIAJE → ASIGNADO → EN ATENCIÓN → (ESPERA DEL CLIENTE / DERIVADO) → RESUELTO → CERRADO. El reloj del SLA se pausa mientras se espera al cliente. Resolver exige solución, causa raíz y acción correctiva; cerrar exige los documentos mínimos.',
    'Actores y usuarios': '- **Agente de soporte:** atiende y resuelve.\n- **Jefe de soporte:** asigna y supervisa SLA.\n- **Cliente:** reporta, conversa y da conformidad en el portal.\n- **Monitoreo:** crea tickets automáticos ante caídas.',
    'Mínimo producto viable': 'Registro de tickets, prioridad y SLA, conversación con el cliente en el portal y resolución con causa raíz.',
    'Supuestos y restricciones': 'Los clientes tienen acceso al portal; la hora de referencia es la de Lima (Perú).',
    'Requerimientos funcionales':
      '| ID | Requerimiento | Prioridad | Fuente | Criterio de aceptación |\n| --- | --- | --- | --- | --- |\n| RF-01 | Registrar tickets desde la web, el portal y el correo | Alta | Acta de inicio | Un correo a soporte crea un ticket con su remitente como cliente |\n| RF-02 | Calcular la prioridad P1 a P4 por impacto y urgencia | Alta | Acta de inicio | La matriz da la prioridad y las fechas de SLA |\n| RF-03 | Pausar el SLA en espera del cliente | Alta | Soporte | El tiempo en espera no cuenta para el SLA |\n| RF-04 | Exigir solución, causa raíz y acción correctiva al resolver | Alta | Calidad | No se puede resolver sin los tres campos |\n| RF-05 | Bloquear el cierre sin documentos mínimos | Alta | Calidad | Cerrar responde con la lista de lo que falta |\n| RF-06 | Confirmar la solución desde el portal | Media | Clientes | El botón registra la conformidad del cliente |',
    'Requerimientos no funcionales': '- Disponible 24/7 con monitoreo propio.\n- Acceso con sesión y roles; el portal solo muestra los tickets del cliente.\n- Respuesta de la web en menos de 2 segundos en operaciones normales.',
    'Reglas de negocio': '- Cerrar desde un estado distinto de RESUELTO es una cancelación y exige motivo.\n- La conformidad del cliente es tácita a los 3 días en RESUELTO.\n- Un ticket P1 exige además el informe del incidente.',
    'Interfaces e integraciones': '- Jira (envío de tickets a proyectos de desarrollo)\n- Correo entrante (buzón de soporte)\n- Monitoreo de servidores (tickets automáticos)\n- Proveedor de IA (borradores de respuesta y de cierre)',
    Glosario: '- **SLA:** tiempo comprometido de respuesta y resolución.\n- **P1–P4:** prioridad, de crítica a baja.\n- **Conformidad tácita:** aceptación por falta de respuesta del cliente en 3 días.',
  },
  'HIS-USU': {
    Introducción: 'Historias de usuario del sistema de tickets.',
    'Roles de usuario': 'Agente de soporte, jefe de soporte, cliente y monitoreo.',
    'Historias de usuario':
      '| ID | Como | Quiero | Para | Prioridad | Estimación | Criterios de aceptación |\n| --- | --- | --- | --- | --- | --- | --- |\n| HU-01 | Cliente | Reportar una incidencia desde el portal | Tener seguimiento | Alta | 5 | Recibo el código del ticket |\n| HU-02 | Agente | Ver mis tickets ordenados por SLA | Atender primero lo urgente | Alta | 3 | Los que vencen antes aparecen primero |\n| HU-03 | Jefe de soporte | Recibir aviso de SLA en riesgo | Reasignar a tiempo | Alta | 3 | Llega un correo antes del vencimiento |\n| HU-04 | Cliente | Confirmar que mi ticket quedó resuelto | Cerrarlo | Media | 2 | El ticket registra mi conformidad |',
    'Criterios de aceptación': 'Cada historia se acepta al cumplir sus criterios en producción.',
    'Definición de listo y de terminado': '**Listo:** historia con criterios y prioridad. **Terminado:** probada, revisada y publicada en producción.',
    Priorización: 'Primero el núcleo de tickets y SLA; luego portal y correo; al final integraciones y documentos mínimos.',
  },
  'ARQ-TIC': {
    Introducción: 'Arquitectura del sistema de tickets de Kubo Platform.',
    'Vista general': 'Aplicación web (React) que consume una API REST (NestJS); base de datos MySQL 8; colas con Redis; proxy Caddy con HTTPS.',
    Componentes:
      '- **Web del equipo y portal de clientes:** React + Vite.\n- **API:** NestJS 10 con TypeORM; módulos de tickets, portal, correo entrante, SLA, IA, Jira y monitoreo.\n- **Trabajador de monitoreo:** sondas y alertas.\n- **Tiempo real:** pasarela WebSocket para el detalle del ticket.',
    'Infraestructura y despliegue': 'Docker Compose en el servidor de producción; integración continua y despliegue con GitHub Actions; migraciones SQL numeradas e idempotentes.',
    Integraciones: 'Jira, buzón de correo de soporte, proveedor de IA y motor de monitoreo de la oficina.',
    Seguridad: 'Sesión con JWT y roles; el portal limita cada cliente a sus tickets; adjuntos validados por contenido y servidos como descarga; secretos fuera del repositorio.',
  },
  'MAN-DES': {
    Introducción: 'Cómo se despliega una versión del sistema de tickets en producción.',
    'Versión a desplegar': 'La rama principal (main) tras fusionar la solicitud de cambio aprobada.',
    'Requisitos del servidor': 'Linux con Docker y Docker Compose, 4 GB de RAM, dominio con HTTPS (Caddy).',
    'Variables de entorno': 'Credenciales de base de datos, secreto de JWT, correo saliente y entrante, proveedor de IA. Se definen en el servidor; nunca en el repositorio.',
    'Respaldo previo y migraciones de base de datos': 'Respaldo de la base antes de desplegar. Las migraciones nuevas se aplican en orden; son idempotentes (se pueden repetir sin daño).',
    'Pasos de despliegue': '1. Fusionar la solicitud de cambio con las pruebas en verde.\n2. GitHub Actions ejecuta «Deploy to Production»: aplica migraciones, construye las imágenes y levanta los servicios.\n3. Verificar el despliegue.',
    Verificación: 'Las rutas nuevas responden (401 sin sesión), la web carga y el monitoreo no registra caídas.',
    Reversión: 'Revertir la fusión en Git y volver a desplegar; las migraciones solo agregan columnas o tablas, por lo que no requieren reversión.',
    'Contactos y responsables': 'Jefe de proyecto y equipo de desarrollo de Kubo.',
  },
  'CRO-PRO': {
    Introducción: 'Cronograma de entregas del sistema de tickets y de la metodología de documentos.',
    'Fases, hitos y actividades':
      '| Actividad | Responsable | Inicio | Fin |\n| --- | --- | --- | --- |\n| Núcleo de tickets y SLA | Desarrollo | 2026-11-03 | 2026-11-14 |\n| Portal de clientes y correo entrante | Desarrollo | 2026-11-10 | 2026-11-21 |\n| Monitoreo e integraciones | Desarrollo | 2026-11-17 | 2026-11-24 |\n| Reunión en iPad y firmas | Desarrollo | 2026-11-26 | 2026-11-28 |\n| Expediente y editor con IA | Desarrollo | 2026-11-27 | 2026-11-28 |\n| Documentos mínimos y cierre | Desarrollo | 2026-11-28 | 2026-11-28 |\n| Capacitación y conformidad | Soporte | 2026-12-01 | 2026-12-04 |',
    'Supuestos y dependencias': 'Cada entrega depende de la anterior publicada en producción.',
    'Línea base y control de cambios': 'Línea base: 03/11/2026. Los cambios de fechas se aprueban en la reunión semanal y quedan en el acta.',
  },
};

/** Todos los entregables del ejemplo (los 23 tipos del catálogo). */
export const EXAMPLE_DOCS: Record<string, Record<string, string>> = { ...EXAMPLE_DOCS_BASE, ...EXAMPLE_DOCS_MORE };
