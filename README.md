# kubo-devdocs-mcp

MCP para Claude Code: dentro del repo de un cliente, Claude ve y trabaja **solo**
los tickets (`KB-xxxx`) y requerimientos (`RQ-xxxx`) del cliente y sistema al que
pertenece la clave `kdev_`.

Guía completa: `docs/integracion/conector-tickets-claude.md` en el repo de DevDocs.

## Instalar (una vez por laptop, Node 20+)

```powershell
git clone https://github.com/frankapaza/kubo-devdocs-mcp C:\kubo\kubo-devdocs-mcp
cd C:\kubo\kubo-devdocs-mcp
npm ci
npm run build
```

## Conectar un repo (una vez por repo)

1. En DevDocs → **Claves de desarrollo** → *Nueva clave* → elige el repo.
2. Copia el comando que muestra y ejecútalo **dentro de la carpeta del repo**:

```powershell
claude mcp add kubo-devdocs --scope local -e DEVDOCS_URL=https://docs.kuboti.com -e DEVDOCS_DEV_KEY=kdev_... -- node C:/kubo/kubo-devdocs-mcp/dist/index.js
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

**Confirmación.** Las acciones marcadas piden tu confirmación con un cuadro de Claude Code (elicitación MCP) que muestra el resumen exacto; sin tu «Confirmo esta acción» no se hace nada. Un cliente MCP sin elicitación no puede ejecutarlas.
| `vincular_commit` | Registra rama/commit/PR si el repo no tiene webhook |

Claude **no** puede responder al cliente sin revisión, cerrar, aceptar o rechazar requerimientos, reasignar ni ver ítems de otros clientes.

## Desarrollo

```powershell
npm test   # compila y corre las pruebas (node:test)
```
