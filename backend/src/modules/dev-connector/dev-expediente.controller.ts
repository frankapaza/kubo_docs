import { Body, Controller, Get, Param, ParseIntPipe, Post, Put, Req, UseGuards } from '@nestjs/common';

import { DevExpedienteService } from './dev-expediente.service';
import { DevKeyGuard, DevRequest } from './dev-key.guard';

/**
 * `/api/v1/dev/expediente/*`: el expediente del proyecto vinculado al repo de
 * la clave `kdev_`. Lo usa el MCP `kubo-devdocs` para que Claude redacte
 * borradores desde el repositorio del proyecto.
 */
@Controller('dev/expediente')
@UseGuards(DevKeyGuard)
export class DevExpedienteController {
  constructor(private readonly expediente: DevExpedienteService) {}

  @Get()
  resumen(@Req() req: DevRequest) {
    return this.expediente.resumen(req.dev!);
  }

  @Get(':id')
  documento(@Req() req: DevRequest, @Param('id', ParseIntPipe) id: number) {
    return this.expediente.documento(req.dev!, id);
  }

  @Put(':id')
  guardar(
    @Req() req: DevRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { secciones?: unknown; baseVersion?: string | null; nota?: string | null },
  ) {
    return this.expediente.guardar(req.dev!, id, body ?? {});
  }

  @Post(':id/imagenes')
  imagen(
    @Req() req: DevRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { seccion?: string; leyenda?: string | null; base64?: string; ubicacion?: string },
  ) {
    return this.expediente.adjuntarImagen(req.dev!, id, body ?? {});
  }
}
