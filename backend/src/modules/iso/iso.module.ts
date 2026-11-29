import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Project } from '../projects/entities/project.entity';
import { ProjectDeliverable } from '../projects/expediente/entities/project-deliverable.entity';
import { User } from '../users/entities/user.entity';
import {
  IsoAudit,
  IsoEvidence,
  IsoNonconformity,
  IsoProcedure,
  IsoProcedureRead,
  IsoProcedureVersion,
  IsoRequirementStatus,
} from './entities/iso.entities';
import { IsoController } from './iso.controller';
import { IsoService } from './iso.service';

/** Calidad (ISO): matriz, procedimientos, no conformidades y auditorías (migración 048). */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      IsoProcedure,
      IsoProcedureVersion,
      IsoProcedureRead,
      IsoRequirementStatus,
      IsoEvidence,
      IsoAudit,
      IsoNonconformity,
      ProjectDeliverable,
      Project,
      User,
    ]),
  ],
  providers: [IsoService],
  controllers: [IsoController],
})
export class IsoModule {}
