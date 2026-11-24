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
| `ver_adjunto` | Abre un adjunto de un ticket por su #id: imágenes directas, PDF guardados en una carpeta temporal (hasta 5 MB) |
| `tomar_ticket` | Te asigna el ticket (si está libre o es tuyo) y lo pone en atención |
| `resolver_ticket` | Resuelve un ticket tuyo con solución, causa raíz y acción correctiva (avisa al cliente; cerrar sigue en DevDocs) |
| `borrador_respuesta` | Deja una respuesta para el cliente como borrador; se revisa y envía en DevDocs |
| `nota_interna` | Nota que el cliente no ve |
| `cambiar_estado` | Ticket → `EN_ATENCION`; RQ → `EN_PROCESO`/`PRUEBAS` (solo los tuyos) |
| `vincular_commit` | Registra rama/commit/PR si el repo no tiene webhook |

Claude **no** puede responder al cliente, resolver, cerrar ni ver tickets de otros clientes.

## Desarrollo

```powershell
npm test   # compila y corre las pruebas (node:test)
```
