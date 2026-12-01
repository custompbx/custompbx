import {inject, Injectable} from '@angular/core';
import {TranslocoService} from '@jsverse/transloco';

import {IMessage} from './ws-data.service';

const ERROR_MESSAGE_KEYS: Readonly<Record<string, string>> = {
  invalid_message: 'wsErrors.invalidRequest',
  invalid_request: 'wsErrors.invalidRequest',
  not_found: 'wsErrors.operationFailed',
  conflict: 'wsErrors.operationFailed',
  unknown_event: 'wsErrors.unsupportedOperation',
  dependency_unavailable: 'wsErrors.serviceUnavailable',
  internal_error: 'wsErrors.serverError',
  operation_failed: 'wsErrors.operationFailed',
  authentication_failed: 'wsErrors.operationFailed',
  authentication_required: 'wsErrors.operationFailed',
  permission_denied: 'wsErrors.operationFailed',
  request_timeout: 'wsErrors.requestTimedOut',
  websocket_disconnected: 'wsErrors.serviceUnavailable',
};

@Injectable({providedIn: 'root'})
export class WsErrorMessageService {
  private readonly i18n = inject(TranslocoService);

  message(failure: Pick<IMessage, 'error' | 'error_code'>): string {
    const key = failure.error_code ? ERROR_MESSAGE_KEYS[failure.error_code] : undefined;
    if (key) return this.i18n.translate(key);

    const detail = failure.error?.trim();
    return detail
      ? this.i18n.translate('feedback.errorWithDetail', {message: detail})
      : this.i18n.translate('common.lastOperationFailed');
  }
}
