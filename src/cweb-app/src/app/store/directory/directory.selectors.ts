import {createSelector} from '@ngrx/store';

import {selectDirectoryState} from '../app.states';

export const selectDirectoryDomains = createSelector(
  selectDirectoryState,
  state => state.domains,
);

export const selectDirectoryUsers = createSelector(
  selectDirectoryState,
  state => state.users,
);

export const selectDirectoryUserDetails = createSelector(
  selectDirectoryState,
  state => state.userDetails,
);

export const selectDirectoryDomainDetails = createSelector(
  selectDirectoryState,
  state => state.domainDetails,
);

export const selectDirectoryAdditionalData = createSelector(
  selectDirectoryState,
  state => state.additionalData,
);

export const selectDirectoryTemplates = createSelector(
  selectDirectoryState,
  state => state.webUsersTemplates,
);

export const selectDirectoryTemplateItems = createSelector(
  selectDirectoryState,
  state => state.templatesItems,
);

export const selectDirectoryGroups = createSelector(
  selectDirectoryState,
  state => state.groupNames,
);

export const selectDirectoryGroupUsers = createSelector(
  selectDirectoryState,
  state => state.groupUsers,
);

export const selectDirectoryGateways = createSelector(
  selectDirectoryState,
  state => state.userGateways,
);

export const selectDirectoryGatewayDetails = createSelector(
  selectDirectoryState,
  state => state.gatewayDetails,
);

export const selectDirectoryLoadCounter = createSelector(
  selectDirectoryState,
  state => state.loadCounter,
);

export const selectDirectoryError = createSelector(
  selectDirectoryState,
  state => state.errorMessage,
);
