import React, { Suspense, useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import AppLoader from '@renderer/components/layout/AppLoader';
import { renderIaRouteAliases } from '@renderer/components/layout/primaryNav/routeAliases';
import { useCrossSessionRateLimitNotice } from '@/renderer/hooks/system/useCrossSessionRateLimitNotice';
import { useAuth } from '@renderer/hooks/context/AuthContext';
import { DESKTOP_PET_FEATURE_ENABLED, TEAM_MODE_ENABLED } from '@/common/config/constants';
import { legacySkillEvolutionPath } from '@renderer/pages/skill-evolution/routes';
import { AGENT_LIBRARY_BASE } from '@renderer/pages/agent-center/agentLibraryRoutes';
const Conversation = React.lazy(() => import('@renderer/pages/conversation'));
const Guid = React.lazy(() => import('@renderer/pages/guid'));
const FanoutGroupPage = React.lazy(() => import('@renderer/pages/conversation/fanout/FanoutGroupPage'));
const AgentSettings = React.lazy(() => import('@renderer/pages/settings/AgentSettings'));
const AgentRepairPage = React.lazy(() => import('@renderer/pages/settings/AgentSettings/AgentRepairPage'));
const AssistantSettings = React.lazy(() => import('@renderer/pages/settings/AssistantSettings'));
const AgentCenterListPage = React.lazy(() => import('@renderer/pages/agent-center/AgentCenterListPage'));
const AgentCenterDetailPage = React.lazy(() => import('@renderer/pages/agent-center/AgentCenterDetailPage'));
const SquadListPage = React.lazy(() => import('@renderer/pages/agent-center/squad/SquadListPage'));
const AgentCenterWizardPage = React.lazy(() => import('@renderer/pages/agent-center/AgentCenterWizardPage'));
const SkillEvolutionListPage = React.lazy(() => import('@renderer/pages/skill-evolution/SkillEvolutionListPage'));
const SkillEvolutionCreatePage = React.lazy(() => import('@renderer/pages/skill-evolution/SkillEvolutionCreatePage'));
const SkillsSettings = React.lazy(() => import('@renderer/pages/settings/SkillsSettings/SkillsHubSettings'));
const SkillDetailPage = React.lazy(() => import('@renderer/pages/settings/SkillsSettings/SkillDetailPage'));
const OfficialOnlineSkillDetail = React.lazy(
  () => import('@renderer/pages/settings/SkillsSettings/OfficialOnlineSkillDetail')
);
const ToolsSettings = React.lazy(() => import('@renderer/pages/settings/ToolsSettings'));
const AppearanceSettings = React.lazy(() => import('@renderer/pages/settings/AppearanceSettings'));
const ModeSettings = React.lazy(() => import('@renderer/pages/settings/ModeSettings'));
const ProviderAccountsSettings = React.lazy(() => import('@renderer/pages/settings/ProviderAccountsSettings'));
const SystemSettings = React.lazy(() => import('@renderer/pages/settings/SystemSettings'));
const UsageSettings = React.lazy(() => import('@renderer/pages/settings/SystemSettings/UsagePage'));
const WebuiSettings = React.lazy(() => import('@renderer/pages/settings/WebuiSettings'));
const DevicesSettings = React.lazy(() => import('@renderer/pages/settings/DevicesSettings'));
const LocalKbSettings = React.lazy(() => import('@renderer/pages/settings/LocalKbSettings'));
const GovernanceSettings = React.lazy(() => import('@renderer/pages/settings/GovernanceSettings'));
const PetSettings = React.lazy(() => import('@renderer/pages/settings/PetSettings'));
const ArchivedSettings = React.lazy(() => import('@renderer/pages/settings/ArchivedSettings'));
const ExtensionSettingsPage = React.lazy(() => import('@renderer/pages/settings/ExtensionSettingsPage'));
const NotificationsSettings = React.lazy(() => import('@renderer/pages/settings/NotificationsSettings'));
const ShortcutsSettings = React.lazy(() => import('@renderer/pages/settings/ShortcutsSettings'));
const RemoteHostSettings = React.lazy(() => import('@renderer/pages/settings/RemoteHostSettings'));
const ExtensionsSettings = React.lazy(() => import('@renderer/pages/settings/ExtensionsSettings'));
const LoginPage = React.lazy(() => import('@renderer/pages/login'));
const ComponentsShowcase = React.lazy(() => import('@renderer/pages/dev/ComponentsShowcase'));
/** 3.0 V10: the component showcase is routed in development builds only. */
const SHOW_DEV_SHOWCASE = process.env.NODE_ENV !== 'production';
const ScheduledTasksPage = React.lazy(() => import('@renderer/pages/cron/ScheduledTasksPage'));
const TaskDetailPage = React.lazy(() => import('@renderer/pages/cron/ScheduledTasksPage/TaskDetailPage'));
const TasksBoardPage = React.lazy(() => import('@renderer/pages/tasks/TasksBoardPage'));
const BatchJobsPage = React.lazy(() => import('@renderer/pages/batch/BatchJobsPage'));
const TeamIndex = React.lazy(() => import('@renderer/pages/team'));

const withRouteFallback = (Component: React.LazyExoticComponent<React.ComponentType>) => (
  <Suspense fallback={<AppLoader />}>
    <Component />
  </Suspense>
);

export function titleForPath(pathname: string, t: (key: 'login.pageTitle') => string): string {
  return pathname.startsWith('/login') ? t('login.pageTitle') : 'CSBU WorkMate';
}

const DocumentTitle: React.FC = () => {
  const { pathname } = useLocation();
  const { t, i18n } = useTranslation();

  useEffect(() => {
    document.title = titleForPath(pathname, t);
  }, [pathname, t, i18n?.language]);

  return null;
};

/**
 * Legacy `/settings/capabilities?tab=tools` deep links now map to the standalone
 * Tools page; everything else (skills tab or no tab) lands on the Skills page.
 */
const CapabilitiesRedirect: React.FC = () => {
  const { search } = useLocation();
  const tab = new URLSearchParams(search).get('tab');
  return <Navigate to={tab === 'tools' ? '/settings/tools' : '/settings/skills'} replace />;
};

const SkillEvolutionRedirect: React.FC<{ create?: boolean }> = ({ create = false }) => {
  const { search } = useLocation();
  return <Navigate to={legacySkillEvolutionPath(create, search)} replace />;
};

const AgentIdRedirect: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { search, hash } = useLocation();
  return <Navigate to={`${AGENT_LIBRARY_BASE}/${encodeURIComponent(id ?? '')}${search}${hash}`} replace />;
};

const AgentIdEditRedirect: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { search, hash } = useLocation();
  return <Navigate to={`${AGENT_LIBRARY_BASE}/${encodeURIComponent(id ?? '')}/edit${search}${hash}`} replace />;
};

const ProtectedLayout: React.FC<{ layout: React.ReactElement }> = ({ layout }) => {
  const { status, user } = useAuth();
  // Mounted once for every authenticated route: the loop warning has to reach
  // the user even when they are looking at a THIRD conversation, which is the
  // whole reason it is a broadcast rather than an in-conversation banner.
  useCrossSessionRateLimitNotice(user?.id);

  if (status === 'checking') {
    return <AppLoader />;
  }

  if (status !== 'authenticated') {
    return <Navigate to='/login' replace />;
  }

  return React.cloneElement(layout);
};

const PanelRoute: React.FC<{ layout: React.ReactElement }> = ({ layout }) => {
  const { status } = useAuth();

  return (
    <HashRouter>
      <DocumentTitle />
      <Routes>
        <Route
          path='/login'
          element={status === 'authenticated' ? <Navigate to='/guid' replace /> : withRouteFallback(LoginPage)}
        />
        <Route element={<ProtectedLayout layout={layout} />}>
          <Route index element={<Navigate to='/guid' replace />} />
          <Route path='/guid' element={withRouteFallback(Guid)} />
          <Route path='/conversation/:id' element={withRouteFallback(Conversation)} />
          <Route path='/fanout/:id' element={withRouteFallback(FanoutGroupPage)} />
          <Route
            path='/team/:id'
            element={TEAM_MODE_ENABLED ? withRouteFallback(TeamIndex) : <Navigate to='/guid' replace />}
          />
          <Route path='/settings/model' element={withRouteFallback(ModeSettings)} />
          <Route path='/settings/provider-accounts' element={withRouteFallback(ProviderAccountsSettings)} />
          {/* Agent library (secondary): identities, playbooks, publish, assistants.
              Primary nav no longer has Agent Center; old /agents* deep links redirect here. */}
          <Route path={AGENT_LIBRARY_BASE} element={withRouteFallback(AgentCenterListPage)} />
          <Route
            path={`${AGENT_LIBRARY_BASE}/new`}
            element={
              <Suspense fallback={<AppLoader />}>
                <AgentCenterWizardPage mode='create' />
              </Suspense>
            }
          />
          <Route path={`${AGENT_LIBRARY_BASE}/assistants`} element={withRouteFallback(AssistantSettings)} />
          {/* Squad templates: Leader + members a task can be handed to (team mode). */}
          <Route path={`${AGENT_LIBRARY_BASE}/squads`} element={withRouteFallback(SquadListPage)} />
          <Route path={`${AGENT_LIBRARY_BASE}/:id`} element={withRouteFallback(AgentCenterDetailPage)} />
          <Route
            path={`${AGENT_LIBRARY_BASE}/:id/edit`}
            element={
              <Suspense fallback={<AppLoader />}>
                <AgentCenterWizardPage mode='edit' />
              </Suspense>
            }
          />
          {/* Legacy Agent Center / assistants URLs → library */}
          <Route path='/assistants' element={<Navigate to={`${AGENT_LIBRARY_BASE}/assistants`} replace />} />
          <Route path='/agents' element={<Navigate to={AGENT_LIBRARY_BASE} replace />} />
          <Route path='/agents/new' element={<Navigate to={`${AGENT_LIBRARY_BASE}/new`} replace />} />
          <Route path='/agents/assistants' element={<Navigate to={`${AGENT_LIBRARY_BASE}/assistants`} replace />} />
          <Route path='/agents/squads' element={<Navigate to={`${AGENT_LIBRARY_BASE}/squads`} replace />} />
          <Route path='/agents/:id' element={<AgentIdRedirect />} />
          <Route path='/agents/:id/edit' element={<AgentIdEditRedirect />} />
          <Route path='/settings/assistants' element={<Navigate to={`${AGENT_LIBRARY_BASE}/assistants`} replace />} />
          <Route path='/skill-evolution' element={withRouteFallback(SkillEvolutionListPage)} />
          <Route path='/skill-evolution/new' element={withRouteFallback(SkillEvolutionCreatePage)} />
          <Route path='/agent-center/skill-evolution' element={<SkillEvolutionRedirect />} />
          <Route path='/agent-center/skill-evolution/new' element={<SkillEvolutionRedirect create />} />
          <Route path='/settings/agent' element={withRouteFallback(AgentSettings)} />
          <Route path='/settings/agent/:id/repair' element={withRouteFallback(AgentRepairPage)} />
          {/* Skills and Tools are top-level settings entries. */}
          <Route path='/settings/skills' element={withRouteFallback(SkillsSettings)} />
          <Route path='/settings/skills/import-history' element={withRouteFallback(SkillsSettings)} />
          <Route path='/settings/skills/detail/:skillName' element={withRouteFallback(SkillDetailPage)} />
          <Route
            path='/settings/skills/online/:namespace/:slug'
            element={withRouteFallback(OfficialOnlineSkillDetail)}
          />
          <Route path='/settings/tools' element={withRouteFallback(ToolsSettings)} />
          {/* Legacy routes — the previous combined "Capabilities" page is now two pages. */}
          <Route path='/settings/capabilities' element={<CapabilitiesRedirect />} />
          <Route
            path='/settings/capabilities/skills/import-history'
            element={<Navigate to='/settings/skills/import-history' replace />}
          />
          <Route path='/settings/skills-hub' element={<Navigate to='/settings/skills' replace />} />
          <Route path='/settings/appearance' element={withRouteFallback(AppearanceSettings)} />
          <Route path='/settings/display' element={<Navigate to='/settings/appearance' replace />} />
          <Route path='/settings/webui' element={withRouteFallback(WebuiSettings)} />
          <Route path='/settings/remote-host' element={withRouteFallback(RemoteHostSettings)} />
          <Route path='/settings/devices' element={withRouteFallback(DevicesSettings)} />
          <Route path='/settings/local-kb' element={withRouteFallback(LocalKbSettings)} />
          <Route path='/settings/governance' element={withRouteFallback(GovernanceSettings)} />
          <Route
            path='/settings/pet'
            element={
              DESKTOP_PET_FEATURE_ENABLED ? (
                withRouteFallback(PetSettings)
              ) : (
                <Navigate to='/settings/appearance' replace />
              )
            }
          />
          <Route path='/settings/usage' element={withRouteFallback(UsageSettings)} />
          <Route path='/settings/archived' element={withRouteFallback(ArchivedSettings)} />
          <Route path='/settings/system' element={withRouteFallback(SystemSettings)} />
          <Route path='/settings/notifications' element={withRouteFallback(NotificationsSettings)} />
          <Route path='/settings/shortcuts' element={withRouteFallback(ShortcutsSettings)} />
          <Route path='/settings/about' element={<Navigate to='/settings/system' replace />} />
          <Route path='/settings/extensions' element={withRouteFallback(ExtensionsSettings)} />
          <Route path='/settings/ext/:tabId' element={withRouteFallback(ExtensionSettingsPage)} />
          <Route path='/settings' element={<Navigate to='/settings/agent' replace />} />
          {SHOW_DEV_SHOWCASE ? <Route path='/test/components' element={withRouteFallback(ComponentsShowcase)} /> : null}
          <Route path='/scheduled' element={withRouteFallback(ScheduledTasksPage)} />
          <Route path='/scheduled/:job_id' element={withRouteFallback(TaskDetailPage)} />
          <Route path='/tasks' element={withRouteFallback(TasksBoardPage)} />
          <Route path='/batch' element={withRouteFallback(BatchJobsPage)} />
          {/* Legacy / short paths → canonical 3.0 routes (/agents, /tasks, /automations …) */}
          {renderIaRouteAliases()}
        </Route>
        <Route path='*' element={<Navigate to={status === 'authenticated' ? '/guid' : '/login'} replace />} />
      </Routes>
    </HashRouter>
  );
};

export default PanelRoute;
