import {initialState as configInitial} from './config/config.state.struct';
import {
  createConfigurationModuleErrorSelector,
  createConfigurationModuleSelector,
  selectCallcenter,
  selectCallcenterError,
  selectConfigurationError,
  selectConfigurationLoadCounter,
  selectConfigurationModuleCatalog,
  selectModulesPageState,
  selectSofia,
} from './config/config.selectors';
import {initialState as cdrInitial} from './cdr/cdr.reducers';
import {initialState as directoryInitial} from './directory/directory.reducers';
import {initialState as hepInitial} from './hep/hep.reducers';
import {initialState as instancesInitial} from './instances/instances.reducers';
import {initialState as logsInitial} from './logs/logs.reducers';
import {
  selectCdrData,
  selectCurrentInstanceId,
  selectHepDetails,
  selectInstances,
  selectLogsData,
} from './operational.selectors';
import {
  selectDirectoryDomains,
  selectDirectoryError,
  selectDirectoryUsers,
} from './directory/directory.selectors';
import {initialState as phoneInitial} from './phone/phone.reducers';
import {
  selectPhoneIsRunning,
  selectPhoneStatus,
  selectPhoneUserName,
  selectPhoneViewModel,
} from './phone/phone.selectors';
import {initialState as authInitial} from './auth/auth.reducers';
import {
  selectAuthenticatedUser,
  selectAuthError,
  selectAuthToken,
  selectIsAuthenticated,
} from './auth/auth.selectors';
import {initialState as daemonInitial} from './daemon/daemon.reducers';
import {
  selectDaemonTokenFailed,
  selectDatabaseConnection,
  selectEslConnection,
} from './daemon/daemon.selectors';
import {initialState as dashboardInitial} from './dataFlow/dataFlow.reducers';
import {
  selectDashboardData,
  selectDashboardError,
  selectDashboardLoadCounter,
} from './dataFlow/data-flow.selectors';
import {initialState as dialplanInitial} from './dialplan/dialplan.reducers';
import {
  selectDialplanContexts,
  selectDialplanDebug,
  selectDialplanError,
  selectDialplanLoadCounter,
  selectStaticDialplan,
} from './dialplan/dialplan.selectors';
import {initialState as settingsInitial} from './settings/settings.reducers';
import {
  selectSettingsError,
  selectSettingsLoadCounter,
  selectWebGroups,
  selectWebUsers,
  selectWssUris,
} from './settings/settings.selectors';
import {initialState as conversationsInitial} from './conversations/conversations.reducer';
import {
  selectConversationCalls,
  selectConversationError,
  selectConversationMessages,
  selectConversationScrollDown,
} from './conversations/conversations.selectors';
import {initialState as headerInitial} from './header/header.reducer';
import {
  selectHeaderPhoneHidden,
  selectHeaderPhoneShown,
  selectHeaderPhoneStarted,
} from './header/header.selectors';

describe('feature selectors', () => {
  it('returns stable directory collection references', () => {
    expect(selectDirectoryDomains.projector(directoryInitial)).toBe(directoryInitial.domains);
    expect(selectDirectoryUsers.projector(directoryInitial)).toBe(directoryInitial.users);
    expect(selectDirectoryError.projector(directoryInitial)).toBeNull();
  });

  it('isolates configuration collections and progress state', () => {
    const callcenter = selectCallcenter.projector(configInitial);
    const sofia = selectSofia.projector(configInitial);

    expect(callcenter).toBe(selectCallcenter.projector(configInitial));
    expect(sofia).toBe(selectSofia.projector(configInitial));
    expect(selectConfigurationLoadCounter.projector(configInitial)).toBe(configInitial.loadCounter);
    expect(selectCallcenterError.projector(callcenter)).toBeNull();
  });

  it('creates stable selectors for simple configuration modules', () => {
    const selectAlsa = createConfigurationModuleSelector('alsa');
    const selectAlsaError = createConfigurationModuleErrorSelector('alsa');
    const alsa = selectAlsa.projector(configInitial);

    expect(Object.keys(alsa)).toHaveSize(0);
    expect(selectAlsa.projector(configInitial)).toBe(alsa);
    expect(selectAlsaError.projector(alsa)).toBeNull();
  });

  it('creates isolated selectors for medium configuration modules', () => {
    const moduleKeys = [
      'lcr',
      'fifo',
      'distributor',
      'osp',
      'odbc_cdr',
      'directory',
      'http_cache',
    ] as const;

    moduleKeys.forEach(key => {
      const selectModule = createConfigurationModuleSelector(key);
      const selectError = createConfigurationModuleErrorSelector(key);
      const module = selectModule.projector(configInitial);

      expect(Object.keys(module)).toHaveSize(0);
      expect(selectModule.projector(configInitial)).toBe(module);
      expect(selectError.projector(module)).toBeNull();
    });
  });

  it('creates isolated selectors for complex configuration modules', () => {
    const moduleKeys = [
      'acl',
      'cdr_pg_csv',
      'conference',
      'unicall',
      'opal',
      'post_load_switch',
      'post_load_modules',
      'voicemail',
      'verto',
    ] as const;

    moduleKeys.forEach(key => {
      const selectModule = createConfigurationModuleSelector(key);
      const module = selectModule.projector(configInitial);

      expect(Object.keys(module)).toHaveSize(0);
      expect(selectModule.projector(configInitial)).toBe(module);
    });

    expect(selectConfigurationError.projector(configInitial)).toBe('');
  });

  it('composes only the state required by the modules page', () => {
    const moduleCatalog = selectConfigurationModuleCatalog.projector(configInitial);
    const postLoadModules = createConfigurationModuleSelector('post_load_modules').projector(configInitial);
    const pageState = selectModulesPageState.projector(moduleCatalog, postLoadModules, 2, 'failed');

    expect(moduleCatalog['acl']).toBe(configInitial.acl);
    expect(moduleCatalog['errorMessage']).toBeUndefined();
    expect(moduleCatalog['loadCounter']).toBeUndefined();
    expect(pageState).toEqual({moduleCatalog, postLoadModules, loadCounter: 2, errorMessage: 'failed'});
  });

  it('projects operational data without exposing whole feature states', () => {
    expect(selectCdrData.projector(cdrInitial)).toBe(cdrInitial.cdrData);
    expect(selectHepDetails.projector(hepInitial)).toBe(hepInitial.hepDetails);
    expect(selectLogsData.projector(logsInitial)).toBe(logsInitial.logsData);
    expect(selectInstances.projector(instancesInitial)).toBe(instancesInitial.instances);
    expect(selectCurrentInstanceId.projector(instancesInitial)).toBe(0);
  });

  it('projects only the phone fields consumed by the users panel', () => {
    expect(selectPhoneIsRunning.projector(phoneInitial)).toBe(false);
    expect(selectPhoneUserName.projector(phoneInitial)).toBe('');
  });

  it('isolates authentication and daemon connection fields', () => {
    expect(selectIsAuthenticated.projector(authInitial)).toBeFalse();
    expect(selectAuthenticatedUser.projector(authInitial)).toBeNull();
    expect(selectAuthToken.projector(authInitial)).toBe('');
    expect(selectAuthError.projector(authInitial)).toBeNull();
    expect(selectEslConnection.projector(daemonInitial)).toBeTrue();
    expect(selectDatabaseConnection.projector(daemonInitial)).toBeTrue();
    expect(selectDaemonTokenFailed.projector(daemonInitial)).toBeFalse();
  });

  it('isolates dashboard and dialplan page data', () => {
    expect(selectDashboardData.projector(dashboardInitial)).toBe(dashboardInitial.dashboardData);
    expect(selectDashboardLoadCounter.projector(dashboardInitial)).toBe(0);
    expect(selectDashboardError.projector(dashboardInitial)).toBe('');
    expect(selectDialplanContexts.projector(dialplanInitial)).toBe(dialplanInitial.contexts);
    expect(selectDialplanDebug.projector(dialplanInitial)).toBe(dialplanInitial.debug);
    expect(selectStaticDialplan.projector(dialplanInitial)).toBeFalse();
    expect(selectDialplanLoadCounter.projector(dialplanInitial)).toBe(0);
    expect(selectDialplanError.projector(dialplanInitial)).toBe('');
  });

  it('isolates settings and conversation collections', () => {
    expect(selectWebUsers.projector(settingsInitial)).toBe(settingsInitial.webUsers);
    expect(selectWebGroups.projector(settingsInitial)).toBe(settingsInitial.webGroups);
    expect(selectWssUris.projector(settingsInitial)).toBe(settingsInitial.wssUris);
    expect(selectSettingsLoadCounter.projector(settingsInitial)).toBe(0);
    expect(selectSettingsError.projector(settingsInitial)).toBeNull();
    expect(selectConversationMessages.projector(conversationsInitial)).toBe(conversationsInitial.conversations);
    expect(selectConversationCalls.projector(conversationsInitial)).toBe(conversationsInitial.calls);
    expect(selectConversationScrollDown.projector(conversationsInitial)).toBe(conversationsInitial.scrollDown);
    expect(selectConversationError.projector(conversationsInitial)).toBe('');
  });

  it('composes a stable phone view model from focused fields', () => {
    const status = selectPhoneStatus.projector(phoneInitial);
    const first = selectPhoneViewModel.projector(
      phoneInitial.phoneCreds,
      status,
      phoneInitial.timer,
      phoneInitial.command,
      phoneInitial.errorMessage,
      phoneInitial.lastActionName,
    );

    expect(first).toEqual(phoneInitial);
    expect(first.phoneStatus).toBe(status);
  });

  it('isolates header phone visibility state', () => {
    expect(selectHeaderPhoneStarted.projector(headerInitial)).toBeFalse();
    expect(selectHeaderPhoneShown.projector(headerInitial)).toBeFalse();
    expect(selectHeaderPhoneHidden.projector(false)).toBeTrue();
    expect(selectHeaderPhoneHidden.projector(true)).toBeFalse();
  });
});
