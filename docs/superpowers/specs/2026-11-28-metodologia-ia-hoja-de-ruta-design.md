# Metodología con IA, iPad e ISO — hoja de ruta y decisiones

**Aprobado por el usuario:** 2026-11-28 («vamos por todo y afinamos al final», «Aprobado» sobre los
prototipos y la regla de documentos mínimos).

**Prototipos aprobados:** https://claude.ai/artifact/Q9BkXRb5MN63Rh8hYacVKB — Expediente
(entregables), Reunión en iPad (grabar, anotar, acta IA, firmas), Editor (formato, índice, ajuste
IA con antes/después y alcance), Requerimientos y tickets con documentos mínimos.

**Referencia:** paquete metodológico de PRODUCE (NTP-ISO/IEC 12207:2016 + PMBOK/Agile): 21
plantillas con carátula, historial de revisiones (Elaborado/Revisado/Aprobado), firmas y
nomenclatura `[ENTIDAD]-[SIGLAS]-XXXX-<TIPO> Vx.y`. Para proyectos con PRODUCE se usan sus
plantillas; para el resto, la misma estructura con marca Kubo.

## Decisiones (tomadas por el constructor, «afinamos al final»)

- **Firma en pantalla:** nombre + DNI escritos en el momento y trazo manuscrito (dedo o Apple
  Pencil) para reuniones y capacitaciones; con código al correo para conformidades y
  transferencias.
- **ISO:** módulo genérico con matriz de requisitos configurable; arranca con NTP-ISO/IEC 29110.
- **Documentos mínimos (aprobado):** un requerimiento o ticket no se cierra sin sus documentos
  mínimos, salvo «no aplica» con motivo.
  - Requerimiento: especificación y criterios de aceptación; aprobación con fecha comprometida;
    evidencia de pruebas; manual de usuario (si cambia la pantalla); solicitud de pase a
    producción; acta de conformidad.
  - Ticket: registro del incidente (automático); informe de solución con causa raíz y acción
    correctiva; evidencia de la corrección; conformidad del cliente.
  - Ticket P1, además: informe del incidente (línea de tiempo, impacto, acciones).
- **Evidencias como anexos:** cualquier documento (acta, informe, entregable) admite varias evidencias, cada una foto y/o texto; se agregan al final como «Anexos» numerados solo si existen.
- **IA siempre en borrador:** todo documento generado queda como borrador; una persona revisa,
  aprueba (nueva versión) y firma.

## Entregas

| # | Entrega | Estado |
|---|---|---|
| 1 | Base iPad: instalable (manifest, íconos) y menú plegable | Publicada (PR #20) |
| 2 | Reunión en iPad: firma en pantalla, por correo, ambas o a distancia; notas durante la grabación que alimentan el acta IA; evidencias como anexos | Publicada (PR #21) |
| 3 | Expediente del proyecto: entregables por tipo de trabajo, versiones Vx.y, estados, nomenclatura, .zip | Publicada (PR #22) |
| 4 | Editor con formato + ajuste IA (antes/después, alcance sección/documento) + plantillas por cliente | Esta rama (feat/editor-ajuste-ia) |
| 5 | Requerimientos y tickets con documentos mínimos y bloqueo de cierre; capacitación, conformidad y prototipos firmados (iPad y portal) | |
| 6 | Levantamiento en campo: dictado, fotos anotadas, escaneo con OCR, pruebas funcionales en sitio, manual con capturas | |
| 7 | ISO: procedimientos con versiones y «leído», matriz requisito → evidencia, no conformidades, auditorías | |

## Lo que ya existe y se reutiliza

- Reuniones: grabación web (`BrowserRecorderPage`, un solo archivo al terminar), transcripción
  (Whisper), actas generadas con IA, acuerdos y compromisos, PDF, envío a revisión y aprobación.
- Firmas de acta (`acta_signatures`): participante + usuario + hash + IP, **sin trazo**.
- Firma electrónica de documentos por enlace (`document-signatories`).
- Requerimientos: especificación, manual de usuario por el conector de Claude, panel de
  conformidad. Tickets: causa raíz y acción correctiva obligatorias al resolver.
- Plantillas de documentos, informe mensual, SLA, disponibilidad.

## Entrega 2 — alcance

1. **Firma manuscrita en pantalla** (componente reutilizable `SignaturePad`, pointer events,
   presión del Pencil): firmante con o sin usuario (nombre, DNI, cargo), trazo PNG guardado y
   puesto en el PDF del acta. Migración 042.
2. **Notas durante la grabación:** minuto, tipo (nota/acuerdo/tarea), texto; se guardan con la
   reunión y la generación del acta las recibe como insumo (acuerdos y tareas entran tal cual).
3. **Evidencias del acta:** varias fotos con texto; en el PDF, «Anexos» al final solo si hay alguna.
4. **Pantalla de reunión para iPad** según el prototipo: grabar → acta → firmas → enviado.
5. **Transcripción por tramos** (cada ~30 s) para verla mientras se graba: después de 1–3, si el
   proveedor de transcripción lo soporta sin costo desproporcionado.

## Decisión añadida (usuario, 2026-11-28)

- Cada firmante elige: **dibujar en pantalla**, **confirmar por correo** (enlace de un solo uso, 7 días) o **ambos** (vale al completar los dos).

## Entrega 3 — Expediente del proyecto (diseño)

Prototipo aprobado: «Expediente del proyecto» (canvas Main.dc.html).

- **Tipo de trabajo por proyecto:** TRADICIONAL | AGIL | CORRECTIVO (columna `projects.work_type`, migración 043). Al elegirlo se crea el expediente con el catálogo.
- **Catálogo** (de la metodología PRODUCE, obligatoriedad [tradicional, ágil, correctivo]; O=obligatorio, OP=opcional, NA=no aplica):
  - INICIO: ACT-INI Acta de inicio [O,O,NA]
  - PLANIFICACIÓN: CRO-PRO Cronograma [O,NA,NA]; DOC-ANA Documento de análisis [O,OP,NA]; HIS-USU Historias de usuario [O,O,NA]; ACT-APRO Acta de aprobación de prototipos [O,OP,NA]; ARQ-TIC Arquitectura de TI [OP,OP,NA]; DOC-SER Documento de servicios [OP,OP,NA]
  - EJECUCIÓN: EVD-PUN Evidencia de pruebas unitarias [OP,OP,OP]; MAN-USU Manual de usuario [O,O,NA]; PRU-FUN Pruebas funcionales [O,O,OP]; INF-PRU Informe de pruebas [O,O,OP]; ACT-USU Acta de conformidad de usuario [O,O,OP]; MAN-DES Manual de despliegue [O,O,O]; SOL-PAP Solicitud de pase a producción [O,O,O]
  - MONITOREO Y CONTROL: ACT-REU Acta de reunión [OP,OP,NA]; INF-GES Informe de gestión [OP,OP,NA]; SOL-CAM Solicitud de cambio [OP,OP,NA]
  - CIERRE: ACT-CIE Acta de cierre [O,O,NA]; ACT-CAP Acta de capacitación [OP,OP,NA]; ACT-TRA Acta de transferencia [OP,OP,NA]
- **Entregable:** estado PENDIENTE → BORRADOR → EN_REVISION → APROBADO → FIRMADO, o NO_APLICA con motivo. Versión x.y: subir una versión de trabajo suma 0.1; aprobar sube a la siguiente entera (0.3 → 1.0).
- **Historial de revisiones** por versión: E (elaborado) / R (revisado) / A (aprobado), quién y cuándo, nota; archivo adjunto (docx/pdf/xlsx/mpp) en el almacenamiento existente.
- **Nomenclatura automática:** `KUBO-{CODIGO_PROYECTO}-{NNNN}-{TIPO} V{x.y}` (NNNN correlativo de 4 dígitos por proyecto).
- **Descarga del expediente (.zip):** última versión de cada entregable con archivo, con su nombre de nomenclatura, + índice CSV.
- **Resumen:** totales, aprobados/firmados, en borrador/revisión, pendientes; avance por fase.
- **Fuera de esta entrega:** borradores con IA y editor (entrega 4); vínculo automático de actas y documentos de RQ (después, ya que la entrega 4 los genera).

**Decisiones de construcción:** también se aceptan .xlsx, .pptx y .mpp (un OLE solo si se llama .mpp), 20 MB por archivo; aprobar, observar, firmar, «no aplica» y elegir el tipo de trabajo son de ADMIN, PRODUCT_OWNER o SCRUM_MASTER; se pueden agregar más entregables del catálogo (otra acta de reunión, otra solicitud de cambio) y borrar solo esos mientras no tengan historial; el .zip tiene un tope de 150 MB, se arma uno a la vez por proceso y no recomprime PDF, Office ni imágenes y el índice usa «;» y BOM para Excel.

## Entrega 4 — Editor con ajuste IA y plantillas (diseño)

Prototipo aprobado: «Editor del documento con ajuste IA» (canvas Editor.dc.html).

- **Documento en línea de un entregable:** además de subir un archivo, un entregable del expediente se puede redactar en la plataforma. El documento es una lista de secciones (número, título, cuerpo en Markdown). Guardar crea una versión de trabajo (E, +0.1) con el contenido en el historial; aprobar y firmar siguen el ciclo de la entrega 3. Si el documento en línea es más reciente que el último archivo subido, el .zip lleva su PDF.
- **Plantillas por tipo de entregable:** estructura Kubo por defecto en el código (secciones con guía); se puede editar la de Kubo y crear una por cliente (p. ej. PRODUCE). Al empezar un documento vacío se usa la del cliente del proyecto, si existe; si no, la de Kubo. Página de administración «Plantillas de entregables».
- **Editor (web):** índice con estado por sección (completa, editada en esta versión, pendiente — vacía o con «[Completar]»), «Estás en», barra de formato que inserta Markdown (negrita, cursiva, títulos, lista, tabla), vista previa, imágenes por sección.
- **Imágenes por sección:** foto con leyenda, en la sección («Figura n.») o movida a «Anexos» al final («Anexo n (de 1.2)»), numeradas solas. Mismo criterio que los anexos del acta (JPEG/PNG reales, 5 MB, dimensiones razonables). Solo editables mientras el entregable no esté aprobado ni firmado.
- **Ajuste con IA:** alcance «esta sección» o «todo el documento»; pedidos rápidos (más formal, más breve, completar lo pendiente, ajustar al formato del cliente, corregir ortografía) o texto libre. La IA devuelve solo las secciones del alcance; el servidor calcula el antes y después por palabras. Nada se guarda sin aceptar: aceptar todo o elegir sección por sección y luego guardar crea la versión nueva. La IA no inventa datos: lo que falta queda como «[Completar]».
- **PDF del documento:** carátula con logo Kubo, nomenclatura y versión; historial de revisiones (E/R/A/F); índice; secciones; figuras; anexos.
- **Concurrencia:** guardar envía la versión sobre la que se editó; si otra persona guardó antes, 409 y no se pisa.

## Ajustes tras usar el editor (usuario, 2026-11-28)

- **Participantes** como en las actas: tabla nombre, cargo, correo, teléfono (opcional, migración 045) y asistencia; en el editor, «Traer de una reunión» del proyecto. Las actas de reunión también usan esa tabla.
- **Roles y responsables** salen de los participantes («Completar desde Participantes»: el cargo pasa como rol).
- **Cronograma** visual: filas actividad/responsable/inicio/fin con Gantt, e «Importar desde Excel» (o CSV) genérico como el que exporta MS Project (detecta «Tarea/Actividad», «Comienzo/Inicio», «Fin», «Recursos/Responsable»; fechas de Excel, dd/mm/aaaa o «lun 01/12/26»). El PDF dibuja el Gantt debajo de la tabla.

## Revisión de especialistas (2026-11-28)

Tres revisiones (metodología e ISO 29110/9001, diseño documental, redacción) aplicadas así:
- **PDF:** corregido un bucle sin fin con `####`; caracteres fuera de WinAnsi; marca única (#053777); tablas con cabecera repetida; índice con páginas; encabezado y pie; fechas en hora de Perú.
- **Ciclo del entregable:** se aprueba solo desde «en revisión»; si quien aprueba elaboró la versión, la nota con el motivo es obligatoria; al abrir una versión sobre una aprobada o firmada, esa queda «Reemplazada» (O) en el historial.
- **Catálogo (23):** + Plan del proyecto (PLA-PRO), Matriz de trazabilidad (MAT-TRA), Informe de solución (INF-SOL, correctivo). INF-GES obligatorio en tradicional y ágil; INF-PRU y ACT-USU obligatorios también en correctivo; CRO-PRO opcional en ágil. Los expedientes existentes se ponen al día al abrirlos (se agregan al final, sin renumerar).
- **Plantillas:** acta de inicio con antecedentes, entregables, supuestos, riesgos y criterios de aceptación; análisis con introducción, actores, reglas de negocio e interfaces; tablas iniciales (requerimientos, historias, casos de prueba, métricas, riesgos, trazabilidad, entregables); todas las actas cierran con el bloque de firmas.
- **Acta de reunión:** objetivo, resumen, participantes, temas, desarrollo, acuerdos y compromisos en tabla, próxima reunión; sin IA, la transcripción va como anexo. La IA redacta en registro formal, sin emojis ni anglicismos, y no inventa fechas.
- **Para la entrega 5 (documentos mínimos):** requerimiento + matriz de trazabilidad y solicitud de cambio si cambia el alcance; ticket + evidencia de regresión y solicitud de pase si hubo cambio de código; P1 + comunicación al cliente.
- **Pendiente (bajo):** «obligatorio si ocurre» para solicitudes de cambio y actas de reunión; seguimiento de compromisos de la reunión anterior; fuente tipográfica con Unicode completo.

## Entrega 5 — Documentos mínimos y bloqueo de cierre (construida)

- **Requerimiento (6):** especificación y criterios (se deduce: descripción + criterios), aprobación con fecha comprometida (se deduce al aceptar), evidencia de pruebas, manual de usuario (puede «no aplicar»), solicitud de pase a producción, acta de conformidad (se deduce del acta firmada).
- **Ticket (4, P1 + 1):** registro (automático), informe de solución (se deduce de solución + causa raíz + acción correctiva), evidencia de la corrección, conformidad del cliente (botón en el portal; tácita a los 3 días en «resuelto»); P1: informe del incidente.
- Lo que no se deduce se marca con archivo (PDF, Word, imagen; 15 MB) o nota, o «no aplica» con motivo (migración 047, tabla `minimum_documents`).
- **Bloqueo:** el tablero no mueve a «cerrado» y las transiciones no pasan de «resuelto» a «cerrado» con documentos pendientes (409 con la lista). Cancelar con motivo no se bloquea; el cierre en lote del administrador queda exento (tickets antiguos). El cierre automático al firmar el acta de conformidad también pasa por el bloqueo: si falta algo, el requerimiento queda en pruebas.
- **Pantallas:** tarjeta «Documentos mínimos» en el panel del requerimiento y en el detalle del ticket; «Confirmar que quedó resuelto» en el portal; pestaña «Requerimientos y tickets» en el expediente (abiertos del cliente del proyecto con su avance).
- **Pendiente:** matriz de trazabilidad y solicitud de cambio como documentos condicionales; capacitación y prototipos firmados en iPad y portal (siguiente iteración de la entrega 5).

## Entrega 6 — Levantamiento en campo (construida)

Sobre el editor de entregables, pensado para el iPad:
- **Dictado:** botón «Dictar» en cada sección (reconocimiento de voz del navegador, español de Perú); en iPad también sirve el micrófono del teclado.
- **Escanear texto (OCR):** foto de un documento en papel → texto en la sección para corregir; tesseract.js en el navegador (la foto no sale del equipo; el motor y el diccionario de español se descargan la primera vez).
- **Fotos anotadas:** al adjuntar una imagen se puede marcar con lápiz, flecha, recuadro y texto (dedo o Apple Pencil) y escribir su leyenda; se guarda como JPEG.
- **Pruebas funcionales en sitio:** en la tabla de casos de prueba, ejecución caso por caso (resultado obtenido, aprobado/fallido/bloqueado, foto de evidencia); ejecutor y fecha se completan solos.
- **Manual con capturas:** «Agregar paso con captura» en «Funcionalidades»: foto o captura anotada + qué hace el usuario → «Paso n» en el texto y la figura en la sección.
