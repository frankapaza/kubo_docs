import { Routes, Route, Navigate, Outlet } from 'react-router-dom';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import ClientsListPage from './pages/ClientsListPage';
import ClientDetailPage from './pages/ClientDetailPage';
import ProjectsPage from './pages/ProjectsPage';
import ProjectMembersPage from './pages/ProjectMembersPage';
import ExpedientePage from './pages/projects/ExpedientePage';
import QualityPage from './pages/quality/QualityPage';
import ProcedurePage from './pages/quality/ProcedurePage';
import DeliverableEditorPage from './pages/projects/DeliverableEditorPage';
import DeliverableTemplatesPage from './pages/projects/DeliverableTemplatesPage';
import MeetingsListPage from './pages/MeetingsListPage';
import MeetingDetailPage from './pages/MeetingDetailPage';
import ActaEditorPage from './pages/ActaEditorPage';
import UsersPage from './pages/UsersPage';
import ClientUsersPage from './pages/ClientUsersPage';
import AIProvidersPage from './pages/AIProvidersPage';
import IntegrationsPage from './pages/IntegrationsPage';
import SystemCatalogPage from './pages/SystemCatalogPage';
import TemplatesPage from './pages/TemplatesPage';
import NotificationTemplatesPage from './pages/NotificationTemplatesPage';
import DocumentEditorPage from './pages/DocumentEditorPage';
import WorkspaceSettingsPage from './pages/WorkspaceSettingsPage';
import InboundEmailPage from './pages/InboundEmailPage';
import MonitoringAlertsPage from './pages/MonitoringAlertsPage';
import JiraReportPage from './pages/JiraReportPage';
import DevReportBuilderPage from './pages/DevReportBuilderPage';
import BrowserRecorderPage from './pages/BrowserRecorderPage';
import TicketsListPage from './pages/TicketsListPage';
import TicketDetailPage from './pages/TicketDetailPage';
import DeliverableSignPage from './pages/DeliverableSignPage';
import WorkItemDetailPage from './pages/work-items/WorkItemDetailPage';
import WorkItemsBoardPage from './pages/WorkItemsBoardPage';
import MonthlyReportPage from './pages/MonthlyReportPage';
import SignaturePage from './pages/SignaturePage';
import ActaSignConfirmPage from './pages/ActaSignConfirmPage';
import HelpPage from './pages/HelpPage';
import MonitoringErrorsPage from './pages/monitoring/MonitoringErrorsPage';
import MonitoringErrorDetailPage from './pages/monitoring/MonitoringErrorDetailPage';
import MonitoringLogsPage from './pages/monitoring/MonitoringLogsPage';
import MonitoringInstallationsPage from './pages/monitoring/MonitoringInstallationsPage';
import AvailabilityStatePage from './pages/availability/AvailabilityStatePage';
import AvailabilityIncidentsPage from './pages/availability/AvailabilityIncidentsPage';
import AvailabilityIncidentDetailPage from './pages/availability/AvailabilityIncidentDetailPage';
import AvailabilityInventoryPage from './pages/availability/AvailabilityInventoryPage';
import AvailabilityProbesPage from './pages/availability/AvailabilityProbesPage';
import AvailabilityReportPage from './pages/availability/AvailabilityReportPage';
import AvailabilityServersPage from './pages/availability/AvailabilityServersPage';
import AvailabilityServerHistoryPage from './pages/availability/AvailabilityServerHistoryPage';
import PortalLoginPage from './pages/portal/PortalLoginPage';
import PortalTicketsListPage from './pages/portal/PortalTicketsListPage';
import PortalTicketDetailPage from './pages/portal/PortalTicketDetailPage';
import PortalRequirementsListPage from './pages/portal/PortalRequirementsListPage';
import PortalRequirementDetailPage from './pages/portal/PortalRequirementDetailPage';
import PortalMonthlyReportPage from './pages/portal/PortalMonthlyReportPage';
import PortalHelpPage from './pages/portal/PortalHelpPage';
import PortalUsersPage from './pages/portal/PortalUsersPage';
import PortalIntegrationsPage from './pages/portal/PortalIntegrationsPage';
import PortalAcceptInvitationPage from './pages/portal/PortalAcceptInvitationPage';
import DevKeysPage from './pages/dev-connector/DevKeysPage';
import { ProtectedRoute } from './auth/ProtectedRoute';
import { PortalProtectedRoute } from './auth/PortalProtectedRoute';
import { PortalAuthProvider } from './auth/PortalAuthContext';
import AppLayout from './layout/AppLayout';
import PortalLayout from './layout/PortalLayout';

/**
 * Envuelve únicamente el subárbol `/portal/*` con el contexto de sesión del
 * portal: no se agrega al `AuthProvider` global en `main.tsx` para no
 * mezclarlo con las rutas internas, que no lo necesitan ni deben poder leerlo.
 */
function PortalRoot() {
  return (
    <PortalAuthProvider>
      <Outlet />
    </PortalAuthProvider>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />

      {/*
        Portal de clientes: fuera de `AppLayout` y de `ProtectedRoute` (guard
        de sesión interna) a propósito. Un usuario de cliente no tiene sesión
        interna, así que si el guard interno envolviera estas rutas lo
        mandaría siempre al login del panel.
      */}
      <Route element={<PortalRoot />}>
        <Route path="/portal/login" element={<PortalLoginPage />} />
        {/*
          PÚBLICA, y aquí y no en cualquier otro sitio. Quien abre este enlace
          no tiene ni puede tener sesión: si la ruta cayera dentro de
          `PortalProtectedRoute`, el guard lo mandaría a /portal/login y no
          podría aceptar nunca. Y tiene que estar dentro de `PortalRoot` para
          quedar fuera del guard de la sesión INTERNA, que la trataría como una
          ruta del panel y la mandaría al otro login.
        */}
        <Route path="/portal/invitacion/:secret" element={<PortalAcceptInvitationPage />} />
        <Route element={<PortalProtectedRoute />}>
          <Route element={<PortalLayout />}>
            <Route path="/portal" element={<Navigate to="/portal/tickets" replace />} />
            <Route path="/portal/tickets" element={<PortalTicketsListPage />} />
            <Route path="/portal/tickets/:ticketId" element={<PortalTicketDetailPage />} />
            <Route path="/portal/requerimientos" element={<PortalRequirementsListPage />} />
            <Route path="/portal/requerimientos/:requirementId" element={<PortalRequirementDetailPage />} />
            <Route path="/portal/informes" element={<PortalMonthlyReportPage />} />
            {/*
              Gestión de la propia gente. Va dentro de `PortalProtectedRoute`
              (hace falta sesión) y ANTES del catch-all de abajo, que se traga
              cualquier subruta no enumerada y mandaría aquí a /portal/tickets
              sin ningún error visible. El guard de administrador vive en el
              backend: esta ruta es alcanzable por cualquier usuario del portal
              y lo que hace es enseñar el error que responde el servidor.
            */}
            <Route path="/portal/equipo" element={<PortalUsersPage />} />
            <Route path="/portal/integraciones" element={<PortalIntegrationsPage />} />
            {/*
              Manual del cliente. Va aquí dentro, y no como ruta suelta, por
              dos motivos: comparte la cabecera del portal (que es desde donde
              se enlaza) y tiene que quedar ANTES del catch-all de abajo, que
              se traga cualquier subruta que no esté enumerada.
            */}
            <Route path="/portal/help" element={<PortalHelpPage />} />
            {/*
              Catch-all del propio subárbol del portal: sin él, una subruta no
              enumerada (p.ej. "/portal/loquesea") no casa con nada de aquí
              arriba y cae en el catch-all global de más abajo, que está
              gobernado por el guard interno — mandando a un cliente sin sesión
              interna a "/login" (el del panel) en vez de a "/portal/login".
              Al vivir dentro de `PortalProtectedRoute`, un cliente sin sesión
              de portal nunca llega a renderizar esta ruta: el guard lo
              redirige antes a "/portal/login".
            */}
            <Route path="/portal/*" element={<Navigate to="/portal/tickets" replace />} />
          </Route>
        </Route>
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path="/" element={<Navigate to="/clients" replace />} />
          <Route path="/clients" element={<ClientsListPage />} />
          <Route path="/clients/:clientId" element={<ClientDetailPage />} />
          <Route path="/clients/:clientId/dev-report/new" element={<DevReportBuilderPage />} />
          <Route path="/clients/:clientId/monthly-report" element={<MonthlyReportPage />} />
          <Route path="/projects" element={<ProjectsPage />} />
          <Route path="/projects/:projectId/members" element={<ProjectMembersPage />} />
          <Route path="/projects/:projectId/expediente" element={<ExpedientePage />} />
          <Route path="/calidad" element={<QualityPage />} />
          <Route path="/calidad/procedimientos/:id" element={<ProcedurePage />} />
          <Route path="/projects/:projectId/expediente/:deliverableId/editor" element={<DeliverableEditorPage />} />
          <Route path="/admin/plantillas-entregables" element={<DeliverableTemplatesPage />} />
          <Route path="/projects/:projectId/meetings" element={<MeetingsListPage />} />
          <Route path="/projects/:projectId/jira-report" element={<JiraReportPage />} />
          <Route path="/meetings/:meetingId" element={<MeetingDetailPage />} />
          <Route path="/meetings/:meetingId/record-web" element={<BrowserRecorderPage />} />
          <Route path="/actas/:actaId" element={<ActaEditorPage />} />
          <Route path="/tickets" element={<TicketsListPage />} />
          <Route path="/tickets/:ticketId" element={<TicketDetailPage />} />
          <Route path="/monitoreo/estado" element={<AvailabilityStatePage />} />
          <Route path="/monitoreo/incidentes" element={<AvailabilityIncidentsPage />} />
          <Route path="/monitoreo/incidentes/:id" element={<AvailabilityIncidentDetailPage />} />
          <Route path="/monitoreo/inventario" element={<AvailabilityInventoryPage />} />
          <Route path="/monitoreo/disponibilidad" element={<AvailabilityReportPage />} />
          <Route path="/monitoreo/servidores" element={<AvailabilityServersPage />} />
          <Route path="/monitoreo/servidores/:serverId" element={<AvailabilityServerHistoryPage />} />
          <Route path="/monitoreo/sondas" element={<AvailabilityProbesPage />} />
          <Route path="/monitoreo/errores" element={<MonitoringErrorsPage />} />
          <Route path="/monitoreo/errores/:errorId" element={<MonitoringErrorDetailPage />} />
          <Route path="/monitoreo/logs" element={<MonitoringLogsPage />} />
          <Route path="/monitoreo/instalaciones" element={<MonitoringInstallationsPage />} />
          <Route path="/dev/claves" element={<DevKeysPage />} />
          <Route path="/work-items" element={<WorkItemsBoardPage />} />
          <Route path="/work-items/:workItemId" element={<WorkItemDetailPage />} />
          <Route path="/users" element={<UsersPage />} />
          <Route path="/admin/client-users" element={<ClientUsersPage />} />
          <Route path="/admin/ai-providers" element={<AIProvidersPage />} />
          <Route path="/admin/integrations" element={<IntegrationsPage />} />
          <Route path="/admin/sistemas" element={<SystemCatalogPage />} />
          <Route path="/admin/templates" element={<TemplatesPage />} />
          {/*
            Distinta de "/admin/templates": esa es de plantillas de
            documentos comerciales (cotizaciones, contratos); esta es de los
            avisos automáticos por correo de tickets.
          */}
          <Route path="/admin/notifications" element={<NotificationTemplatesPage />} />
          <Route path="/admin/workspace" element={<WorkspaceSettingsPage />} />
          {/*
            Caja negra de la ingesta por correo (Task 9). Bajo el mismo
            `ProtectedRoute` que el resto del panel -- no hay superficie de
            cliente aquí, y esta pantalla en concreto muestra direcciones y
            asuntos de todas las empresas a la vez, así que ni siquiera
            correspondería exponerla en el portal.
          */}
          <Route path="/admin/correo-entrante" element={<InboundEmailPage />} />
          <Route path="/admin/alertas-monitoreo" element={<MonitoringAlertsPage />} />
          <Route path="/documents/:documentId" element={<DocumentEditorPage />} />
          {/* Manual del equipo interno; se enlaza desde el menú lateral. */}
          <Route path="/help" element={<HelpPage />} />
        </Route>
      </Route>
      <Route path="/sign/:token" element={<SignaturePage />} />
      <Route path="/firmar-acta/:token" element={<ActaSignConfirmPage />} />
      <Route path="/firmar-entregable/:token" element={<DeliverableSignPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
