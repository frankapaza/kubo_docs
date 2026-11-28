# Instalador del motor de la oficina (.exe)

`Instalar-KUBO-Monitor.exe` reemplaza a `instalar-motor.ps1`: no hace falta abrir PowerShell.

## Uso
1. Copia el paquete de la oficina (esta carpeta junto a `node20\`, `engine\` y, si quieres, `KUBO-Monitor-Setup-*.exe`).
2. Doble clic en **Instalar-KUBO-Monitor.exe**. Windows pide permiso de administrador.
3. Confirma el usuario de escritorio detectado (Enter) y pega el token `kmp_` de la sonda
   (Kubo Platform → Monitoreo → Sondas → tu sonda → Emitir token). No se muestra al pegarlo.
4. Copia el motor a `C:\Program Files\KUBO`, instala el servicio **KUBO Monitor Engine** y muestra su estado.
5. Ofrece abrir el instalador del widget (sin permisos de administrador).

Opciones: `--central https://otra-central` · `--comprobar` (revisa el paquete y el usuario, no instala nada).

## Compilar
```
dotnet publish -c Release -o <carpeta del paquete>
```
Genera un único `.exe` autocontenido (~13 MB, no requiere .NET instalado).
