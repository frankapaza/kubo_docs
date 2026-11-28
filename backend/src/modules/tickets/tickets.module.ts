import { MinimumDocsModule } from '../minimum-docs/minimum-docs.module';
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Ticket } from './entities/ticket.entity';
import { TicketEvent } from './entities/ticket-event.entity';
import { SlaPolicy } from './entities/sla-policy.entity';
import { SupportAgent } from './entities/support-agent.entity';
import { ClientSystem } from './entities/client-system.entity';
import { System } from './entities/system.entity';

import { TicketsRepository } from './tickets.repository';
import { TicketEventsRepository } from './ticket-events.repository';
import { SlaPoliciesRepository } from './sla-policies.repository';
import { SupportAgentsRepository } from './support-agents.repository';
import { ClientSystemsRepository } from './client-systems.repository';
import { TicketSystemGuard } from './ticket-system-guard.service';
import { SystemsRepository } from './systems.repository';
import { TicketEventsService } from './ticket-events.service';
import { SlaService } from './sla.service';
import { TicketsService } from './tickets.service';
import { TicketTransitionsService } from './ticket-transitions.service';
import { TicketAssignmentService } from './ticket-assignment.service';
import { TicketConclusionService } from './ticket-conclusion.service';
import { TicketAIService } from './ticket-ai.service';
import { ClientSystemsService } from './client-systems.service';
import { SystemsService } from './systems.service';
import { SupportAgentsService } from './support-agents.service';
import { SlaRiskScheduler } from './sla-risk.scheduler';
import { TicketsRealtimeGateway } from './tickets-realtime.gateway';
import { TicketsController } from './tickets.controller';
import { ClientSystemsController } from './client-systems.controller';
import { SystemsController } from './systems.controller';
import { SupportAgentsController } from './support-agents.controller';
import { ClientsModule } from '../clients/clients.module';
import { ProjectsModule } from '../projects/projects.module';
import { UsersModule } from '../users/users.module';
import { IntegrationsModule } from '../integrations/integrations.module';
import { AIModule } from '../ai/ai.module';
import { TranscriptionsModule } from '../transcriptions/transcriptions.module';
import { DocumentsModule } from '../documents/documents.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Ticket, TicketEvent, SlaPolicy, SupportAgent, ClientSystem, System]),
    // Sin opciones: el gateway pasa el secreto en cada verificación, igual que AuthModule.
    JwtModule.register({}),
    ClientsModule,
    ProjectsModule,
    UsersModule,
    IntegrationsModule,
    AIModule,
    TranscriptionsModule,
    DocumentsModule,
    MinimumDocsModule,
  ],
  providers: [
    TicketSystemGuard,
    TicketsRepository,
    TicketEventsRepository,
    SlaPoliciesRepository,
    SupportAgentsRepository,
    ClientSystemsRepository,
    TicketEventsService,
    SlaService,
    TicketsService,
    TicketTransitionsService,
    TicketAssignmentService,
    TicketConclusionService,
    TicketAIService,
    ClientSystemsService,
    SystemsRepository,
    SystemsService,
    SupportAgentsService,
    SlaRiskScheduler,
    TicketsRealtimeGateway,
  ],
  controllers: [TicketsController, ClientSystemsController, SystemsController, SupportAgentsController],
  exports: [
    TicketSystemGuard,
    TicketsRepository,
    TicketEventsRepository,
    SlaPoliciesRepository,
    SupportAgentsRepository,
    ClientSystemsRepository,
    TicketEventsService,
    SlaService,
    TicketsService,
    TicketTransitionsService,
    TicketAssignmentService,
    ClientSystemsService,
    SystemsRepository,
    SystemsService,
    SupportAgentsService,
    TicketsRealtimeGateway,
  ],
})
export class TicketsModule {}
