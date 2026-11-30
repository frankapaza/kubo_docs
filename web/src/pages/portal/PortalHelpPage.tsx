import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import {
  PORTAL_TICKET_DESCRIPTION_MAX_LENGTH,
  PORTAL_TICKET_SUBJECT_MAX_LENGTH,
} from '../../api/portal.api';
import type { PortalTicketEventType, TicketStatus } from '../../api/types';
import { Badge } from '../../components/ui/Badge';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { ArrowLeftIcon, CheckIcon, InfoIcon, XIcon } from '../../components/ui/Icon';
import { STATUS_LABELS } from '../tickets/ticket-ui';
import { STATUS_TONES } from './PortalTicketsListPage';

/**
 * Manual del usuario de cliente, en «usted» como los correos. Página de solo
 * lectura: no llama a la API ni guarda estado, así que se puede abrir con la
 * sesión recién iniciada y sin ningún ticket creado todavía.
 *
 * Todo lo que se afirma aquí está sacado del código, no de lo que sería
 * razonable que hiciera una mesa de servicio. Si cambia el comportamiento,
 * hay que cambiar esta página:
 *  - estados y etiquetas: `STATUS_LABELS` (espejo de `TicketStatus`);
 *  - eventos del historial: `PortalTicketEventType`, que refleja la lista
 *    blanca `CLIENT_VISIBLE_EVENT_TYPES` de `portal-tickets.service.ts`;
 *  - topes del formulario: las constantes de `portal.api.ts`;
 *  - adjuntos (tipos, 10 MB por archivo, 100 MB por ticket, 10 por mensaje):
 *    `ticket-messages/domain/attachment-rules.ts` y `FileDropZone`;
 *  - conformidad tácita a los 3 días: `TACIT_CONFORMITY_DAYS`;
 *  - correo entrante: `inbound-email.service.ts` (remitente registrado, código
 *    en el asunto, ticket cerrado → ticket nuevo, adjuntos no se importan);
 *  - correos al cliente: los seis disparadores CLIENT de `notification-rules.ts`,
 *    que van solo a quien creó el ticket;
 *  - bloqueo del inicio de sesión: `throttler.config.ts` (5 intentos por minuto).
 *
 * Los tres `Record` de abajo están tipados por la unión completa: si el
 * backend añade un estado o publica un evento nuevo, esto deja de compilar y
 * alguien tiene que escribir su explicación en vez de dejar un hueco.
 */

interface Section {
  id: string;
  title: string;
}

const SECTIONS: Section[] = [
  { id: 'que-es', title: 'Qué es este portal' },
  { id: 'ingresar', title: 'Cómo entrar' },
  { id: 'crear-ticket', title: 'Cómo pedir atención' },
  { id: 'como-escribir', title: 'Cómo describir su problema' },
  { id: 'conversacion', title: 'La conversación con el equipo' },
  { id: 'estados', title: 'Qué significa cada estado' },
  { id: 'conformidad', title: 'Cuando le avisamos que está resuelto' },
  { id: 'historial', title: 'Qué verá en el historial' },
  { id: 'correos', title: 'Los avisos por correo' },
  { id: 'urgente', title: 'Si el asunto es urgente' },
  { id: 'otras', title: 'Requerimientos, informes y equipo' },
  { id: 'limites', title: 'Lo que todavía no se puede hacer' },
];

/** Qué significa cada estado para quien pidió la atención, no para nosotros. */
const STATUS_MEANING: Record<TicketStatus, string> = {
  NUEVO: 'Lo recibimos. Está en la cola y todavía nadie lo revisó.',
  TRIAJE: 'Lo estamos leyendo y clasificando para saber a quién le corresponde.',
  ASIGNADO: 'Ya tiene una persona responsable, pero aún no empieza a trabajarlo.',
  EN_ATENCION: 'Alguien está trabajando en su caso en este momento.',
  ESPERA_CLIENTE:
    'Necesitamos algo de su parte (un dato, una confirmación, un acceso). Mientras esté así, el caso está en pausa; en cuanto nos responda, vuelve a «En atención».',
  DERIVADO: 'Pasó a un equipo más especializado porque no se resolvía en el primer nivel.',
  RESUELTO:
    'Lo dimos por solucionado y esperamos su confirmación. Si algo sigue fallando, escríbanos en la conversación.',
  CERRADO: 'El caso terminó. Ya no admite mensajes nuevos.',
};

/** Los ocho eventos que el portal publica, explicados. */
const EVENT_MEANING: Record<PortalTicketEventType, string> = {
  CREATED: 'El momento exacto en que se registró su solicitud.',
  TRIAGED: 'Terminamos de leerla y clasificarla.',
  STATUS_CHANGED: 'El caso cambió de estado. Debajo verá de cuál a cuál.',
  TAKEN: 'Un técnico lo tomó y empezó a trabajarlo.',
  ESCALATED: 'Lo pasamos a un equipo más especializado.',
  RESOLVED: 'Lo dimos por solucionado.',
  REOPENED: 'Lo volvimos a abrir porque la solución no fue suficiente.',
  CLOSED: 'El caso se cerró.',
};

/**
 * Mismas etiquetas que pinta `PortalTicketDetailPage` para cada evento. Se
 * repiten aquí en vez de importarse porque allí son un detalle interno de esa
 * página; lo que importa es que digan lo mismo, y el `Record` tipado sobre la
 * unión completa obliga a cubrir cualquier evento nuevo en los dos sitios.
 */
const PORTAL_EVENT_LABELS: Record<PortalTicketEventType, string> = {
  CREATED: 'Ticket creado',
  TRIAGED: 'Triaje realizado',
  STATUS_CHANGED: 'Cambio de estado',
  TAKEN: 'Tomado por soporte',
  ESCALATED: 'Derivado',
  RESOLVED: 'Resuelto',
  REOPENED: 'Reabierto',
  CLOSED: 'Cerrado',
};

/** Orden de lectura del historial: el mismo del ciclo de vida, no el del enum. */
const EVENT_ORDER: PortalTicketEventType[] = [
  'CREATED',
  'TRIAGED',
  'TAKEN',
  'STATUS_CHANGED',
  'ESCALATED',
  'RESOLVED',
  'REOPENED',
  'CLOSED',
];

const STATUS_ORDER: TicketStatus[] = [
  'NUEVO',
  'TRIAJE',
  'ASIGNADO',
  'EN_ATENCION',
  'ESPERA_CLIENTE',
  'DERIVADO',
  'RESUELTO',
  'CERRADO',
];

/** Buzón de soporte que lee el correo entrante (ver `inbound-email`). */
const SUPPORT_MAILBOX = 'ticket@kuboti.com';

export default function PortalHelpPage() {
  return (
    <div className="space-y-6">
      <Link
        to="/portal/tickets"
        className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900 transition"
      >
        <ArrowLeftIcon size={14} />
        Volver a mis tickets
      </Link>

      <div>
        <h1 className="text-xl font-bold text-slate-900">Guía de ayuda</h1>
        <p className="text-sm text-slate-500 mt-1">
          Cómo pedir soporte y qué esperar después. Se lee en cinco minutos.
        </p>
      </div>

      {/*
        `nav` a propósito: la hoja de impresión global (web/src/index.css)
        oculta `nav`, `header` y `aside`, así que el índice no ensucia el papel.
      */}
      <nav aria-label="Secciones de la guía">
        <Card>
          <CardBody>
            <ol className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2 text-sm">
              {SECTIONS.map((s, i) => (
                <li key={s.id} className="flex gap-2">
                  <span className="text-slate-400 tabular-nums">{i + 1}.</span>
                  <a
                    href={`#${s.id}`}
                    className="text-kubo-primary hover:text-kubo-primary-dark hover:underline"
                  >
                    {s.title}
                  </a>
                </li>
              ))}
            </ol>
          </CardBody>
        </Card>
      </nav>

      <HelpSection id="que-es" title="Qué es este portal">
        <p>
          Es el canal directo para pedirnos soporte sobre los sistemas que su empresa tiene con
          nosotros. Desde aquí registra su solicitud, conversa con el equipo y sigue el avance sin
          tener que llamar ni preguntar por dónde va.
        </p>
        <p>
          Cada solicitud se convierte en un <strong>ticket</strong> con un código propio (por
          ejemplo <Code>KB-0042</Code>). Ese código es la referencia de su caso: menciónelo cuando nos
          escriba por cualquier otro canal.
        </p>
        <p>
          Todas las personas de su empresa que tienen acceso al portal ven todos los tickets de la
          empresa, no solo los propios. Los tickets de otras empresas no son visibles de ninguna
          forma.
        </p>
      </HelpSection>

      <HelpSection id="ingresar" title="Cómo entrar">
        <p>
          Ingrese con su correo y su contraseña en <Code>/portal/login</Code>.
        </p>

        <Note tone="info" title="No hay registro por cuenta propia">
          Las cuentas las crea nuestro equipo o el administrador del portal en su empresa, desde{' '}
          <strong>Mi equipo</strong>. Quien recibe una invitación por correo elige allí su
          contraseña; el enlace vale 7 días. Si necesita acceso para otra persona, pídaselo al
          administrador de su empresa o a su contacto habitual con nosotros.
        </Note>

        <Note tone="warning" title="Si olvidó su contraseña">
          No hay un enlace de «Olvidé mi contraseña»: hoy no se puede restablecer por cuenta propia.
          Escríbanos y le generamos una nueva.
        </Note>

        <p>
          Si el correo o la contraseña no coinciden, el mensaje es siempre el mismo:{' '}
          <em>«Correo o contraseña incorrectos»</em>. No indica cuál de los dos falló, y es a
          propósito: así nadie puede averiguar desde fuera qué correos tienen cuenta.
        </p>
        <p>
          Después de cinco intentos fallidos en un minuto, el sistema deja de aceptar intentos desde
          su conexión por un momento. Si le ocurre, espere un minuto antes de volver a probar.
        </p>
        <p>
          La sesión se renueva sola mientras use el portal. Si pasa varios días sin entrar, le
          pedirá la contraseña de nuevo.
        </p>
      </HelpSection>

      <HelpSection id="crear-ticket" title="Cómo pedir atención">
        <p>
          En <strong>Mis tickets</strong>, pulse <strong>Nuevo ticket</strong>. El formulario tiene
          estos campos:
        </p>

        <dl className="space-y-3">
          <FieldDoc name="Sistema" hint="Obligatorio si su empresa tiene sistemas registrados">
            La lista de los sistemas que su empresa tiene con nosotros. Elegir el correcto hace que
            el ticket llegue antes a quien conoce ese sistema.
          </FieldDoc>
          <FieldDoc
            name="Asunto"
            required
            hint={`Hasta ${PORTAL_TICKET_SUBJECT_MAX_LENGTH} caracteres`}
          >
            Una línea que resuma el problema. Es lo primero que se lee en la bandeja.
          </FieldDoc>
          <FieldDoc
            name="Descripción"
            required
            hint={`Hasta ${PORTAL_TICKET_DESCRIPTION_MAX_LENGTH.toLocaleString('es-PE')} caracteres`}
          >
            El detalle completo. Tiene espacio de sobra: aprovéchelo.
          </FieldDoc>
          <FieldDoc name="Archivos adjuntos" hint="Opcional">
            Capturas de pantalla o documentos que ayuden a entender el problema. Puede arrastrarlos,
            elegirlos con el botón o pegar una captura con <Code>Ctrl+V</Code>. Se aceptan imágenes
            (PNG, JPG, WEBP, GIF) y PDF, de hasta 10 MB cada una, 10 archivos por envío y 100 MB en
            total por ticket.
          </FieldDoc>
        </dl>

        <p>
          Al crearlo, el portal lo lleva directo al detalle del ticket, con su código ya asignado, y
          le enviamos un correo de confirmación. Desde ese momento el caso está en nuestra cola.
        </p>

        <Note tone="info" title="También puede escribirnos por correo">
          Un correo nuevo a <Code>{SUPPORT_MAILBOX}</Code>, enviado desde la dirección con la que está
          registrado en el portal, abre un ticket igual que el formulario. Los archivos adjuntos del
          correo no se cargan solos: si son importantes, súbalos desde el portal.
        </Note>
      </HelpSection>

      <HelpSection id="como-escribir" title="Cómo describir su problema">
        <p>
          Esta es la parte que más rinde. Quien lee su ticket no estaba a su lado: solo tiene lo que
          usted escribió. Una descripción completa se atiende hoy; una descripción vaga empieza con
          un ida y vuelta de preguntas que puede costar un día entero.
        </p>

        <div className="grid gap-4 md:grid-cols-2">
          <ExampleCard tone="bad" title="Poco útil">
            <p className="italic">«El sistema no funciona. Urgente.»</p>
            <p className="mt-3 text-slate-500">
              No sabemos qué sistema, qué pantalla, qué se hizo, qué salió, desde cuándo, ni a
              cuántas personas afecta. Lo primero que recibirá es una pregunta, no una solución.
            </p>
          </ExampleCard>

          <ExampleCard tone="good" title="Útil">
            <p className="italic">
              «Desde hoy 9:15 a. m., al guardar una factura en Facturación → Nueva factura, sale el
              mensaje "Error al registrar el comprobante" y no se graba nada. Pasa con cualquier
              cliente y desde dos computadoras distintas. Ayer funcionaba normal. Ejemplo:
              F001-00234. Somos 4 personas de facturación sin poder emitir; no tenemos forma de
              seguir.» Y una captura del error, pegada con Ctrl+V.
            </p>
            <p className="mt-3 text-slate-500">
              Con esto se puede reproducir el problema y dimensionarlo sin preguntarle nada.
            </p>
          </ExampleCard>
        </div>

        <p className="font-medium text-slate-900">Antes de enviar, revise que esté todo esto:</p>
        <ul className="space-y-1.5">
          {[
            'Qué estaba haciendo: el módulo y la pantalla exactos.',
            'Qué esperaba que pasara y qué pasó en su lugar.',
            'El mensaje de error, copiado tal cual o en una captura de pantalla.',
            'Desde cuándo ocurre y si antes funcionaba.',
            'Si le pasa a todos o solo a usted, y en cuántas computadoras probó.',
            'A cuántas personas está deteniendo y si tienen alguna forma de seguir trabajando.',
            'Un ejemplo concreto: número de documento, código de cliente, fecha del registro.',
          ].map((item) => (
            <li key={item} className="flex gap-2">
              <span className="mt-0.5 text-emerald-600 flex-shrink-0">
                <CheckIcon size={15} />
              </span>
              <span>{item}</span>
            </li>
          ))}
        </ul>

        <Note tone="info" title="Un problema, un ticket">
          Si tiene tres asuntos distintos, cree tres tickets. Cada uno puede ir a una persona
          distinta y se cierra por separado; juntos en uno solo avanzan al ritmo del más lento.
        </Note>
      </HelpSection>

      <HelpSection id="conversacion" title="La conversación con el equipo">
        <p>
          En el detalle de cada ticket está la <strong>conversación</strong>. Ahí verá nuestras
          respuestas y puede escribirnos para agregar información, contestar una pregunta o avisar
          que algo sigue fallando. También puede adjuntar archivos o pegar capturas con{' '}
          <Code>Ctrl+V</Code>, con los mismos tipos y límites del formulario. Un archivo siempre va
          acompañado de un mensaje.
        </p>
        <p>
          Nuestros mensajes aparecen firmados como <strong>Equipo Kubo</strong> y los de su empresa
          como <strong>Su empresa</strong>.
        </p>
        <p>
          Si el ticket está en <strong>Espera cliente</strong>, su respuesta lo reactiva: pasa a{' '}
          <strong>En atención</strong> en ese mismo momento y el tiempo en pausa no cuenta en
          contra.
        </p>

        <Note tone="info" title="Responder por correo">
          Cuando le escribimos, también puede contestar directamente el correo, desde la dirección
          con la que está registrado y sin quitar el código <Code>[KB-…]</Code> del asunto. Su
          respuesta se agrega a la conversación del ticket. Los archivos adjuntos del correo no se
          cargan solos: súbalos desde el portal.
        </Note>

        <p>
          Un ticket <strong>Cerrado</strong> ya no admite mensajes. Si el problema vuelve, cree un
          ticket nuevo. Si responde por correo a un ticket cerrado, su mensaje abre un ticket nuevo
          que hace referencia al anterior.
        </p>
      </HelpSection>

      <HelpSection id="estados" title="Qué significa cada estado">
        <p>
          El estado indica en qué punto va su caso. Lo ve en la lista y arriba del detalle. Estos son
          todos los que existen:
        </p>

        <div className="overflow-x-auto -mx-5 px-5">
          <table className="w-full min-w-[34rem] text-sm">
            <thead>
              <tr className="text-left text-xs font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-100">
                <th className="py-2 pr-4">Estado</th>
                <th className="py-2">Qué quiere decir</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 align-top">
              {STATUS_ORDER.map((s) => (
                <tr key={s}>
                  <td className="py-3 pr-4 whitespace-nowrap">
                    <Badge tone={STATUS_TONES[s]} dot>
                      {STATUS_LABELS[s]}
                    </Badge>
                  </td>
                  <td className="py-3 text-slate-600">{STATUS_MEANING[s]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <Note tone="warning" title="Atención con «Espera cliente»">
          Ese estado significa que necesitamos algo de su parte. Mientras siga así, no podemos
          avanzar: respóndanos en la conversación del ticket o contestando el correo, y el caso se
          reactiva.
        </Note>

        <p>
          El orden no siempre es el de la tabla. Un ticket puede volver de <strong>Resuelto</strong>{' '}
          a <strong>En atención</strong> si la solución no alcanzó, y puede cerrarse desde casi
          cualquier punto. <strong>Cerrado</strong> sí es el final.
        </p>
      </HelpSection>

      <HelpSection id="conformidad" title="Cuando le avisamos que está resuelto">
        <p>
          Cuando terminamos de atender su caso, el ticket pasa a <strong>Resuelto</strong> y le
          enviamos un correo. En el detalle del ticket aparece el recuadro{' '}
          <strong>«¿Quedó resuelto?»</strong>:
        </p>
        <ul className="list-disc pl-5 space-y-1 text-slate-600">
          <li>
            Si todo funciona bien, pulse <strong>Confirmar que quedó resuelto</strong>. Con eso
            podemos cerrar el ticket.
          </li>
          <li>
            Si algo sigue fallando, escríbanos en la conversación explicando qué pasa. El equipo lo
            revisa y, si corresponde, lo reabre.
          </li>
          <li>Si no recibimos respuesta en 3 días, lo damos por conforme.</li>
        </ul>
      </HelpSection>

      <HelpSection id="historial" title="Qué verá en el historial">
        <p>
          En el detalle de cada ticket está también el <strong>Historial</strong>: la lista con fecha
          y hora de todo lo que le fue pasando. Estos son los movimientos que aparecen:
        </p>

        <dl className="space-y-2">
          {EVENT_ORDER.map((e) => (
            <div key={e} className="sm:flex sm:gap-3">
              <dt className="font-medium text-slate-900 sm:w-48 sm:flex-shrink-0">
                {PORTAL_EVENT_LABELS[e]}
              </dt>
              <dd className="text-slate-600">{EVENT_MEANING[e]}</dd>
            </div>
          ))}
        </dl>

        <p className="font-medium text-slate-900">Qué no verá ahí, y no es un error:</p>
        <ul className="list-disc pl-5 space-y-1 text-slate-600">
          <li>
            <strong>Los motivos internos.</strong> Cuando derivamos o cerramos un caso, quien lo hace
            deja anotado por qué. Esa nota es para el equipo y no se publica.
          </li>
          <li>
            <strong>Quién lo está atendiendo.</strong> El nombre del técnico no se muestra.
          </li>
          <li>
            <strong>Prioridades y plazos.</strong> Clasificamos cada ticket y le asignamos un plazo
            interno, pero eso no aparece en el ticket. El cumplimiento de plazos sí figura en el
            informe mensual.
          </li>
          <li>
            <strong>Notas internas.</strong> Lo que el equipo escribe entre sí no llega al portal.
          </li>
        </ul>
      </HelpSection>

      <HelpSection id="correos" title="Los avisos por correo">
        <p>
          Quien creó el ticket recibe un correo cuando:
        </p>
        <ul className="list-disc pl-5 space-y-1 text-slate-600">
          <li>registramos su solicitud;</li>
          <li>necesitamos su respuesta (el ticket pasa a «Espera cliente»);</li>
          <li>le dejamos una respuesta en la conversación;</li>
          <li>el ticket queda resuelto, se reabre o se cierra.</li>
        </ul>
        <p>
          Por seguridad, el correo no copia el contenido de los mensajes: trae el código, el asunto,
          el estado y un enlace para abrir el ticket en el portal.
        </p>
        <Note tone="info" title="Solo lo recibe quien creó el ticket">
          Las demás personas de su empresa no reciben esos correos, aunque sí pueden ver el ticket en
          el portal. Si otra persona debe estar al tanto, compártale el código del ticket.
        </Note>
      </HelpSection>

      <HelpSection id="urgente" title="Si el asunto es urgente">
        <p>
          El formulario no tiene casilla de prioridad, y no es un descuido: la prioridad la decidimos
          nosotros al clasificar el ticket, según cuánto daño hace el problema y qué tan rápido hay
          que resolverlo. Escribir «URGENTE» en mayúsculas en el asunto no cambia ese cálculo.
        </p>
        <p className="font-medium text-slate-900">
          Lo que sí lo cambia es que describa el impacto real:
        </p>
        <ul className="list-disc pl-5 space-y-1 text-slate-600">
          <li>
            <strong>A cuántas personas detiene.</strong> «No puedo yo» y «no puede toda el área de
            almacén» son casos muy distintos.
          </li>
          <li>
            <strong>Si hay manera de seguir trabajando.</strong> Un problema con salida provisional
            pesa menos que uno que deja todo detenido.
          </li>
          <li>
            <strong>Qué se pierde si espera.</strong> Facturación caída un día de cierre no es lo
            mismo que un reporte que se ve raro.
          </li>
          <li>
            <strong>Si hay una fecha de por medio.</strong> Un vencimiento, una entrega, una
            inspección: indíquela.
          </li>
        </ul>
        <p>
          Escriba eso en la descripción, en una frase, y quien clasifica el ticket tendrá lo que
          necesita para darle el lugar que le corresponde.
        </p>
        <Note tone="info" title="Si algo está caído por completo">
          Cree igual el ticket —es lo que deja constancia y pone en marcha el plazo— y avísenos además
          por el canal directo que tenga con nosotros, mencionando el código del ticket.
        </Note>
      </HelpSection>

      <HelpSection id="otras" title="Requerimientos, informes y equipo">
        <dl className="space-y-3">
          <FieldDoc name="Requerimientos" hint="Todos ven; crea el administrador">
            Son pedidos para construir algo nuevo o cambiar un sistema (un cambio o un proyecto), a
            diferencia de los tickets, que son para problemas. Todos pueden seguir su avance; solo el
            administrador del portal en su empresa puede crearlos, completar el detalle que pidamos y
            adjuntar documentos.
          </FieldDoc>
          <FieldDoc name="Informes" hint="Todos">
            El informe de un mes ya cerrado, con sus tickets y requerimientos y el cumplimiento de
            plazos. Se descarga en Excel (CSV) o en PDF.
          </FieldDoc>
          <FieldDoc name="Mi equipo" hint="Solo el administrador">
            Para invitar por correo a otras personas de su empresa, reenviar invitaciones y quitar el
            acceso a quien ya no lo necesita.
          </FieldDoc>
          <FieldDoc name="Integraciones" hint="Solo el administrador">
            Claves de solo lectura para consultar sus tickets y requerimientos desde sus propios
            sistemas, como Power BI o Excel.
          </FieldDoc>
        </dl>
      </HelpSection>

      <HelpSection id="limites" title="Lo que todavía no se puede hacer">
        <p>
          Para que no pierda tiempo buscando un botón que no existe, esto es lo que hoy{' '}
          <strong>no</strong> hace el portal:
        </p>
        <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
          <li>
            <strong>No se puede editar</strong> el asunto ni la descripción de un ticket ya creado.
            Para corregir o agregar algo, escríbalo en la conversación.
          </li>
          <li>
            <strong>No se puede cerrar, cancelar ni reabrir un ticket</strong> desde el portal. Esas
            acciones las hace el equipo: si un caso resuelto sigue fallando, díganoslo en la
            conversación.
          </li>
          <li>
            <strong>No hay recuperación de contraseña</strong> por cuenta propia.
          </li>
          <li>
            <strong>No hay buscador ni filtros</strong> en la lista de tickets: aparecen todos, del
            más reciente al más antiguo.
          </li>
          <li>
            <strong>Los adjuntos de un correo no se cargan solos</strong> al ticket: súbalos desde el
            portal.
          </li>
        </ul>
        <p>
          Si alguna de estas funciones le hace falta a menudo, díganoslo: son cosas que se pueden
          priorizar más adelante.
        </p>
      </HelpSection>

      <p className="text-xs text-slate-400">
        ¿Algo de esta guía no coincide con lo que ve en pantalla? Avísenos y lo corregimos.
      </p>
    </div>
  );
}

function HelpSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-6">
      <Card>
        <CardHeader title={title} />
        <CardBody className="space-y-4 text-sm leading-relaxed text-slate-700">{children}</CardBody>
      </Card>
    </section>
  );
}

function Code({ children }: { children: ReactNode }) {
  return (
    <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-700">
      {children}
    </code>
  );
}

function FieldDoc({
  name,
  required = false,
  hint,
  children,
}: {
  name: string;
  required?: boolean;
  hint: string;
  children: ReactNode;
}) {
  return (
    <div>
      <dt className="flex flex-wrap items-baseline gap-2">
        <span className="font-medium text-slate-900">{name}</span>
        {required && <span className="text-xs font-medium text-red-600">obligatorio</span>}
        <span className="text-xs text-slate-400">{hint}</span>
      </dt>
      <dd className="mt-0.5 text-slate-600">{children}</dd>
    </div>
  );
}

function Note({
  tone,
  title,
  children,
}: {
  tone: 'info' | 'warning';
  title: string;
  children: ReactNode;
}) {
  const styles =
    tone === 'warning'
      ? 'border-amber-200 bg-amber-50 text-amber-900'
      : 'border-sky-200 bg-sky-50 text-sky-900';
  return (
    <div className={`flex gap-3 rounded-lg border px-3.5 py-3 ${styles}`}>
      <span className="mt-0.5 flex-shrink-0" aria-hidden>
        <InfoIcon size={16} />
      </span>
      <div>
        <p className="font-medium">{title}</p>
        <p className="mt-0.5 opacity-90">{children}</p>
      </div>
    </div>
  );
}

function ExampleCard({
  tone,
  title,
  children,
}: {
  tone: 'good' | 'bad';
  title: string;
  children: ReactNode;
}) {
  const good = tone === 'good';
  return (
    <div
      className={`rounded-lg border p-4 ${
        good ? 'border-emerald-200 bg-emerald-50/50' : 'border-red-200 bg-red-50/50'
      }`}
    >
      <p
        className={`flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide ${
          good ? 'text-emerald-700' : 'text-red-700'
        }`}
      >
        <span aria-hidden>{good ? <CheckIcon size={14} /> : <XIcon size={14} />}</span>
        {title}
      </p>
      <div className="mt-2 text-slate-700">{children}</div>
    </div>
  );
}
