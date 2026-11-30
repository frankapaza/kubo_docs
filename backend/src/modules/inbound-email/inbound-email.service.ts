import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';

import { InboundEmailsRepository } from './inbound-emails.repository';
import { IncomingMessage, Mailbox, MAILBOX } from './mailbox.interface';
import { normalizeMessageId } from './message-id';
import { isSyntheticMessageId } from './imap-mailbox.service';
import { correlate } from './domain/correlation';
import {
  domainOf,
  extractTicketCode,
  isAutomaticMessage,
  parseMessageIds,
  stripSubjectPrefixes,
  withEncodedDomain,
} from './domain/message-headers';
import { extractAuthenticatedDomain, isOwnMailbox, judgeAuthentication } from './domain/intake-rules';
import { stripQuotedText } from './domain/quoted-text';
import { appendRequeuedReason, buildRequeuedMessageId, isRequeuedMessageId } from './domain/retry';
import {
  UNKNOWN_REPLY_COOLDOWN_DAYS,
  hasReachedNewTicketCap,
  shouldReplyToUnknown,
} from './domain/throttle';
import { InboundEmail, InboundEmailOutcome } from './entities/inbound-email.entity';

import { EmailService } from '../email/email.service';
import { ClientUser } from '../portal/entities/client-user.entity';
import { ClientUsersService } from '../portal/client-users.service';
import { User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { CreateTicketDto } from '../tickets/dto/create-ticket.dto';
import { EmailOrigin, TicketsService } from '../tickets/tickets.service';
import { PostMessageInput, TicketMessagesService } from '../ticket-messages/ticket-messages.service';
import { WorkspaceService } from '../workspace/workspace.service';
import { ClientSystemsRepository } from '../tickets/client-systems.repository';
import { soleActiveSystemId } from '../tickets/domain/system-requirement';

/**
 * Token de inyección para la dirección del propio buzón (p. ej.
 * `ticket@kuboti.com`), la que `isOwnMailbox` usa para no crear un ticket a
 * partir de un acuse que el propio sistema mandó y que un reenvío o una
 * regla de copia le devolvió.
 *
 * No es un valor fijo en el código: `Mailbox` (este servicio, `./mailbox.interface.ts`)
 * es deliberadamente pequeño y no expone su propia dirección, así que quien
 * arme el módulo de verdad (Task 8, con el buzón IMAP y sus ajustes del
 * espacio de trabajo) la provee aquí, igual que provee `MAILBOX`. Se espera
 * ya como dirección desnuda (sin nombre para mostrar): es un valor de
 * configuración, no una cabecera de correo.
 */
export const INBOUND_MAILBOX_ADDRESS = Symbol('INBOUND_MAILBOX_ADDRESS');

/** Cuántos correos se piden al buzón por pasada. */
export const INBOUND_EMAIL_BATCH_SIZE = 50;

/** Un día y una hora, en milisegundos: lo que hace falta para calcular las ventanas de los dos topes de `domain/throttle.ts`. */
const UN_DIA_EN_MS = 24 * 60 * 60 * 1000;
const UNA_HORA_EN_MS = 60 * 60 * 1000;

/** Lo que hizo una pasada de la ingesta. */
export interface DrainSummary {
  /** Correos que el buzón entregó en esta pasada, se procesaran como se procesaran. */
  fetched: number;
  ticketsCreated: number;
  messagesAdded: number;
  /** Descartados por buzón propio, automático, sin autenticar, Message-ID envenenado o sin contenido. */
  discarded: number;
  /** Autenticados pero de una dirección que no es ni cliente ni personal. */
  unknownSenders: number;
  /** El mismo `Message-ID` ya se había procesado antes: no se repite nada. */
  duplicates: number;
  /** Correos cuyo procesamiento reventó de verdad. Quedan anotados como `ERROR` para poder reintentarlos. */
  errors: number;
}

/** El texto de un error, venga de donde venga. */
function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

/** Código con el que MySQL/mysql2 reporta un choque contra una clave única. */
const MYSQL_DUPLICATE_ENTRY = 'ER_DUP_ENTRY';

/**
 * Si `error` es un choque contra la clave única de `message_id`. Mismo
 * criterio que `ClientUsersService` (ronda de correcciones 2): se mira el
 * código del error que reporta el driver, nunca el texto -- `sqlMessage`
 * cambia de redacción entre versiones de MySQL/mysql2 y no es un contrato
 * estable.
 *
 * Es el único caso en el que `claim` puede fallar sin que sea un fallo de
 * verdad: significa que **otro intento ya reclamó este mismo Message-ID**
 * antes que este -- el mismo desenlace que si `findByMessageId` lo hubiera
 * encontrado al principio, solo que la carrera se decidió un instante más
 * tarde.
 */
function isDuplicateKeyError(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const driverError = error.driverError as { code?: string } | undefined;
  return driverError?.code === MYSQL_DUPLICATE_ENTRY;
}

/**
 * Marca un fallo que **ya se registró** en la fila que este mismo intento
 * había reclamado (`claim`). Existe para que `drain` no vuelva a registrar
 * nada al atrapar la excepción: sin esta marca, `drain` no tiene forma de
 * saber si quien le lanzó el error ya corrigió su propia fila o si el fallo
 * ocurrió antes de reclamar ninguna -- y adivinarlo teniendo que localizar
 * "la fila de este correo" por su `Message-ID` es exactamente el mecanismo
 * que la ronda de correcciones 2 vino a quitar: esa fila podía no ser la de
 * este intento (otro intento la reclamó primero, en una carrera) ni seguir
 * significando lo mismo.
 */
class ClaimedRowFailure extends Error {
  constructor(readonly cause: unknown) {
    super(errorText(cause));
    this.name = 'ClaimedRowFailure';
  }
}

/**
 * El texto de la respuesta a un remitente autenticado pero no registrado
 * (Task 7). Cuatro exigencias, las cuatro deliberadas:
 *
 * - **En español y sin jerga**: quien lo recibe no tiene por qué saber qué es
 *   un ticket, un buzón de ingesta o un `Message-ID`.
 * - **Dice que su dirección no está registrada**, no que "hubo un error": es
 *   accionable, no un genérico "algo salió mal".
 * - **Manda a escribirle a una persona de Kubo, nunca a "su administrador"**:
 *   si la empresa del remitente nunca se dio de alta, ese administrador no
 *   existe del lado de Kubo, y del lado del remitente puede no tener ningún
 *   poder sobre nuestro sistema. Cualquiera de los dos casos deja el mensaje
 *   en un callejón sin salida; "una persona de Kubo" no depende de que la
 *   empresa ya exista en el sistema.
 * - **No cita nada del correo original** (ni el asunto ni el cuerpo): un
 *   buzón que repite de vuelta lo que le mandan es un amplificador -- exacto
 *   el patrón que un ataque de reflexión/spam explota, y exacto lo que
 *   `withAttachmentNote`/`stripQuotedText` evitan en el resto del recorrido
 *   con el contenido de un cliente real.
 *
 * Va marcada como automática (`Auto-Submitted`, ver `handleUnknownSender`)
 * para que un autorespondedor del otro lado no conteste a esto y cierre el
 * bucle -- ese marcado es una propiedad del envío, no del texto, así que no
 * se repite aquí.
 */
function unknownSenderReplyText(): string {
  return (
    'Recibimos su correo, pero esta dirección no está registrada en nuestro sistema, por lo que no ' +
    'pudimos registrar su solicitud.\n\n' +
    'Para atenderle por correo, solicite a su contacto en Kubo que registre su dirección. ' +
    'Una vez registrada, sus próximos correos desde ella abrirán una solicitud automáticamente.'
  );
}

/** Cómo queda el cuerpo del mensaje cuando el correo traía adjuntos. */
function withAttachmentNote(body: string, attachmentNames: string[]): string {
  if (attachmentNames.length === 0) return body;

  const lista = attachmentNames.join(', ');
  const nota =
    attachmentNames.length === 1
      ? `Este correo traía un adjunto (${lista}). No se descarga automáticamente: pídelo aparte.`
      : `Este correo traía ${attachmentNames.length} adjuntos (${lista}). No se descargan automáticamente: pídelos aparte.`;

  return `${body}\n\n${nota}`;
}

/** El asunto ya sin `Re:`/`Fwd:` acumulados, o `undefined` si no queda nada útil. */
function cleanSubject(subject: string | null): string | undefined {
  if (subject === null) return undefined;
  const cleaned = stripSubjectPrefixes(subject).trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

/** Los identificadores de `In-Reply-To`/`References`, ya normalizados para consultar la base. */
function headerMessageIds(message: IncomingMessage): string[] {
  const inReplyTo = message.headers['in-reply-to'] ?? null;
  const references = message.headers['references'] ?? null;
  return [...parseMessageIds(inReplyTo), ...parseMessageIds(references)].map(normalizeMessageId);
}

/**
 * El mensaje tal y como llega, con `from` recortado y en minúscula. Se hace
 * **una sola vez**, al principio del recorrido, y todo lo demás --
 * `isOwnMailbox`, las dos búsquedas de remitente, lo que se guarda en
 * `inbound_emails.from_address`, a quién se le contesta, el cruce de
 * dominios de `processOne` -- lee de aquí.
 *
 * **Ronda de correcciones 2 de la Task 8**: esta función ya NO desenvuelve
 * un `<...>` con `extractSenderAddress`. Antes sí lo hacía, confiando en que
 * `IncomingMessage.from` podía llegar en forma "nombre <dirección>" y que
 * `extractSenderAddress` la resolvería aquí, en un único sitio. El problema
 * es que el adaptador (`ImapMailboxService.extractFromAddress`, Task 8) ya
 * no entrega esa forma -- entrega la dirección que el propio analizador de
 * `mailparser` extrajo, con su gramática completa (comillas, comentarios) --
 * y esa dirección puede, legítimamente, contener un `<...>` **dentro de un
 * local-part entrecomillado** (`"<jefe@kuboti.com>"@evil.com`, válido por
 * RFC 5322). Volver a pasarla por el regex ingenuo de `extractSenderAddress`
 * tomaba ese `<...>` interno como si fuera un nombre para mostrar envolviendo
 * la dirección, y devolvía `jefe@kuboti.com` -- la víctima -- en vez de la
 * dirección real del atacante. Aplicar una expresión pensada para
 * desambiguar sobre un valor que **ya está desambiguado** es el defecto, no
 * el regex en sí: por eso aquí ya no se aplica ninguna, solo se normaliza
 * mayúsculas/espacios -- lo mismo que ya hacía `extractSenderAddress` al
 * final, sin la parte que interpretaba `<...>`.
 *
 * **El dominio, además, se reescribe a su forma codificada (`withEncodedDomain`,
 * ronda de correcciones final de la Task 9).** No solo por el cruce de
 * dominios de `processOne` (que ya normaliza los dos lados por su cuenta, vía
 * `domainOf`/`extractAuthenticatedDomain`): `message.from` tal cual sale de
 * aquí es también lo que `ClientUsersService.findByEmail` usa para buscar al
 * cliente, lo que `isOwnMailbox` compara, y lo que se guarda en
 * `inbound_emails.from_address`. Si un dominio internacionalizado llegara
 * aquí con caracteres nacionales (el mismo defecto de `mailparser` que
 * `normalizeDomain` documenta), esa búsqueda viajaría a una columna MySQL
 * cuya ordenación por defecto ignora los acentos -- y un dominio real pero
 * distinto, que solo difiera de otro en una tilde, podría confundirse con él.
 * Reescribir aquí, antes de que `from` se use para nada, cierra ese reverso
 * además del cruce.
 */
function withNormalizedFrom(message: IncomingMessage): IncomingMessage {
  return { ...message, from: withEncodedDomain(message.from.trim().toLowerCase()) };
}

/**
 * El recorrido completo de un correo, de la bandeja al hilo. Es el corazón
 * del proyecto: ejecuta, en orden, los ocho pasos de la especificación
 * (`docs/superpowers/specs/2026-08-22-tickets-por-correo-design.md`, sección
 * "El recorrido de un correo"), y **cada descarte se registra con su
 * motivo**, siempre, antes de responder nada.
 *
 * ## El registro se escribe siempre, y antes de responder nada
 *
 * `InboundEmailsRepository.record` se llama en cada camino -- ticket creado,
 * mensaje añadido, cualquier descarte, remitente desconocido -- y **antes**
 * de cualquier efecto hacia fuera. Para el remitente desconocido eso es
 * literal: se registra y solo entonces se manda la respuesta. Para un ticket
 * nuevo o un mensaje añadido, la fila se reclama **antes** de escribir el
 * ticket o el mensaje -- ver `claim`, más abajo, para el porqué exacto.
 *
 * ## Por qué el acuse de un ticket nuevo no lo manda este servicio
 *
 * El diseño lo deja fuera de alcance a propósito ("Responder al cliente
 * desde el correo entrante... las respuestas del equipo salen por donde ya
 * salen: las plantillas de notificación"). `TicketsService.create` ya escribe
 * el evento `CREATED` dentro de su propia transacción, y `plansForEvent` ya
 * sabe mandar `TICKET_CREATED` al cliente con su código -- `NotificationScheduler`
 * lo drena en el minuto siguiente. Duplicar ese envío aquí sería un segundo
 * camino para el mismo correo, con su propia plantilla y su propia lista de
 * variables a mantener sincronizada. La única respuesta que **sí** sale de
 * aquí es la del remitente desconocido, porque ahí no hay ticket ni evento
 * del que colgarla.
 *
 * ## Un correo roto no para a los demás
 *
 * Cada correo del lote se procesa en su propio `try`: un error de verdad se
 * anota como `ERROR` (con su motivo, para poder investigarlo y reintentarlo
 * desde la pantalla de la Task 9) y el siguiente correo se procesa igual. Un
 * correo del personal sin ticket al que corresponder, o una respuesta que
 * queda vacía tras recortar la cita, **no** son un error -- son un desenlace
 * normal, y se descartan como `DESCARTADO_SIN_CONTENIDO` sin lanzar nada:
 * lanzarlos ensuciaría el contador que sirve para detectar problemas de
 * verdad, y la pantalla de reintento los reintentaría para siempre sin que
 * un reintento cambiara nada. El buzón se marca como procesado pase lo que
 * pase -- éxito, descarte o error --, porque ninguno de los tres debe dejar
 * el correo atascado repitiéndose cada minuto.
 *
 * ## A lo que no autentica no se le responde nunca
 *
 * Ni una nota en el log dirigida al remitente, ni un ticket, ni un reintento
 * con otra dirección: un correo sin `dmarc=pass` en la cabecera más externa
 * se descarta en silencio. Contestarle a un remitente falsificado es
 * escribirle a la víctima cuya dirección usó.
 *
 * **`dmarc=pass` no basta por sí solo: tiene que ser pass PARA la dirección
 * que se usa.** Ronda de correcciones 2 de la Task 8: un `dmarc=pass`
 * honesto certifica el dominio del propio atacante (`evil.com`, con su
 * propio SPF/DKIM/DMARC) mientras el sistema, por una ambigüedad genuina del
 * `From` o un error de la librería de análisis, termina leyendo una
 * dirección de OTRO dominio. `processOne` cruza el dominio que
 * `extractAuthenticatedDomain` certificó contra `domainOf(message.from)`
 * inmediatamente después de `judgeAuthentication`, y rechaza si no
 * coinciden -- ver el docblock de `ImapMailboxService` para los seis
 * vectores que este cruce cierra sin necesitar acertar ningún análisis del
 * `From`.
 */
@Injectable()
export class InboundEmailService {
  private readonly logger = new Logger(InboundEmailService.name);

  constructor(
    @Inject(MAILBOX) private readonly mailbox: Mailbox,
    @Inject(INBOUND_MAILBOX_ADDRESS) private readonly mailboxAddress: string,
    private readonly repo: InboundEmailsRepository,
    private readonly tickets: TicketsService,
    private readonly ticketMessages: TicketMessagesService,
    private readonly clientUsers: ClientUsersService,
    private readonly users: UsersService,
    private readonly email: EmailService,
    private readonly workspace: WorkspaceService,
    private readonly clientSystems: ClientSystemsRepository,
  ) {}

  async drain(limit: number = INBOUND_EMAIL_BATCH_SIZE): Promise<DrainSummary> {
    const incoming = await this.mailbox.fetchUnprocessed(limit);
    // Se lee una sola vez por pasada, no por correo: es un ajuste de
    // configuración, no algo que cambie a mitad de un lote. Fallo cerrado
    // (`null`) si la propia consulta revienta -- ver `resolveExpectedServerId`.
    const expectedServerId = await this.resolveExpectedServerId();
    const summary: DrainSummary = {
      fetched: incoming.length,
      ticketsCreated: 0,
      messagesAdded: 0,
      discarded: 0,
      unknownSenders: 0,
      duplicates: 0,
      errors: 0,
    };

    for (const raw of incoming) {
      // Normalizado una sola vez, al principio: ver `withNormalizedFrom`.
      const message = withNormalizedFrom(raw);

      try {
        await this.processOne(message, summary, expectedServerId);
      } catch (error) {
        summary.errors += 1;
        // Si el error viene envuelto en `ClaimedRowFailure`, quien lo lanzó
        // ya corrigió su propia fila (por su id de fila, nunca por el
        // Message-ID del correo -- ver el comentario de la clase): registrar
        // aquí además, buscando por Message-ID, es precisamente el mecanismo
        // que sobrescribía la fila de otro intento cuando dos coincidían en
        // el mismo identificador. Se desenvuelve solo para el log, que sí
        // quiere el motivo real y no el nombre de la envoltura.
        const yaRegistrado = error instanceof ClaimedRowFailure;
        const causa = yaRegistrado ? (error as ClaimedRowFailure).cause : error;
        this.logger.error(
          `Fallo al procesar el correo ${message.mailboxRef} (Message-ID crudo "${message.messageId}"): ` +
            errorText(causa),
        );
        if (!yaRegistrado) {
          await this.recordError(message, error);
        }
      }

      // Se marca procesado pase lo que pase: un fallo (de negocio o de
      // marcado en sí) no puede dejar el correo repitiéndose cada pasada. Un
      // fallo del propio `markProcessed` solo se registra en el log -- no hay
      // nada más que hacer con él aquí, y no debe impedir que el resto del
      // lote se marque.
      try {
        await this.mailbox.markProcessed(message.mailboxRef);
      } catch (markError) {
        this.logger.error(
          `No se pudo marcar como procesado el correo ${message.mailboxRef}: ${errorText(markError)}`,
        );
      }
    }

    return summary;
  }

  /**
   * El identificador de servidor esperado (`WorkspaceService.getImapAuthServerId`),
   * o `null` si nadie lo configuró todavía o si la propia consulta revienta.
   * Fallo cerrado, mismo criterio que `allowedToReplyToUnknown`/`newTicketCapReached`/
   * `retry`: no saber cuál es nuestro servidor nunca debe tratarse como "da
   * igual cuál sea" -- `null` hace que `judgeAuthentication` devuelva
   * `SIN_SERVIDOR_PROPIO` para todo correo de esta pasada (ver el docblock de
   * esa función, sección "El ancla que faltaba").
   */
  private async resolveExpectedServerId(): Promise<string | null> {
    try {
      return await this.workspace.getImapAuthServerId();
    } catch (error) {
      this.logger.warn(`No se pudo leer el identificador de servidor esperado: ${errorText(error)}`);
      return null;
    }
  }

  /**
   * Decide qué hacer con un correo y lo hace. No captura nada: un fallo aquí
   * sube tal cual hasta `drain`, que lo registra como `ERROR` y sigue con el
   * siguiente correo del lote.
   */
  private async processOne(
    message: IncomingMessage,
    summary: DrainSummary,
    expectedServerId: string | null,
  ): Promise<void> {
    const messageId = normalizeMessageId(message.messageId);

    // Paso 2 del recorrido: si ya se procesó, no se repite nada -- ni el
    // ticket, ni el registro (la clave única lo impediría igualmente), ni una
    // respuesta. Puede llegar aquí un correo que el buzón ya entregó antes
    // porque `markProcessed` falló la vez anterior: por eso el bucle de
    // `drain` sigue intentando marcarlo aunque este método no haga nada más.
    const yaProcesado = await this.repo.findByMessageId(messageId);
    if (yaProcesado) {
      summary.duplicates += 1;
      return;
    }

    // El espacio de Message-ID no es solo de correos entrantes: también lo
    // usan nuestros propios envíos (`tickets.email_message_id`,
    // `ticket_events.sent_message_id`). Un identificador que ya sostiene un
    // aviso o un ticket propio no puede llegar aquí por casualidad -- los
    // clientes de correo generan los suyos garantizando unicidad global--, así
    // que solo llega si alguien lo reutilizó a propósito (reenviado, copiado
    // de un aviso que vio) para que su correo colisione con un hilo ajeno. Si
    // se aceptara, ese identificador tendría dos "dueños": la próxima
    // respuesta legítima al aviso original resolvería a dos tickets a la vez,
    // `correlate` la trataría como ambigua y abriría un ticket nuevo -- la
    // correlación del hilo real quedaría rota para siempre, no solo para este
    // correo.
    const yaReclamado = await this.repo.findTicketsByEmailMessageIds([messageId]);
    if (yaReclamado.length > 0) {
      await this.discard(
        message,
        messageId,
        'DESCARTADO_DUPLICADO',
        'El Message-ID coincide con uno que ya usamos para un aviso o para abrir un ticket propio: ' +
          'se rechaza para no envenenar la correlación de otro hilo.',
      );
      summary.discarded += 1;
      return;
    }

    // Paso 3: nunca un acuse propio que volvió a entrar.
    if (isOwnMailbox(message.from, this.mailboxAddress)) {
      await this.discard(message, messageId, 'DESCARTADO_PROPIO', null);
      summary.discarded += 1;
      return;
    }

    // Paso 4: vacaciones, listas de correo, respuestas automáticas. Nunca se
    // responde -- es lo que corta el bucle de acuses.
    if (isAutomaticMessage(message.headers)) {
      await this.discard(message, messageId, 'DESCARTADO_AUTOMATICO', null);
      summary.discarded += 1;
      return;
    }

    // Paso 5: sin autenticación no hay garantía de quién lo mandó. Se
    // descarta en silencio -- contestar sería escribirle a la víctima de una
    // suplantación, no al remitente real.
    const authVerdict = judgeAuthentication(message.authenticationResults, expectedServerId);
    if (authVerdict !== 'PASA') {
      await this.discard(
        message,
        messageId,
        'DESCARTADO_NO_AUTENTICADO',
        `Autenticación: ${authVerdict}.`,
      );
      summary.discarded += 1;
      return;
    }

    // Paso 5b (ronda de correcciones 2): el "pass" de DMARC certifica un
    // dominio concreto -- el que declara en `header.from=`, dentro de la
    // propia cabecera --, y ese dominio tiene que ser el mismo que el de la
    // dirección que este sistema va a usar como remitente. Esta comprobación
    // existe porque siete intentos de "analizar mejor" el `From`
    // (`ImapMailboxService`, ver su docblock) no bastaron: al menos dos
    // vectores no son un análisis insuficiente, sino ambigüedades genuinas
    // (dos cabeceras `From` duplicadas) o un error de la propia `mailparser`
    // -- una dependencia en la que hay que confiar para todo lo demás. Ningún
    // análisis adicional del texto cierra esos dos; comprobar la invariante
    // sí, sea cual sea la dirección que cualquier análisis haya extraído.
    // `null` en cualquiera de los dos lados (sin `header.from=`, o un `from`
    // sin `@`) cuenta como no coincidencia -- nunca como "probablemente
    // igual".
    const dominioAutenticado = extractAuthenticatedDomain(message.authenticationResults, expectedServerId);
    const dominioRemitente = domainOf(message.from);
    if (dominioAutenticado === null || dominioAutenticado !== dominioRemitente) {
      await this.discard(
        message,
        messageId,
        'DESCARTADO_NO_AUTENTICADO',
        `Autenticación: el dominio que DMARC certificó (${dominioAutenticado ?? 'ninguno'}) no ` +
          `coincide con el dominio del remitente identificado (${dominioRemitente ?? 'ninguno'}).`,
      );
      summary.discarded += 1;
      return;
    }

    // Paso 6: el remitente tiene que ser alguien conocido. Primero un usuario
    // de cliente -- es el caso que abre o alimenta tickets --, y solo si no
    // lo es, personal del equipo. El orden no es arbitrario: una dirección no
    // puede ser las dos cosas a la vez, pero mirar primero al cliente es
    // mirar primero el camino que de verdad importa (crear el ticket).
    const clientUser = await this.clientUsers.findByEmail(message.from);
    if (clientUser && clientUser.isActive) {
      await this.handleClientSender(message, messageId, clientUser, summary);
      return;
    }

    const staffUser = await this.users.findByEmail(message.from);
    if (staffUser && staffUser.isActive) {
      await this.handleStaffSender(message, messageId, staffUser, summary);
      return;
    }

    await this.handleUnknownSender(message, messageId);
    summary.unknownSenders += 1;
  }

  // ---------------------------------------------------------------------------
  // Los tres remitentes posibles, una vez que autenticó.
  // ---------------------------------------------------------------------------

  /**
   * Paso 7 del recorrido, para un usuario de cliente: se correlaciona con un
   * ticket existente y, si no hay, se crea uno nuevo. El `clientId` que
   * decide de quién es el ticket sale **siempre** de `clientUser`, nunca de
   * nada que venga dentro del correo -- ver `correlate` y su comentario sobre
   * la frontera entre empresas.
   */
  /**
   * El sistema con el que nace un ticket por correo: el único asignado y activo
   * del cliente, o ninguno (`soleActiveSystemId`).
   *
   * Si la consulta falla, ninguno: una clasificación no puede costar un correo.
   * El ticket entra sin sistema y el equipo lo asigna en el triaje, igual que
   * cuando el cliente tiene dos o más.
   */
  private async soleSystemOf(clientId: number): Promise<number | null> {
    try {
      return soleActiveSystemId(await this.clientSystems.listActiveByClient(clientId));
    } catch (error) {
      this.logger.warn(
        `No se pudieron leer los sistemas del cliente ${clientId}; el ticket entra sin sistema: ` +
          errorText(error),
      );
      return null;
    }
  }

  private async handleClientSender(
    message: IncomingMessage,
    messageId: string,
    clientUser: ClientUser,
    summary: DrainSummary,
  ): Promise<void> {
    const senderClientId = Number(clientUser.clientId);
    const clientUserId = Number(clientUser.id);

    const headerIds = headerMessageIds(message);
    const byMessageId = await this.repo.findTicketsByEmailMessageIds(headerIds);
    const code = message.subject !== null ? extractTicketCode(message.subject) : null;
    const ticketByCode = code !== null ? await this.repo.findTicketByCode(code) : null;
    const byCode = ticketByCode
      ? { ticketId: ticketByCode.id, clientId: ticketByCode.clientId }
      : null;

    const correlation = correlate({
      inReplyTo: message.headers['in-reply-to'] ?? null,
      references: message.headers['references'] ?? null,
      subject: message.subject,
      byMessageId,
      byCode,
      senderClientId,
    });
    const correlatedTicketId = correlation.kind === 'HILO' ? correlation.ticketId : null;

    // Un ticket cerrado no admite mensajes (`TicketMessagesService.post`): si
    // la respuesta es de un ticket cerrado, se abre uno nuevo que lo cita, en
    // vez de dejar el correo en ERROR sin que nadie se entere.
    const closedTicket = correlatedTicketId !== null ? await this.closedTicketOrNull(correlatedTicketId) : null;
    const continuesThread = correlation.kind === 'HILO' && closedTicket === null;

    // Task 7: el tope de tickets nuevos por dirección y hora
    // (`NEW_TICKETS_MAX_PER_ADDRESS_PER_HOUR`) protege contra el correo mal
    // configurado que abre tickets en bucle -- pero **solo** cuando este
    // correo abriría uno nuevo. Comprobarlo también para `correlation.kind
    // === 'HILO'` dejaría mudo, por ese mismo tope, a un cliente con una
    // conversación viva: es justo el caso legítimo que el freno contra el
    // abuso no debe romper.
    if (!continuesThread) {
      const topeDeTicketsAlcanzado = await this.newTicketCapReached(message.from);
      if (topeDeTicketsAlcanzado) {
        await this.discard(
          message,
          messageId,
          'DESCARTADO_POR_TOPE',
          'Tope de tickets nuevos por dirección y hora.',
          null,
          clientUserId,
        );
        summary.discarded += 1;
        return;
      }
    }

    // El cuerpo recortado (sin la cita del hilo anterior) es lo que se
    // publica; el cuerpo completo se guarda aparte y sin tocar (decisión 7
    // del diseño).
    const strippedBody = stripQuotedText(message.textBody).trim();

    // Un correo normal puede no dejar ningún texto nuevo -- una respuesta que
    // es solo la cita de siempre, o solo una imagen sin una palabra --, y eso
    // no es un fallo del sistema: no hay nada que escribir en ningún lado.
    // Se comprueba antes de intentar nada, no atrapando la excepción que
    // `TicketsService.create`/`TicketMessagesService.post` lanzarían por un
    // cuerpo vacío: eso los habría contado como `ERROR`, con el mismo defecto
    // que el correo del personal sin ticket (ver `handleStaffSender`).
    if (strippedBody.length === 0 && message.attachmentNames.length === 0) {
      await this.discard(
        message,
        messageId,
        'DESCARTADO_SIN_CONTENIDO',
        'La respuesta queda vacía tras recortar la cita del hilo anterior, y no trae ningún adjunto.',
        correlatedTicketId,
        clientUserId,
      );
      summary.discarded += 1;
      return;
    }

    const bodyMd = withAttachmentNote(strippedBody, message.attachmentNames);

    if (continuesThread && correlation.kind === 'HILO') {
      // El ticket ya se conoce: se reclama la fila con él antes de escribir
      // el mensaje (ver `claim`).
      const row = await this.claim(message, messageId, 'MENSAJE_ANADIDO', correlation.ticketId, clientUserId);
      if (row === null) {
        // Perdimos la carrera: otro intento ya reclamó este Message-ID.
        summary.duplicates += 1;
        return;
      }

      const input: PostMessageInput = {
        bodyMd,
        bodyFull: message.textBody,
        // Forzado, nunca por omisión: un canal externo no escribe notas
        // internas, y `TicketMessagesService.post` respeta este campo para
        // un actor del equipo -- solo lo ignora, e impone PUBLICA, para un
        // actor de cliente. Aquí el actor es de cliente, así que hoy este
        // valor no cambiaría el resultado, pero la regla la sostiene esta
        // afirmación explícita y no esa coincidencia.
        visibility: 'PUBLICA',
      };
      try {
        const posted = await this.ticketMessages.post(
          { kind: 'CLIENT', clientUserId, clientId: senderClientId },
          correlation.ticketId,
          input,
        );
        await this.safeAttachInboundEmail(posted.message.id, row.id);
        summary.messagesAdded += 1;
      } catch (error) {
        await this.failClaimedRow(row.id, error);
        throw new ClaimedRowFailure(error);
      }
      return;
    }

    // Sin ticket que continuar (`NUEVO`, sea cual sea el motivo -- incluida
    // la referencia de otra empresa): se crea uno, siempre de la empresa del
    // remitente. Es la prueba que cierra el proyecto: un correo con el
    // código de un ticket ajeno en el asunto no toca ese ticket, abre uno
    // nuevo y propio.
    //
    // El `ticketId` de la fila reclamada todavía no se conoce -- depende del
    // autoincremental que le va a tocar al ticket --, así que se reclama con
    // `null` y se corrige después de crearlo (ver `claim`).
    const row = await this.claim(message, messageId, 'TICKET_CREADO', null, clientUserId);
    if (row === null) {
      // Perdimos la carrera: otro intento ya reclamó este Message-ID.
      summary.duplicates += 1;
      return;
    }

    // El único sistema asignado al cliente, si solo hay uno. Aquí no hay nadie
    // a quien preguntar -- por eso el alta va con `'EXENTO_SIN_QUIEN_ELIJA'` --,
    // pero cuando la empresa arrienda un solo sistema no hay nada que preguntar.
    const systemId = await this.soleSystemOf(senderClientId);

    const dto: CreateTicketDto = {
      rawText: closedTicket
        ? `Continúa del ticket ${closedTicket.code}, que ya estaba cerrado.\n\n${bodyMd}`
        : bodyMd,
      // Sin el código del ticket cerrado: si quedara en el asunto, las
      // respuestas al ticket nuevo llevarían dos códigos y el asunto ya no
      // serviría para correlacionarlas.
      subject: cleanSubject(
        closedTicket && message.subject !== null
          ? message.subject.split(`[${closedTicket.code}]`).join('').replace(/\s{2,}/g, ' ')
          : message.subject,
      ),
      clientId: senderClientId,
      origin: 'EMAIL',
      systemId: systemId ?? undefined,
    } as CreateTicketDto;
    const emailOrigin: EmailOrigin = { emailMessageId: messageId, bodyFull: message.textBody };

    try {
      // Exenta de elegir sistema, y dicho con su nombre: aquí no hay nadie a
      // quien preguntar, y un correo que no se convierte en ticket es una
      // petición de cliente perdida. No se deduce del `origin` (ver
      // `SystemRequirement`).
      const created = await this.tickets.create(
        { kind: 'CLIENT', clientUserId },
        dto,
        emailOrigin,
        'EXENTO_SIN_QUIEN_ELIJA',
      );
      await this.repo.updateOutcome(row.id, { ticketId: Number(created.id) });
      await this.safeAttachInboundEmail(created.firstMessageId, row.id);
      summary.ticketsCreated += 1;
    } catch (error) {
      // Se corrige **solo** la fila que este intento reclamó (`row.id`),
      // nunca buscando por Message-ID: es justo lo que impide que un fallo
      // en este intento le borre el éxito a otra fila -- la del intento que
      // ganó la carrera de `claim`, o la de una fila que ya llevaba el
      // ticket escrito y solo falló el propio `updateOutcome`.
      await this.failClaimedRow(row.id, error);
      throw new ClaimedRowFailure(error);
    }
  }

  /**
   * Paso 6 del recorrido, para el personal: su mensaje entra al hilo como
   * mensaje público del equipo, nunca como nota interna -- un canal externo
   * no escribe notas internas, sea cual sea quien lo mande.
   *
   * El personal no crea tickets por correo -- para eso está el panel --, así
   * que si no hay ningún ticket al que corresponder, o si tras recortar la
   * cita no queda ningún texto (y tampoco hay adjuntos), se descarta como
   * `DESCARTADO_SIN_CONTENIDO`: son desenlaces normales, no un fallo, y no
   * deben pasar por `throw` -- eso los contaría como `ERROR` y la pantalla de
   * reintento (Task 9) los reintentaría para siempre sin que un reintento
   * cambiara nada en un correo que seguirá sin ticket o sin texto.
   *
   * La correlación aquí **no** pasa por `correlate`: esa función existe para
   * sostener la frontera entre empresas, y el personal no tiene una empresa
   * de la que defenderse. Si su correo referencia un ticket por cabecera, ese
   * ticket es el correcto sin más comprobación -- el mismo criterio con el
   * que ya puede escribir en cualquier ticket desde el panel.
   */
  private async handleStaffSender(
    message: IncomingMessage,
    messageId: string,
    staffUser: User,
    summary: DrainSummary,
  ): Promise<void> {
    const ticketId = await this.resolveStaffTicket(message);
    if (ticketId === null) {
      await this.discard(
        message,
        messageId,
        'DESCARTADO_SIN_CONTENIDO',
        'Correo del personal sin ningún ticket al que corresponder ' +
          '(sin cabecera de referencia resuelta, y sin código de ticket propio en el asunto).',
      );
      summary.discarded += 1;
      return;
    }

    // El personal no abre tickets por correo: sobre un ticket cerrado se
    // descarta con el motivo a la vista, en vez de quedar en ERROR y
    // reintentarse para siempre.
    const closedStaffTicket = await this.closedTicketOrNull(ticketId);
    if (closedStaffTicket) {
      await this.discard(
        message,
        messageId,
        'DESCARTADO_SIN_CONTENIDO',
        `El ticket ${closedStaffTicket.code} está cerrado y no admite mensajes; reábrelo o crea uno nuevo desde el panel.`,
        ticketId,
      );
      summary.discarded += 1;
      return;
    }

    const strippedBody = stripQuotedText(message.textBody).trim();
    if (strippedBody.length === 0 && message.attachmentNames.length === 0) {
      await this.discard(
        message,
        messageId,
        'DESCARTADO_SIN_CONTENIDO',
        'El mensaje del personal queda vacío tras recortar la cita del hilo anterior, y no trae ningún adjunto.',
        ticketId,
      );
      summary.discarded += 1;
      return;
    }

    const bodyMd = withAttachmentNote(strippedBody, message.attachmentNames);
    const row = await this.claim(message, messageId, 'MENSAJE_ANADIDO', ticketId, null);
    if (row === null) {
      // Perdimos la carrera: otro intento ya reclamó este Message-ID.
      summary.duplicates += 1;
      return;
    }

    const input: PostMessageInput = {
      bodyMd,
      bodyFull: message.textBody,
      // Forzado también aquí: un actor STAFF sí respeta `visibility` cuando
      // se le pasa (`input.visibility ?? 'PUBLICA'` en `TicketMessagesService.post`),
      // así que dejarlo sin poner apoyaría la regla en ese valor por omisión
      // en vez de en una afirmación. Este es justo el camino donde eso
      // importa de verdad.
      visibility: 'PUBLICA',
    };
    try {
      const posted = await this.ticketMessages.post(
        { kind: 'STAFF', userId: Number(staffUser.id) },
        ticketId,
        input,
      );
      await this.safeAttachInboundEmail(posted.message.id, row.id);
      summary.messagesAdded += 1;
    } catch (error) {
      await this.failClaimedRow(row.id, error);
      throw new ClaimedRowFailure(error);
    }
  }

  /** El ticket al que corresponde el correo de un miembro del personal, o `null` si no hay ninguno. */
  /**
   * El ticket si está CERRADO (con su código, para citarlo), o `null` si está
   * en cualquier otro estado o no se encuentra -- en ese caso se sigue el
   * camino de siempre y es `post` quien decide.
   */
  private async closedTicketOrNull(ticketId: number): Promise<{ code: string } | null> {
    const ticket = await this.repo.findTicketById(ticketId);
    return ticket && ticket.status === 'CERRADO' ? { code: ticket.code ?? `#${ticket.id}` } : null;
  }

  private async resolveStaffTicket(message: IncomingMessage): Promise<number | null> {
    const headerIds = headerMessageIds(message);
    if (headerIds.length > 0) {
      const matches = await this.repo.findTicketsByEmailMessageIds(headerIds);
      const distinctTicketIds = [...new Set(matches.map((m) => Number(m.ticketId)))];
      if (distinctTicketIds.length === 1) return distinctTicketIds[0];
    }

    const code = message.subject !== null ? extractTicketCode(message.subject) : null;
    if (code === null) return null;
    const ticket = await this.repo.findTicketByCode(code);
    return ticket ? Number(ticket.id) : null;
  }

  /**
   * Paso 6 del recorrido cuando la dirección no es de nadie conocido:
   * decisión 2 del diseño, se le responde en vez de ignorarlo en silencio --
   * pero como mucho una vez cada `UNKNOWN_REPLY_COOLDOWN_DAYS` días por
   * dirección, y nunca por encima del tope global `UNKNOWN_REPLY_MAX_PER_HOUR`
   * (Task 7, `domain/throttle.ts`). Sin esos dos topes, encender el buzón de
   * verdad (Task 8) regalaría el dominio a cualquier autorespondedor mal
   * configurado que insistiera, o a quien mandara desconocidos a mansalva
   * solo para gastar la reputación del remitente.
   *
   * El registro se escribe primero -- es el descarte ya decidido, pasara lo
   * que pasara con la respuesta -- y la respuesta se intenta después, sin
   * dejar que su fallo se confunda con un fallo del propio procesamiento del
   * correo (por eso su propio `try`, aquí y no en `drain`).
   */
  private async handleUnknownSender(message: IncomingMessage, messageId: string): Promise<void> {
    const permitido = await this.allowedToReplyToUnknown(message.from);
    if (!permitido) {
      await this.discard(
        message,
        messageId,
        'DESCARTADO_POR_TOPE',
        'Tope de respuestas a remitente desconocido: enfriamiento por dirección, tope global por ' +
          'hora, o fallo al comprobarlos.',
      );
      return;
    }

    await this.discard(message, messageId, 'REMITENTE_DESCONOCIDO', null);

    try {
      await this.email.send({
        to: message.from,
        subject: 'No pudimos registrar su solicitud',
        html: `<p>${unknownSenderReplyText().replace('\n\n', '</p><p>')}</p>`,
        text: unknownSenderReplyText(),
        // Marcado como automático (RFC 3834) para que un autorespondedor del
        // otro lado no nos conteste y forme, con esto, un bucle de acuses.
        headers: { 'Auto-Submitted': 'auto-generated' },
      });
    } catch (error) {
      this.logger.warn(
        `No se pudo responder al remitente desconocido ${message.from}: ${errorText(error)}`,
      );
    }
  }

  /**
   * Las dos consultas que sostienen el tope de respuestas a un desconocido
   * (`domain/throttle.ts` decide con lo que aquí se calcula, nunca al
   * revés): cuántas veces ya se respondió a esta misma dirección dentro del
   * enfriamiento, y cuántas se respondió a cualquiera en la última hora.
   *
   * **Fallo cerrado, explícito.** Si cualquiera de las dos consultas
   * revienta, no hay forma de saber si el tope ya se agotó o no -- y "no se
   * pudo saber" nunca es lo mismo que "no hay historial". Se trata como tope
   * alcanzado y no se responde, en vez de decidir por la ausencia del dato
   * en lugar de por el hecho que debía determinarlo (el mismo defecto que
   * tenía el `as Date` sin guarda de
   * `InboundEmailsRepository.countRepliesToUnknown`).
   */
  private async allowedToReplyToUnknown(address: string): Promise<boolean> {
    try {
      const ahora = Date.now();
      const desdeElEnfriamiento = new Date(ahora - UNKNOWN_REPLY_COOLDOWN_DAYS * UN_DIA_EN_MS);
      const desdeHaceUnaHora = new Date(ahora - UNA_HORA_EN_MS);
      const [repliesToAddressInCooldown, repliesGlobalLastHour] = await Promise.all([
        this.repo.countRepliesToUnknown(address, desdeElEnfriamiento),
        this.repo.countRepliesToUnknown(desdeHaceUnaHora),
      ]);
      return shouldReplyToUnknown({ repliesToAddressInCooldown, repliesGlobalLastHour });
    } catch (error) {
      this.logger.warn(
        `No se pudo comprobar el tope de respuestas a desconocidos para ${address}: ${errorText(error)}`,
      );
      return false;
    }
  }

  /**
   * El tope de tickets nuevos por dirección y hora
   * (`NEW_TICKETS_MAX_PER_ADDRESS_PER_HOUR`, `domain/throttle.ts`): protege
   * contra un cliente con el correo mal configurado abriendo tickets en
   * bucle. Mismo criterio de fallo cerrado que `allowedToReplyToUnknown`: si
   * la consulta revienta, se trata como si el tope ya se hubiera alcanzado y
   * no se crea el ticket.
   *
   * Quien llama es responsable de no invocar esto para una respuesta que ya
   * correlacionó con un hilo existente -- ver el comentario en
   * `handleClientSender` sobre por qué ese caso no debe pasar por aquí.
   */
  private async newTicketCapReached(address: string): Promise<boolean> {
    try {
      const desdeHaceUnaHora = new Date(Date.now() - UNA_HORA_EN_MS);
      const nuevosEnLaUltimaHora = await this.repo.countNewTicketsByAddress(address, desdeHaceUnaHora);
      return hasReachedNewTicketCap(nuevosEnLaUltimaHora);
    } catch (error) {
      this.logger.warn(
        `No se pudo comprobar el tope de tickets nuevos para ${address}: ${errorText(error)}`,
      );
      return true;
    }
  }

  // ---------------------------------------------------------------------------
  // El registro.
  // ---------------------------------------------------------------------------

  private baseRow(message: IncomingMessage, messageId: string): Partial<InboundEmail> {
    return {
      messageId,
      messageIdRaw: message.messageId,
      fromAddress: message.from,
      subject: message.subject,
      sentAt: message.sentAt,
      receivedAt: new Date(),
      attachmentCount: message.attachmentNames.length,
      attachmentNames: message.attachmentNames.length > 0 ? message.attachmentNames : null,
    };
  }

  /** Un descarte de una sola escritura: se decide y se registra en el mismo paso, sin nada fallible entre medias. */
  private discard(
    message: IncomingMessage,
    messageId: string,
    outcome: InboundEmailOutcome,
    reason: string | null,
    ticketId: number | null = null,
    clientUserId: number | null = null,
  ): Promise<InboundEmail> {
    return this.repo.record({
      ...this.baseRow(message, messageId),
      outcome,
      reason,
      ticketId,
      clientUserId,
    });
  }

  /**
   * Reclama la fila **antes** de escribir el ticket o el mensaje que le
   * corresponde. Es lo que cierra la ventana de atomicidad entre esas dos
   * escrituras -- que viven en transacciones distintas y no se pueden unir
   * sin que `TicketsService`/`TicketMessagesService` dejen de manejar la
   * suya propia (fuera de alcance aquí).
   *
   * Antes de esto, el orden era el contrario -- crear primero, registrar
   * después --, y una caída justo entre medias dejaba un ticket sin fila que
   * lo recordara: al reiniciar, `findByMessageId` seguía dando `null` y el
   * mismo correo creaba un **segundo** ticket. Con la fila reclamada primero,
   * la misma caída deja, en cambio, una fila sin su ticket -- `findByMessageId`
   * ya no da `null`, así que el reinicio no repite el correo -- y el
   * compromiso cambia de signo: se pierde ese correo en vez de duplicar el
   * ticket. Se prefiere perder: duplicar significa un segundo acuse al mismo
   * cliente, y eso sí lo nota quien lo recibe.
   *
   * El `ticketId` puede no conocerse todavía (un ticket nuevo depende del
   * autoincremental que le toque): se reclama con `null` y `handleClientSender`
   * lo corrige con `InboundEmailsRepository.updateOutcome` en cuanto existe.
   *
   * Devuelve `null`, y no lanza, cuando el propio `INSERT` choca contra la
   * clave única de `message_id`: significa que **otro intento ya reclamó
   * este mismo Message-ID** un instante antes (ronda de correcciones 2 --
   * antes de esto, quien perdía esa carrera dejaba subir la excepción, y
   * `recordError` la resolvía buscando "la fila de este Message-ID" y
   * encontraba, precisamente, la del intento que sí ganó: la sobrescribía a
   * `ERROR` aunque hubiera terminado bien). Quien llama tiene que tratar un
   * `null` exactamente como el descarte por duplicado que ya hace
   * `findByMessageId` al principio de `processOne` -- no reintenta nada más
   * con este correo.
   *
   * Cualquier otro fallo del `INSERT` sí sube tal cual: no hay fila que
   * reclamar, así que no hay nada que este método pueda corregir por su
   * cuenta.
   */
  private async claim(
    message: IncomingMessage,
    messageId: string,
    outcome: 'TICKET_CREADO' | 'MENSAJE_ANADIDO',
    ticketId: number | null,
    clientUserId: number | null,
  ): Promise<InboundEmail | null> {
    try {
      return await this.repo.record({
        ...this.baseRow(message, messageId),
        outcome,
        reason: null,
        ticketId,
        clientUserId,
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) return null;
      throw error;
    }
  }

  /**
   * Corrige a `ERROR` la fila que **este mismo intento** reclamó con `claim`,
   * identificada por su propio id de fila -- nunca por el `Message-ID` del
   * correo. Es la mitad de la corrección de la ronda de correcciones 2: tocar
   * cualquier fila que no sea exactamente esta es el error que esa ronda vino
   * a cerrar, tanto si la fila ajena pertenece al intento que ganó una
   * carrera de `claim` como si, sin ninguna carrera, el fallo llega después
   * de que el ticket ya se creara y solo reventara el propio `updateOutcome`
   * que le iba a poner el `ticketId`.
   *
   * Un fallo al corregir (la base tampoco acepta este `UPDATE`) solo se
   * registra en el log: no hay ninguna otra fila sobre la que reintentarlo, y
   * la fila original se queda con el resultado provisional que le puso
   * `claim` -- correcto de leer, aunque incompleto.
   */
  private async failClaimedRow(rowId: number, error: unknown): Promise<void> {
    try {
      await this.repo.updateOutcome(rowId, { outcome: 'ERROR', reason: errorText(error) });
    } catch (updateError) {
      this.logger.error(
        `No se pudo corregir a ERROR la fila ${rowId} tras un fallo: ${errorText(updateError)} ` +
          `(motivo original: ${errorText(error)}).`,
      );
    }
  }

  /**
   * Registra un fallo que ocurrió **antes** de que hubiera ninguna fila que
   * reclamar (por ejemplo, al resolver a qué ticket corresponde un correo del
   * personal). Un `INSERT` nuevo, siempre -- nunca busca "la fila de este
   * Message-ID" para corregirla: si hubiera una, `claim`/`failClaimedRow` ya
   * se habrían encargado de ella por su propio id, y buscar aquí por
   * `Message-ID` es precisamente el mecanismo que la ronda de correcciones 2
   * quitó (ver `ClaimedRowFailure`).
   */
  private async recordError(message: IncomingMessage, error: unknown): Promise<void> {
    const messageId = normalizeMessageId(message.messageId);
    try {
      await this.repo.record({
        ...this.baseRow(message, messageId),
        outcome: 'ERROR',
        reason: errorText(error),
        ticketId: null,
        clientUserId: null,
      });
    } catch (recordError) {
      // Ni siquiera el registro del error se pudo escribir. No hay nada más
      // que intentar: se deja constancia en el log y el correo se marcará
      // procesado igual (ver `drain`), porque insistir en cada pasada no lo
      // arregla y sí atasca la cabeza de la cola.
      this.logger.error(
        `No se pudo registrar el fallo del correo ${message.mailboxRef}: ${errorText(recordError)} ` +
          `(motivo original: ${errorText(error)}).`,
      );
    }
  }

  // ---------------------------------------------------------------------------
  // El reintento (Task 9, pantalla de correo entrante).
  // ---------------------------------------------------------------------------

  /**
   * Reintenta una fila en `ERROR`. **No reprocesa: re-encola.** El correo
   * sigue en el buzón -- `markProcessed` solo pone una bandera IMAP, nunca
   * borra ni mueve nada --, así que no hay que releerlo ni guardarlo: basta
   * con deshacer las dos cosas que lo sacaron de la cola. Ver el docblock de
   * `Mailbox.markUnprocessed` para el porqué de este diseño (frente a la
   * alternativa obvia -- volver a leer el correo -- que no es viable: nada
   * en `inbound_emails` guarda el contenido de un correo que falló, y el
   * propio guardián de duplicados (`findByMessageId`) trataría cualquier
   * reproceso como "ya visto" mientras la fila vieja siga con su
   * `message_id` original).
   *
   * **Orden de las dos operaciones, y por qué en ese orden.** Primero se
   * quita la marca en el buzón; solo si eso tuvo éxito se libera la clave
   * única renombrando la fila. Un proceso que muriera justo entre medias
   * dejaría el correo desmarcado pero la fila todavía con su `message_id`
   * original -- y ese es el estado MENOS malo posible: el lector automático
   * de cada minuto (`drain`) va a volver a leer ese correo de todos modos, lo
   * encontrará "ya procesado" por esta misma fila (`findByMessageId`), lo
   * contará como duplicado y lo volverá a marcar como procesado -- el
   * sistema converge solo a un estado consistente, sin que nadie tenga que
   * notarlo. El orden contrario (renombrar primero) es estrictamente peor si
   * se corta ahí: el correo quedaría marcado como procesado **para
   * siempre** -- el reloj automático nunca vuelve a mirar un correo que ya
   * lleva la bandera --, y nada lo repararía salvo que alguien note el
   * problema y pulse "reintentar" otra vez a mano.
   *
   * **No puede duplicar un ticket ya creado.** Si `processOne` falló DESPUÉS
   * de que `tickets.create` ya escribiera el ticket (y solo falló el
   * `updateOutcome` que le iba a poner el `ticketId` a esta fila -- ver
   * `handleClientSender`), la fila queda en `ERROR` con `ticketId: null`: se
   * prefiere perder ese correo a duplicar el ticket (ver el docblock de
   * `claim`). Y si de verdad hay un ticket huérfano de esa caída, el propio
   * `tickets.email_message_id` que `tickets.create` ya escribió con este
   * mismo `Message-ID` hace que el reproceso lo detecte por
   * `findTicketsByEmailMessageIds` y lo descarte como duplicado -- no cree
   * uno segundo. Un `ticketId: null` en una fila `ERROR` es, por construcción,
   * siempre seguro de reencolar por este camino.
   *
   * **Pero SÍ puede duplicar un mensaje de un hilo (y su aviso al cliente) --
   * y aquí no hay ninguna protección equivalente.** Para `MENSAJE_ANADIDO`
   * (cliente o personal), `claim` reclama la fila con el `ticketId` YA
   * CONOCIDO desde el principio (`handleClientSender`/`handleStaffSender`),
   * antes incluso de intentar escribir el mensaje. Si `ticketMessages.post`
   * escribe el mensaje (su transacción confirma) y el fallo llega DESPUÉS
   * -- de vuelta al llamador, antes de que el `catch` de este servicio
   * termine de correr --, la fila igual acaba en `ERROR`, pero con el
   * `ticketId` puesto desde `claim`, no corregido después como en el camino
   * de arriba. **No hay forma de distinguir, solo mirando la fila, esa
   * escritura-que-sí-aterrizó de una que de verdad nunca llegó a escribirse**
   * (`post` rechazando por validación, un ticket cerrado, un fallo de red
   * antes de la transacción...). Ante esa ambigüedad se decide por el mismo
   * criterio que ya sostiene todo este módulo (`claim`): se prefiere perder
   * -- negarse a reencolar -- antes que arriesgar un mensaje repetido y un
   * segundo aviso al mismo cliente, que sí lo nota quien lo recibe. Por eso
   * una fila `ERROR` con `ticketId` puesto no se reencola nunca, aunque en
   * la mayoría de los casos reales el mensaje de verdad no se llegó a
   * escribir: el hecho que se puede leer de la fila no basta para decidir
   * los dos casos por separado, así que se decide por el más seguro.
   */
  async retry(id: number, actorEmail: string): Promise<InboundEmail> {
    const row = await this.repo.findById(id);
    if (!row) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'No se encontró ese correo.' });
    }
    if (row.outcome !== 'ERROR') {
      throw new BadRequestException({
        code: 'CONFLICT',
        message: 'Solo se pueden reintentar los correos que quedaron en error.',
      });
    }
    // El hecho que decide si esta fila YA se reencoló antes no es su
    // `outcome` (que se queda en `ERROR` a propósito, como rastro histórico
    // -- ver el docblock de `domain/retry.ts`): es si su `message_id` ya
    // lleva el sufijo de un reintento anterior. Sin esta comprobación, la
    // pantalla seguiría ofreciendo "reintentar" para siempre sobre la misma
    // fila, y un segundo reintento intentaría desmarcar en el buzón el
    // `Message-ID` ORIGINAL -- que la ingesta ya pudo haber vuelto a procesar
    // hace tiempo con una fila nueva -- reprocesando el correo una segunda
    // vez.
    if (isRequeuedMessageId(row.messageId)) {
      throw new BadRequestException({
        code: 'CONFLICT',
        message: 'Este correo ya se reencoló antes: no se puede reencolar la misma fila dos veces.',
      });
    }
    // Ver el docblock de este método ("No puede duplicar un ticket ya
    // creado" / "Pero SÍ puede duplicar un mensaje de un hilo") para el
    // porqué exacto de decidir por este hecho.
    if (row.ticketId !== null) {
      throw new BadRequestException({
        code: 'CONFLICT',
        message:
          'Esta fila ya tiene un ticket asociado: es posible que el mensaje ya se hubiera escrito antes ' +
          'de que el proceso fallara, y reencolarlo podría duplicarlo (y su aviso al cliente). ' +
          'Comprueba el hilo de ese ticket antes de decidir qué hacer.',
      });
    }
    // Decidido por el hecho (¿es un identificador sintético, que esta
    // ingesta genera cuando el correo original no traía ninguna cabecera
    // `Message-ID` propia -- ver `syntheticMessageId`, `imap-mailbox.service.ts`?),
    // nunca por asumir uno en su lugar. La comprobación anterior aquí
    // (`messageIdRaw === null`) era código muerto: esta ingesta nunca guarda
    // `null` en esa columna, siempre guarda `message.messageId` (ver
    // `toIncomingMessage`), que para un correo sin cabecera propia YA ES el
    // sustituto sintético. Buscar ese valor en el buzón (`markUnprocessed`,
    // que busca por la cabecera `Message-ID`) nunca lo iba a encontrar -- no
    // porque alguien lo haya borrado, sino porque nunca fue una cabecera real
    // del mensaje -- así que se decide aquí, con un motivo verdadero, en vez
    // de dejar que el adaptador lo intente y devuelva un motivo inventado.
    if (row.messageIdRaw === null || isSyntheticMessageId(row.messageIdRaw)) {
      throw new BadRequestException({
        code: 'CONFLICT',
        message:
          'Este correo no traía ninguna cabecera Message-ID propia: no se puede localizar de nuevo en ' +
          'el buzón para reencolarlo.',
      });
    }

    // El interruptor de la ingesta (`WorkspaceService.isImapIngestionEnabled`,
    // el mismo que consulta `InboundEmailScheduler` antes de cada pasada):
    // apagado -- el estado de salida, y el normal durante buena parte de la
    // vida de este proyecto -- ningún reloj automático va a leer el buzón
    // nunca, así que desmarcar el correo y liberar la fila no logra nada:
    // el correo se queda desmarcado en el buzón para siempre, sin que nada
    // lo recoja, mientras la pantalla dice en verde que "se procesará en el
    // siguiente ciclo". Fallo cerrado, igual que `allowedToReplyToUnknown`/
    // `newTicketCapReached`: si la propia consulta revienta, se trata como
    // apagada y no se reencola -- no saber si está encendida nunca debe
    // tratarse como que lo está.
    let ingestionEncendida: boolean;
    try {
      ingestionEncendida = await this.workspace.isImapIngestionEnabled();
    } catch (error) {
      this.logger.warn(
        `No se pudo comprobar el interruptor de la ingesta antes de reencolar la fila ${id}: ` +
          errorText(error),
      );
      ingestionEncendida = false;
    }
    if (!ingestionEncendida) {
      throw new BadRequestException({
        code: 'CONFLICT',
        message:
          'La ingesta de correo está apagada: reencolar este correo no serviría de nada, porque nada ' +
          'lo va a leer del buzón hasta que se encienda.',
      });
    }

    try {
      await this.mailbox.markUnprocessed(row.messageIdRaw);
    } catch (error) {
      // No se toca la fila: si no se pudo reencolar de verdad, renombrarla
      // igual dejaría un `message_id` liberado sin que el correo vaya a
      // volver nunca -- perdido, no reencolado. Mejor decirlo tal cual.
      throw new BadRequestException({
        code: 'REQUEUE_FAILED',
        message: `No se pudo volver a poner este correo en la cola: ${errorText(error)}`,
      });
    }

    const now = new Date();
    await this.repo.updateOutcome(row.id, {
      messageId: buildRequeuedMessageId(row.messageId, row.id, now),
      reason: appendRequeuedReason(row.reason, actorEmail, now),
    });

    const updated = await this.repo.findById(row.id);
    // No debería faltar: se acaba de escribir con este mismo id un instante
    // antes. Si faltara (alguien la borró en el rato entre medias) es un
    // fallo real que hay que decir, no algo que se pueda fingir con los
    // datos que ya se tenían en memoria.
    if (!updated) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'El correo se reencoló, pero ya no se pudo volver a leer su fila.',
      });
    }
    return updated;
  }

  /**
   * Enlaza el mensaje recién escrito con la fila de `inbound_emails` que lo
   * originó (`ticket_messages.inbound_email_id`). Es puramente informativo --
   * de qué correo salió este mensaje del hilo --, así que un fallo aquí no
   * puede tirar todo lo demás: el ticket y el mensaje ya están escritos y son
   * lo que de verdad importa.
   */
  private async safeAttachInboundEmail(messageId: number, inboundEmailId: number): Promise<void> {
    try {
      await this.ticketMessages.attachInboundEmail(messageId, inboundEmailId);
    } catch (error) {
      this.logger.warn(
        `No se pudo enlazar el mensaje ${messageId} con el correo entrante ${inboundEmailId}: ` +
          errorText(error),
      );
    }
  }
}
