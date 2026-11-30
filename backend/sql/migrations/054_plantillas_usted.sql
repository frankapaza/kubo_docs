-- =========================================================================
--  Migración 054 — Plantillas de aviso de tickets: «usted» y pies que dicen
--  la verdad sobre responder
-- =========================================================================
--  1. Las seis plantillas de CLIENTE pasan a «usted», con «Estimado(a)
--     cliente:» y «Saludos cordiales, Equipo Kubo» (docs/guia-de-redaccion.md).
--  2. El correo entrante (ticket@kuboti.com, migraciones 021–024) ya está
--     activo: responder a un aviso SÍ agrega el mensaje al ticket. Los pies
--     de la 017/018 decían lo contrario, y el de «El cliente escribió» le
--     aseguraba al equipo que «el cliente no la vería» cuando en realidad se
--     publica como mensaje público. Los pies nuevos dicen lo que pasa:
--       · cliente: su respuesta se agrega al ticket (desde su dirección
--         registrada y sin quitar el código del asunto);
--       · ticket cerrado: no admite mensajes, abrir uno nuevo;
--       · equipo: tu respuesta la ve el cliente; notas internas en el panel.
--
--  Cada UPDATE está guardado por el texto exacto que sembraron la 015/017/018:
--  una plantilla que un ADMIN ya editó en el panel no se toca. Es idempotente
--  (corre en cada despliegue) y no cambia el número de filas (siguen 9).
-- =========================================================================

USE kubo_devdocs;

SET NAMES utf8mb4;

-- TICKET_CREATED/CLIENT
UPDATE notification_templates SET subject = '[{{codigo}}] Recibimos su solicitud: {{asunto}}'
WHERE trigger_key = 'TICKET_CREATED' AND audience = 'CLIENT'
  AND subject = '[{{codigo}}] Recibimos tu solicitud: {{asunto}}';

UPDATE notification_templates SET body_md = 'Estimado(a) cliente:

Recibimos su solicitud el {{fecha}}. Ya está registrada y la vamos a revisar.

- **Código:** {{codigo}}
- **Asunto:** {{asunto}}
- **Estado:** {{estado}}
- **Empresa:** {{razon_social}}

Puede seguir el avance desde el portal cuando lo desee:
{{enlace_portal}}

Saludos cordiales,
Equipo Kubo

Si responde a este correo desde la dirección con la que está registrado(a) y
sin quitar el código {{codigo}} del asunto, su respuesta se agrega al ticket y
la ve todo el equipo. También puede escribirnos desde el portal.'
WHERE trigger_key = 'TICKET_CREATED' AND audience = 'CLIENT'
  AND body_md = 'Hola,

Recibimos tu solicitud el {{fecha}}. Ya está registrada y la vamos a revisar.

- **Código:** {{codigo}}
- **Asunto:** {{asunto}}
- **Estado:** {{estado}}
- **Empresa:** {{razon_social}}

Puedes seguir el avance desde el portal cuando quieras:
{{enlace_portal}}

Este correo es automático. Si respondes, tu respuesta llega a un buzón que
leemos, pero **no se registra en el ticket ni avisa a nadie automáticamente**.
Para agregar algo, entra al portal y escríbelo ahí: así queda en el ticket y lo
ve todo el equipo.';

-- TICKET_WAITING_CLIENT/CLIENT
UPDATE notification_templates SET subject = '[{{codigo}}] Necesitamos su respuesta: {{asunto}}'
WHERE trigger_key = 'TICKET_WAITING_CLIENT' AND audience = 'CLIENT'
  AND subject = '[{{codigo}}] Necesitamos tu respuesta: {{asunto}}';

UPDATE notification_templates SET body_md = 'Estimado(a) cliente:

Su ticket **{{codigo}}** quedó en espera: necesitamos un dato de su parte para
poder continuar.

- **Asunto:** {{asunto}}
- **Estado:** {{estado}}
- **Desde:** {{fecha}}

Le agradeceremos indicarnos lo solicitado en el portal:
{{enlace_portal}}

Mientras no recibamos su respuesta, el ticket permanece en pausa.

Saludos cordiales,
Equipo Kubo

Si responde a este correo desde la dirección con la que está registrado(a) y
sin quitar el código {{codigo}} del asunto, su respuesta se agrega al ticket y
la ve todo el equipo. También puede escribirnos desde el portal.'
WHERE trigger_key = 'TICKET_WAITING_CLIENT' AND audience = 'CLIENT'
  AND body_md = 'Hola,

Tu ticket **{{codigo}}** quedó en espera. Necesitamos algo de tu parte para
poder continuar.

- **Asunto:** {{asunto}}
- **Estado:** {{estado}}
- **Desde:** {{fecha}}

Entra al portal y déjanos ahí lo que te pedimos:
{{enlace_portal}}

Mientras tanto el ticket queda parado, así que mejor no lo dejes pasar.

Este correo es automático. Si respondes, tu respuesta llega a un buzón que
leemos, pero **no se registra en el ticket ni avisa a nadie automáticamente**:
el ticket seguiría parado. Contéstanos desde el portal, por favor.';

-- TICKET_RESOLVED/CLIENT
UPDATE notification_templates SET body_md = 'Estimado(a) cliente:

Terminamos de atender su ticket **{{codigo}}** el {{fecha}}.

- **Asunto:** {{asunto}}
- **Estado:** {{estado}}

Le pedimos revisarlo y confirmarnos si quedó conforme:
{{enlace_portal}}

Si algo no quedó como esperaba, puede reabrirlo desde el portal.

Saludos cordiales,
Equipo Kubo

Si responde a este correo desde la dirección con la que está registrado(a) y
sin quitar el código {{codigo}} del asunto, su respuesta se agrega al ticket y
la ve todo el equipo. También puede escribirnos desde el portal.'
WHERE trigger_key = 'TICKET_RESOLVED' AND audience = 'CLIENT'
  AND body_md = 'Hola,

Terminamos de atender tu ticket **{{codigo}}** el {{fecha}}.

- **Asunto:** {{asunto}}
- **Estado:** {{estado}}

Revísalo cuando puedas y cuéntanos si quedó bien:
{{enlace_portal}}

Si algo no quedó como esperabas, puedes reabrirlo desde el portal.

Este correo es automático. Si respondes, tu respuesta llega a un buzón que
leemos, pero **no se registra en el ticket ni avisa a nadie automáticamente**.
Usa el portal para comentarnos cualquier cosa.';

-- TICKET_CLOSED/CLIENT
UPDATE notification_templates SET body_md = 'Estimado(a) cliente:

Cerramos su ticket **{{codigo}}** el {{fecha}}.

- **Asunto:** {{asunto}}
- **Estado:** {{estado}}
- **Empresa:** {{razon_social}}

El historial completo queda guardado en el portal, por si lo necesita más
adelante:
{{enlace_portal}}

Gracias por avisarnos.

Saludos cordiales,
Equipo Kubo

Si responde a este correo, su respuesta no se registra en el ticket: un ticket
cerrado ya no admite mensajes. Si el problema vuelve a presentarse, abra un
ticket nuevo desde el portal o escríbanos un correo nuevo.'
WHERE trigger_key = 'TICKET_CLOSED' AND audience = 'CLIENT'
  AND body_md = 'Hola,

Cerramos tu ticket **{{codigo}}** el {{fecha}}.

- **Asunto:** {{asunto}}
- **Estado:** {{estado}}
- **Empresa:** {{razon_social}}

Queda todo el historial guardado en el portal, por si lo necesitas después:
{{enlace_portal}}

Gracias por avisarnos. Si vuelve a pasar, abre un ticket nuevo y lo vemos.

Este correo es automático. Si respondes, tu respuesta llega a un buzón que
leemos, pero **no se registra en el ticket ni avisa a nadie automáticamente**.
Para cualquier cosa, entra al portal.';

-- TICKET_REOPENED/CLIENT
UPDATE notification_templates SET body_md = 'Estimado(a) cliente:

Su ticket **{{codigo}}** se reabrió el {{fecha}} y vuelve a estar en atención.

- **Asunto:** {{asunto}}
- **Estado:** {{estado}}

Puede seguir el avance desde el portal:
{{enlace_portal}}

Saludos cordiales,
Equipo Kubo

Si responde a este correo desde la dirección con la que está registrado(a) y
sin quitar el código {{codigo}} del asunto, su respuesta se agrega al ticket y
la ve todo el equipo. También puede escribirnos desde el portal.'
WHERE trigger_key = 'TICKET_REOPENED' AND audience = 'CLIENT'
  AND body_md = 'Hola,

Tu ticket **{{codigo}}** se reabrió el {{fecha}}. Vuelve a estar en atención.

- **Asunto:** {{asunto}}
- **Estado:** {{estado}}

Puedes seguirlo desde el portal:
{{enlace_portal}}

Este correo es automático. Si respondes, tu respuesta llega a un buzón que
leemos, pero **no se registra en el ticket ni avisa a nadie automáticamente**.
Si tienes que agregar detalles, hazlo en el portal.';

-- TICKET_MESSAGE_FROM_TEAM/CLIENT
UPDATE notification_templates SET subject = '[{{codigo}}] Le respondimos: {{asunto}}'
WHERE trigger_key = 'TICKET_MESSAGE_FROM_TEAM' AND audience = 'CLIENT'
  AND subject = '[{{codigo}}] Te respondimos: {{asunto}}';

UPDATE notification_templates SET body_md = 'Estimado(a) cliente:

Le dejamos una respuesta en su ticket **{{codigo}}** el {{fecha}}.

- **Asunto:** {{asunto}}
- **Estado:** {{estado}}
- **Empresa:** {{razon_social}}

Por seguridad no copiamos el mensaje aquí. Ábralo en el portal para leerlo
completo y continuar la conversación:
{{enlace_portal}}

Saludos cordiales,
Equipo Kubo

Si responde a este correo desde la dirección con la que está registrado(a) y
sin quitar el código {{codigo}} del asunto, su respuesta se agrega al ticket y
la ve todo el equipo. También puede escribirnos desde el portal.'
WHERE trigger_key = 'TICKET_MESSAGE_FROM_TEAM' AND audience = 'CLIENT'
  AND body_md = 'Hola,

Te dejamos una respuesta en tu ticket **{{codigo}}** el {{fecha}}.

- **Asunto:** {{asunto}}
- **Estado:** {{estado}}
- **Empresa:** {{razon_social}}

Por seguridad no copiamos el mensaje aquí. Ábrelo en el portal para leerlo
completo y seguir la conversación:
{{enlace_portal}}

Este correo es automático. Si respondes, tu respuesta llega a un buzón que
leemos, pero **no se registra en el ticket ni avisa a nadie automáticamente**.
Escríbenos desde el portal: así queda en el ticket y lo ve todo el equipo.';

-- TICKET_CREATED_PORTAL/TEAM
UPDATE notification_templates SET body_md = 'Entró un ticket nuevo por el portal el {{fecha}}.

- **Código:** {{codigo}}
- **Cliente:** {{razon_social}}
- **Asunto:** {{asunto}}
- **Estado:** {{estado}}
- **Prioridad:** {{prioridad}}
- **Vence:** {{sla}}
- **Responsable:** {{responsable}}

Ábrelo en el panel para triarlo y asignarlo:
{{enlace_panel}}

Si respondes a este correo, tu respuesta se publica en el ticket como mensaje
al cliente y **el cliente la ve**. Para una nota interna, escríbela en el panel.'
WHERE trigger_key = 'TICKET_CREATED_PORTAL' AND audience = 'TEAM'
  AND body_md = 'Entró un ticket nuevo por el portal el {{fecha}}.

- **Código:** {{codigo}}
- **Cliente:** {{razon_social}}
- **Asunto:** {{asunto}}
- **Estado:** {{estado}}
- **Prioridad:** {{prioridad}}
- **Vence:** {{sla}}
- **Responsable:** {{responsable}}

Ábrelo en el panel para triarlo y asignarlo:
{{enlace_panel}}

Este correo es automático. Si respondes, tu respuesta llega al buzón del
remitente, pero **no se registra en el ticket ni avisa a nadie
automáticamente**. Todo se gestiona desde el panel.';

-- SLA_AT_RISK/TEAM
UPDATE notification_templates SET body_md = 'El SLA del ticket **{{codigo}}** está por vencer.

- **Cliente:** {{razon_social}}
- **Asunto:** {{asunto}}
- **Estado:** {{estado}}
- **Prioridad:** {{prioridad}}
- **Vence:** {{sla}}
- **Responsable:** {{responsable}}
- **Detalle:** {{motivo}}

Atiéndelo desde el panel:
{{enlace_panel}}

Si respondes a este correo, tu respuesta se publica en el ticket como mensaje
al cliente y **el cliente la ve**. Para una nota interna, escríbela en el panel.'
WHERE trigger_key = 'SLA_AT_RISK' AND audience = 'TEAM'
  AND body_md = 'El SLA del ticket **{{codigo}}** está por vencer.

- **Cliente:** {{razon_social}}
- **Asunto:** {{asunto}}
- **Estado:** {{estado}}
- **Prioridad:** {{prioridad}}
- **Vence:** {{sla}}
- **Responsable:** {{responsable}}
- **Detalle:** {{motivo}}

Atiéndelo desde el panel:
{{enlace_panel}}

Este correo es automático. Si respondes, tu respuesta llega al buzón del
remitente, pero **no se registra en el ticket ni avisa a nadie
automáticamente**. El ticket se gestiona desde el panel.';

-- TICKET_MESSAGE_FROM_CLIENT/TEAM
UPDATE notification_templates SET body_md = '{{razon_social}} dejó un mensaje nuevo el {{fecha}}.

- **Código:** {{codigo}}
- **Asunto:** {{asunto}}
- **Estado:** {{estado}}
- **Prioridad:** {{prioridad}}
- **Vence:** {{sla}}
- **Responsable:** {{responsable}}

El mensaje no va en este correo: léelo y contéstalo en el panel.
{{enlace_panel}}

Si respondes a este correo, tu respuesta se publica en el ticket como mensaje
al cliente y **el cliente la ve**. Para una nota interna, escríbela en el panel.'
WHERE trigger_key = 'TICKET_MESSAGE_FROM_CLIENT' AND audience = 'TEAM'
  AND body_md = '{{razon_social}} dejó un mensaje nuevo el {{fecha}}.

- **Código:** {{codigo}}
- **Asunto:** {{asunto}}
- **Estado:** {{estado}}
- **Prioridad:** {{prioridad}}
- **Vence:** {{sla}}
- **Responsable:** {{responsable}}

El mensaje no va en este correo: léelo y contéstalo en el panel, que es donde
queda registrado y donde el cliente lo va a ver.
{{enlace_panel}}

Este correo es automático. Si respondes, tu respuesta llega al buzón del
remitente, pero **no se registra en el ticket ni avisa a nadie
automáticamente**: el cliente no la vería. Contesta desde el panel.';

