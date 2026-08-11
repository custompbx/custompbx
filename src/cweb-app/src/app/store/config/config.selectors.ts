import {createSelector} from '@ngrx/store';

import {selectConfigurationState} from '../app.states';
import {Icallcenter, Isofia, State} from './config.state.struct';

type ConfigurationModuleKey = Exclude<keyof State, 'errorMessage' | 'loadCounter'>;

/**
 * Creates a memoized selector for one configuration module. The fallback is
 * allocated once with the selector, so an unloaded module does not emit a new
 * object on every change-detection pass.
 */
export const createConfigurationModuleSelector = <K extends ConfigurationModuleKey>(key: K) => {
  const emptyModule = {} as NonNullable<State[K]>;

  return createSelector(
    selectConfigurationState,
    state => state[key] ?? emptyModule,
  );
};

export const createConfigurationModuleErrorSelector = <K extends ConfigurationModuleKey>(key: K) => {
  const selectModule = createConfigurationModuleSelector(key);

  return createSelector(
    selectModule,
    module => ('errorMessage' in module ? module.errorMessage : null) || null,
  );
};

const EMPTY_CALLCENTER = {} as Icallcenter;
const EMPTY_SOFIA = {} as Isofia;

export const selectCallcenter = createSelector(
  selectConfigurationState,
  state => state.callcenter ?? EMPTY_CALLCENTER,
);

export const selectSofia = createSelector(
  selectConfigurationState,
  state => state.sofia ?? EMPTY_SOFIA,
);

export const selectConfigurationLoadCounter = createSelector(
  selectConfigurationState,
  state => state.loadCounter,
);

export const selectConfigurationError = createSelector(
  selectConfigurationState,
  state => state.errorMessage,
);

const selectPostLoadModules = createConfigurationModuleSelector('post_load_modules');

type ConfigurationModuleCatalog = Record<string, any>;

let previousModuleCatalog: ConfigurationModuleCatalog | null = null;

/**
 * Projects the configuration-module catalog used by the module manager while
 * keeping request metadata out of the result. Reuse the previous projection
 * when only global request state changes so the large module list does not
 * rerender for an unrelated progress/error update.
 */
export const selectConfigurationModuleCatalog = createSelector(
  selectConfigurationState,
  state => {
    const moduleKeys = (Object.keys(state) as Array<keyof State>)
      .filter(key => key !== 'errorMessage' && key !== 'loadCounter');

    if (previousModuleCatalog
      && moduleKeys.length === Object.keys(previousModuleCatalog).length
      && moduleKeys.every(key => previousModuleCatalog![key] === state[key])) {
      return previousModuleCatalog;
    }

    previousModuleCatalog = moduleKeys.reduce<ConfigurationModuleCatalog>((catalog, key) => {
      catalog[key] = state[key];
      return catalog;
    }, {});
    return previousModuleCatalog;
  },
);

/**
 * The Modules page combines the post-load inventory with global request state.
 * Keeping that deliberate composition here avoids exposing the entire
 * configuration feature to the component.
 */
export const selectModulesPageState = createSelector(
  selectConfigurationModuleCatalog,
  selectPostLoadModules,
  selectConfigurationLoadCounter,
  selectConfigurationError,
  (moduleCatalog, postLoadModules, loadCounter, errorMessage) => ({
    moduleCatalog,
    postLoadModules,
    loadCounter,
    errorMessage,
  }),
);

export const selectCallcenterError = createSelector(
  selectCallcenter,
  callcenter => callcenter.errorMessage ?? null,
);

export const selectSofiaError = createSelector(
  selectSofia,
  sofia => sofia.errorMessage ?? null,
);
