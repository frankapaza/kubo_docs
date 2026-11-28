import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { StorageModule } from '../../common/storage/storage.module';
import { ProjectsModule } from '../projects/projects.module';
import { Ticket } from '../tickets/entities/ticket.entity';
import { WorkItemAttachment } from '../work-items/entities/work-item-attachment.entity';
import { WorkItem } from '../work-items/entities/work-item.entity';
import { MinimumDocument } from './entities/minimum-document.entity';
import { MinimumDocsController, PortalTicketConformityController, ProjectMinimumDocsController } from './minimum-docs.controller';
import { MinimumDocsService } from './minimum-docs.service';

/**
 * Documentos mínimos. No importa los módulos de requerimientos ni de tickets
 * (lee sus tablas directamente): son ellos los que importan este para el
 * bloqueo de cierre, sin ciclo.
 */
@Module({
  imports: [TypeOrmModule.forFeature([MinimumDocument, WorkItem, WorkItemAttachment, Ticket]), StorageModule, ProjectsModule],
  providers: [MinimumDocsService],
  controllers: [MinimumDocsController, ProjectMinimumDocsController, PortalTicketConformityController],
  exports: [MinimumDocsService],
})
export class MinimumDocsModule {}
