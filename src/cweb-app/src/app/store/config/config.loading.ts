import {Signal, inject} from '@angular/core';

import {WsRequestTrackerService} from '../../services/ws-request-tracker.service';

export function injectConfigurationLoadCounter(): Signal<number> {
  return inject(WsRequestTrackerService).countSignal('configuration');
}
