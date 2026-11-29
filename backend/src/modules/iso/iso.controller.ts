import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from "@nestjs/common";

import {
  AuthUser,
  CurrentUser,
} from "../../common/decorators/current-user.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { StaffOnlyGuard } from "../../common/guards/staff-only.guard";
import { IsoService } from "./iso.service";

const LEADS = ["ADMIN", "PRODUCT_OWNER", "SCRUM_MASTER"] as const;
const isLead = (u: AuthUser) =>
  (LEADS as readonly string[]).includes(String(u.role));

/**
 * Calidad (ISO). Todo el equipo ve, confirma lectura de procedimientos y
 * registra no conformidades; aprobar procedimientos, fijar el estado de un
 * requisito y gestionar auditorías es de quien dirige.
 */
@Controller("iso")
@UseGuards(JwtAuthGuard, StaffOnlyGuard, RolesGuard)
export class IsoController {
  constructor(private readonly iso: IsoService) {}

  @Get("standards")
  standards() {
    return this.iso.standards();
  }

  @Get("summary")
  summary(@CurrentUser() user: AuthUser, @Query("standard") standard?: string) {
    return this.iso.summary(standard ?? "NTP-ISO/IEC 29110", user.id);
  }

  @Get("matrix")
  matrix(@Query("standard") standard?: string) {
    return this.iso.matrix(standard ?? "NTP-ISO/IEC 29110");
  }

  @Put("matrix/:clause/status")
  @Roles(...LEADS)
  setStatus(
    @CurrentUser() user: AuthUser,
    @Param("clause") clause: string,
    @Body() body: { standard?: string; status?: string; note?: string },
  ) {
    return this.iso.setStatus(
      body.standard ?? "NTP-ISO/IEC 29110",
      clause,
      String(body.status ?? ""),
      body.note,
      user.id,
    );
  }

  @Post("matrix/:clause/evidence")
  @Roles(...LEADS)
  addEvidence(
    @CurrentUser() user: AuthUser,
    @Param("clause") clause: string,
    @Body()
    body: {
      standard?: string;
      kind?: string;
      procedureId?: number;
      deliverableId?: number;
      note?: string;
    },
  ) {
    return this.iso.addEvidence(
      body.standard ?? "NTP-ISO/IEC 29110",
      clause,
      body,
      user.id,
    );
  }

  @Delete("evidence/:id")
  @Roles(...LEADS)
  removeEvidence(@Param("id", ParseIntPipe) id: number) {
    return this.iso.removeEvidence(id);
  }

  @Get("procedures")
  procedures(@CurrentUser() user: AuthUser) {
    return this.iso.listProcedures(user.id);
  }

  @Get("procedures/:id")
  procedure(
    @CurrentUser() user: AuthUser,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.iso.getProcedure(id, user.id, isLead(user));
  }

  @Post("procedures")
  @Roles(...LEADS)
  createProcedure(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      title?: string;
      clause?: string;
      standard?: string;
      contentMd?: string;
    },
  ) {
    return this.iso.createProcedure(body, user.id);
  }

  @Post("procedures/:id/versions")
  @Roles(...LEADS)
  saveDraft(
    @CurrentUser() user: AuthUser,
    @Param("id", ParseIntPipe) id: number,
    @Body() body: { contentMd?: string; changeNote?: string },
  ) {
    return this.iso.saveDraft(id, body, user.id);
  }

  @Post("procedures/:id/approve")
  @Roles(...LEADS)
  approve(
    @CurrentUser() user: AuthUser,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.iso.approve(id, user.id);
  }

  @Post("procedures/:id/obsolete")
  @Roles(...LEADS)
  obsolete(@Param("id", ParseIntPipe) id: number) {
    return this.iso.markObsolete(id);
  }

  @Post("procedures/:id/read")
  read(@CurrentUser() user: AuthUser, @Param("id", ParseIntPipe) id: number) {
    return this.iso.markRead(id, user.id);
  }

  @Get("nonconformities")
  nonconformities(
    @Query("status") status?: string,
    @Query("auditId") auditId?: string,
  ) {
    return this.iso.listNonconformities({
      status,
      auditId: auditId ? Number(auditId) : undefined,
    });
  }

  @Post("nonconformities")
  createNc(
    @CurrentUser() user: AuthUser,
    @Body() body: Record<string, unknown>,
  ) {
    return this.iso.createNonconformity(body, user.id, isLead(user));
  }

  @Patch("nonconformities/:id")
  updateNc(
    @CurrentUser() user: AuthUser,
    @Param("id", ParseIntPipe) id: number,
    @Body() body: Record<string, unknown>,
  ) {
    return this.iso.updateNonconformity(id, body, isLead(user));
  }

  @Post("nonconformities/:id/transition")
  @Roles(...LEADS)
  transitionNc(@Param("id", ParseIntPipe) id: number, @Body("to") to: string) {
    return this.iso.transitionNonconformity(id, String(to ?? ""));
  }

  @Get("audits")
  audits() {
    return this.iso.listAudits();
  }

  @Post("audits")
  @Roles(...LEADS)
  createAudit(
    @CurrentUser() user: AuthUser,
    @Body() body: Record<string, unknown>,
  ) {
    return this.iso.createAudit(body, user.id);
  }

  @Patch("audits/:id")
  @Roles(...LEADS)
  updateAudit(
    @Param("id", ParseIntPipe) id: number,
    @Body() body: Record<string, unknown>,
  ) {
    return this.iso.updateAudit(id, body);
  }
}
