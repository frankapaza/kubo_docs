import { Body, Controller, Delete, Get, HttpCode, Ip, Param, ParseIntPipe, Post, Res, UseGuards } from '@nestjs/common';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import type { Response } from 'express';

import { AuthUser, CurrentUser } from '../../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { StaffOnlyGuard } from '../../../common/guards/staff-only.guard';
import { ProjectsService } from '../projects.service';
import { DeliverableSignaturesService } from './deliverable-signatures.service';

export class InPersonSignatureDto {
  @IsString() @MaxLength(180) signerName!: string;
  @IsOptional() @IsString() @MaxLength(120) signerRole?: string;
  @IsOptional() @IsString() @MaxLength(40) signerDocument?: string;
  /** data:image/png;base64,… del trazo hecho en el iPad. */
  @IsString() @MaxLength(450_000) signaturePng!: string;
}

export class RemoteSignatureDto {
  @IsString() @MaxLength(180) signerName!: string;
  @IsOptional() @IsString() @MaxLength(120) signerRole?: string;
  @IsString() @MaxLength(180) signerEmail!: string;
}

export class PublicSignDto {
  @IsString() @MaxLength(450_000) signaturePng!: string;
  @IsOptional() @IsString() @MaxLength(40) signerDocument?: string;
}

/** Firmas del acta de capacitación y del acta de aprobación de prototipos (personal de Kubo). */
@Controller('projects/:projectId/expediente/deliverables/:id/signatures')
@UseGuards(JwtAuthGuard, StaffOnlyGuard)
export class DeliverableSignaturesController {
  constructor(
    private readonly projects: ProjectsService,
    private readonly signatures: DeliverableSignaturesService,
  ) {}

  @Get()
  async list(@CurrentUser() user: AuthUser, @Param('projectId', ParseIntPipe) projectId: number, @Param('id', ParseIntPipe) id: number) {
    return this.signatures.list(await this.projects.findByIdForUser(projectId, user), id);
  }

  /** Firma presencial: la persona dibuja en el iPad. */
  @Post('in-person')
  async inPerson(
    @CurrentUser() user: AuthUser,
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: InPersonSignatureDto,
  ) {
    return this.signatures.signInPerson(await this.projects.findByIdForUser(projectId, user), id, dto, user.id);
  }

  /** Firma a distancia: enlace de un solo uso por correo. */
  @Post('remote')
  async remote(
    @CurrentUser() user: AuthUser,
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RemoteSignatureDto,
  ) {
    return this.signatures.requestRemote(await this.projects.findByIdForUser(projectId, user), id, dto, user.id);
  }

  @Delete(':signatureId')
  async cancel(
    @CurrentUser() user: AuthUser,
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Param('signatureId', ParseIntPipe) signatureId: number,
  ) {
    return this.signatures.cancel(await this.projects.findByIdForUser(projectId, user), id, signatureId);
  }
}

/** Firma desde el enlace del correo (sin sesión): ver el documento y firmarlo. */
@Controller('deliverable-sign')
export class DeliverableSignPublicController {
  constructor(private readonly signatures: DeliverableSignaturesService) {}

  @Get(':token')
  preview(@Param('token') token: string) {
    return this.signatures.previewByToken(token);
  }

  @Get(':token/pdf')
  async pdf(@Param('token') token: string, @Res() res: Response) {
    const { buffer, filename } = await this.signatures.pdfByToken(token);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename.replace(/[^\w.\- ]/g, '_')}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(buffer);
  }

  @Post(':token/sign')
  @HttpCode(200)
  sign(@Param('token') token: string, @Ip() ip: string, @Body() dto: PublicSignDto) {
    return this.signatures.signByToken(token, dto, ip || null);
  }
}
