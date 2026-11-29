import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';

import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { StaffOnlyGuard } from '../../common/guards/staff-only.guard';
import { serveAttachment } from '../../common/http/attachment-response';
import { decodeMultipartFilename } from '../../common/http/multipart-filename';
import { CurrentClientUser } from '../portal/decorators/current-client-user.decorator';
import { ClientJwtGuard } from '../portal/guards/client-jwt.guard';
import { AuthClientUser } from '../portal/strategies/client-jwt.strategy';
import { ProjectsService } from '../projects/projects.service';
import { DOC_UPLOAD_LIMITS } from '../work-items/domain/work-item-docs';
import { SubjectType } from './domain/minimum-docs';
import { MinimumDocsService } from './minimum-docs.service';

function subjectOf(raw: string): SubjectType {
  if (raw === 'work-items') return 'WORK_ITEM';
  if (raw === 'tickets') return 'TICKET';
  throw new NotFoundException({ code: 'NOT_FOUND', message: 'Ruta desconocida.' });
}

/** Documentos mínimos de un requerimiento o ticket. Solo el equipo. */
@Controller('minimum-docs/:subject/:id')
@UseGuards(JwtAuthGuard, StaffOnlyGuard)
export class MinimumDocsController {
  constructor(private readonly docs: MinimumDocsService) {}

  @Get()
  get(@Param('subject') subject: string, @Param('id', ParseIntPipe) id: number) {
    const s = subjectOf(subject);
    return s === 'WORK_ITEM' ? this.docs.workItemChecklist(id) : this.docs.ticketChecklist(id);
  }

  @Post(':code')
  @UseInterceptors(FileInterceptor('file', { limits: DOC_UPLOAD_LIMITS }))
  mark(
    @CurrentUser() user: AuthUser,
    @Param('subject') subject: string,
    @Param('id', ParseIntPipe) id: number,
    @Param('code') code: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: { status?: string; note?: string },
  ) {
    if (body?.note && String(body.note).length > 1000) {
      throw new BadRequestException({ code: 'BAD_INPUT', message: 'La nota admite hasta 1000 caracteres.' });
    }
    return this.docs.mark(
      subjectOf(subject),
      id,
      code.toUpperCase(),
      {
        status: String(body?.status ?? ''),
        note: body?.note ?? null,
        file: file ? { buffer: file.buffer, filename: decodeMultipartFilename(file.originalname) } : null,
      },
      user.id,
    );
  }

  @Delete(':code')
  reset(@Param('subject') subject: string, @Param('id', ParseIntPipe) id: number, @Param('code') code: string) {
    return this.docs.reset(subjectOf(subject), id, code.toUpperCase());
  }

  @Get(':code/file')
  async file(
    @Param('subject') subject: string,
    @Param('id', ParseIntPipe) id: number,
    @Param('code') code: string,
    @Res() res: Response,
  ): Promise<void> {
    await serveAttachment(res, await this.docs.download(subjectOf(subject), id, code.toUpperCase()));
  }
}

/** Pestaña «Requerimientos y tickets» del expediente: los abiertos del cliente del proyecto. */
@Controller('projects/:projectId/minimum-docs')
@UseGuards(JwtAuthGuard, StaffOnlyGuard)
export class ProjectMinimumDocsController {
  constructor(
    private readonly projects: ProjectsService,
    private readonly docs: MinimumDocsService,
  ) {}

  @Get()
  async list(@CurrentUser() user: AuthUser, @Param('projectId', ParseIntPipe) projectId: number) {
    const project = await this.projects.findByIdForUser(projectId, user);
    if (!project.clientId) return [];
    return this.docs.clientSummary(Number(project.clientId));
  }
}

/** El cliente confirma en el portal que su ticket quedó resuelto. */
@Controller('portal/tickets/:id/conformidad')
@UseGuards(ClientJwtGuard)
export class PortalTicketConformityController {
  constructor(private readonly docs: MinimumDocsService) {}

  @Get()
  status(@CurrentClientUser() user: AuthClientUser, @Param('id', ParseIntPipe) id: number) {
    return this.docs.clientConformity(id, user.clientId);
  }

  @Post()
  async confirm(
    @CurrentClientUser() user: AuthClientUser,
    @Param('id', ParseIntPipe) id: number,
    @Body('note') note?: string,
  ) {
    await this.docs.clientConfirm(id, user.clientId, user.clientUserId, typeof note === 'string' ? note : null);
    return { ok: true };
  }
}
