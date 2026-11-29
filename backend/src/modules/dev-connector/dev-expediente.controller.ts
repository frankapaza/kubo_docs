import { Body, Controller, Get, Param, ParseIntPipe, Post, Put, Req, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';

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

  /** Multipart (campo «file»): el interceptor corre después de la guarda, así nadie sin clave sube 5 MB. */
  @Post(':id/imagenes')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  imagen(
    @Req() req: DevRequest,
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: { seccion?: string; leyenda?: string | null; ubicacion?: string },
  ) {
    return this.expediente.adjuntarImagen(req.dev!, id, body ?? {}, file);
  }
}
