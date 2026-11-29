import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, Req, UseGuards } from '@nestjs/common';

import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { StaffOnlyGuard } from '../../common/guards/staff-only.guard';
import { ProbeRequest, ProbeTokenGuard } from './probe-token.guard';
import { RouteTraceResultInput, RouteTracesService } from './route-traces.service';

/** Mediciones de ruta tipo WinMTR en la web (personal de Kubo). */
@Controller('availability')
@UseGuards(JwtAuthGuard, StaffOnlyGuard)
export class RouteTracesController {
  constructor(private readonly traces: RouteTracesService) {}

  @Get('services/:id/route-traces')
  forService(@Param('id', ParseIntPipe) id: number) {
    return this.traces.listForService(id);
  }

  /** «Medir ruta (5 min)»: la sonda de la oficina la toma en su próximo sync. */
  @Post('services/:id/route-traces')
  request(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number, @Body('incidentId') incidentId?: unknown) {
    const inc = Number(incidentId);
    return this.traces.requestManual(id, user.id, new Date(), Number.isInteger(inc) && inc > 0 ? inc : null);
  }

  @Get('incidents/:id/route-traces')
  forIncident(@Param('id', ParseIntPipe) id: number) {
    return this.traces.listForIncident(id);
  }

  @Get('route-traces/:id')
  detail(@Param('id', ParseIntPipe) id: number) {
    return this.traces.detail(id);
  }
}

/** La sonda devuelve el resultado de una medición que tomó en el `sync`. */
@Controller('ingest/probe')
@UseGuards(ProbeTokenGuard)
export class RouteTracesProbeController {
  constructor(private readonly traces: RouteTracesService) {}

  @Post('route-traces/:id')
  @HttpCode(200)
  result(@Req() req: ProbeRequest, @Param('id', ParseIntPipe) id: number, @Body() body: RouteTraceResultInput) {
    return this.traces.accept(req.probe!, id, body ?? {});
  }
}
