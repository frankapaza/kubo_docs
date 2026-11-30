# kubo-devdocs-mcp

MCP para Claude Code: dentro del repo de un cliente, Claude ve y trabaja **solo**
los tickets (`KB-xxxx`) y requerimientos (`RQ-xxxx`) del cliente y sistema al que
pertenece la clave `kdev_`.

Guía completa: `docs/integracion/conector-tickets-claude.md` en el repo de DevDocs.

## Instalar (una vez por laptop, Node 20+)

```powershell
git clone https://github.com/frankapaza/kubo_docs C:\kubo\kubo_docs
cd C:\kubo\kubo_docs\tools\kubo-devdocs-mcp
npm ci
npm run build
```

## Conectar un repo (una vez por repo)

1. En DevDocs → **Claves de desarrollo** → *Nueva clave* → elige el repo.
2. Copia el comando que muestra y ejecútalo **dentro de la carpeta del repo**:

```powershell
claude mcp add kubo-devdocs --scope local -e DEVDOCS_URL=https://docs.kuboti.com -e DEVDOCS_DEV_KEY=kdev_... -- node C:/kubo/kubo_docs/tools/kubo-devdocs-mcp/dist/index.js
```

`--scope local` guarda la configuración en tu perfil de Claude, ligada a esa
carpeta: la clave no entra al repo.

3. Abre Claude en la carpeta, escribe `/mcp` y comprueba que `kubo-devdocs` está conectado.

## Herramientas

| Herramienta | Qué hace |
|---|---|
| `contexto` | Cliente, sistema, repo y usuario de la clave |
| `mis_pendientes` | Abiertos del cliente–sistema; ★ = asignados a ti |
| `ver_item` | Detalle de un `KB-`/`RQ-` (el texto del cliente llega marcado como datos) |
| `ver_adjunto` | Abre por su #id un adjunto de ticket o un documento de RQ: imágenes directas, Word como texto, PDF en una carpeta temporal (hasta 5 MB) |
| `tomar_ticket` | Te asigna el ticket (si está libre o es tuyo) y lo pone en atención |
| `resolver_ticket` | Resuelve un ticket tuyo con solución, causa raíz y acción correctiva (avisa al cliente; cerrar sigue en DevDocs) |
| `borrador_respuesta` | Deja una respuesta para el cliente como borrador; se revisa y envía en DevDocs |
| `tomar_requerimiento` | Te asigna un RQ aceptado y lo pasa a En proceso (avisa si falta la Especificación) |
| `entregar_requerimiento` | Pasa un RQ tuyo a Pruebas con qué se hizo, cómo probarlo y el manual de usuario (queda como borrador en DevDocs) |
| `nota_interna` | Nota que el cliente no ve |
| `cambiar_estado` | Ticket → `EN_ATENCION`, `ESPERA_CLIENTE` o `DERIVADO` (estos dos con motivo y confirmación); RQ → `EN_PROCESO` (solo los tuyos) |
| `asignar_ticket` | Asigna el ticket a otra persona activa del equipo (correo o nombre), con confirmación |
| `responder_cliente` | Envía la respuesta directamente al cliente a tu nombre, con confirmación (solo tickets tuyos) |
| `vincular_commit` | Registra rama/commit/PR si el repo no tiene webhook |
| `ver_expediente` | Entregables de la metodología del proyecto vinculado al repo, por fase; ✎ = se puede redactar |
| `ver_entregable` | Secciones de un entregable (con su key), guía de la plantilla, baseVersion e imágenes |
| `redactar_entregable` | Guarda un **borrador** con las secciones indicadas (las demás no cambian); revisar, aprobar y firmar siguen en DevDocs |
| `adjuntar_imagen_entregable` | Adjunta una imagen local (PNG o JPG, hasta 5 MB) a una sección: evidencia de pruebas, diagramas |

**Expediente.** Las cuatro herramientas de expediente necesitan que un administrador vincule el repo a un proyecto en DevDocs (Clientes → Sistemas → Repositorios → «Expediente: …»). Claude redacta solo entregables pendientes o en borrador, a nombre del dueño de la clave y con «(vía Claude)» en el historial; nunca envía a revisión, aprueba ni firma.

**Confirmación.** `responder_cliente`, `asignar_ticket` y pasar a `ESPERA_CLIENTE` o `DERIVADO` piden tu confirmación con un cuadro de Claude Code (elicitación MCP) que muestra el resumen exacto (en asignar, el nombre y correo reales de la persona); tienes 10 minutos para decidir. Sin tu «Confirmo esta acción» no se hace nada. Un cliente MCP sin elicitación no puede ejecutarlas.

**Encendido en el servidor.** Estas tres acciones están apagadas en DevDocs hasta que el administrador ponga `DEV_SENSITIVE_ACTIONS=true`; mientras tanto responden «hazlo en DevDocs». El cuadro lo muestra Claude Code, así que no protege contra un uso directo de la clave fuera del MCP: trata tu `KUBO_DEV_KEY` como una contraseña.

Claude **no** puede cerrar, aceptar o rechazar requerimientos, cambiar prioridad o vencimiento, ni ver ítems de otros clientes.

## Desarrollo

```powershell
npm test   # compila y corre las pruebas (node:test)
```
