import {TestBed} from '@angular/core/testing';
import {TranslocoService} from '@jsverse/transloco';

import {WsErrorMessageService} from './ws-error-message.service';

describe('WsErrorMessageService', () => {
  let service: WsErrorMessageService;
  let i18n: jasmine.SpyObj<TranslocoService>;

  beforeEach(() => {
    i18n = jasmine.createSpyObj<TranslocoService>('TranslocoService', ['translate']);
    (i18n.translate as jasmine.Spy).and.callFake((key: string, params?: Record<string, string>) =>
      params?.message ? `${key}:${params.message}` : key
    );
    TestBed.configureTestingModule({
      providers: [
        WsErrorMessageService,
        {provide: TranslocoService, useValue: i18n},
      ],
    });
    service = TestBed.inject(WsErrorMessageService);
  });

  it('maps stable protocol error codes to localized messages', () => {
    expect(service.message({error_code: 'invalid_message'})).toBe('wsErrors.invalidRequest');
    expect(service.message({error_code: 'invalid_request'})).toBe('wsErrors.invalidRequest');
    expect(service.message({error_code: 'not_found'})).toBe('wsErrors.operationFailed');
    expect(service.message({error_code: 'conflict'})).toBe('wsErrors.operationFailed');
    expect(service.message({error_code: 'unknown_event'})).toBe('wsErrors.unsupportedOperation');
    expect(service.message({error_code: 'dependency_unavailable'})).toBe('wsErrors.serviceUnavailable');
    expect(service.message({error_code: 'request_timeout'})).toBe('wsErrors.requestTimedOut');
    expect(service.message({error_code: 'authentication_failed'})).toBe('wsErrors.operationFailed');
    expect(service.message({error_code: 'authentication_required'})).toBe('wsErrors.operationFailed');
    expect(service.message({error_code: 'permission_denied'})).toBe('wsErrors.operationFailed');
    expect(service.message({error_code: 'websocket_disconnected'})).toBe('wsErrors.serviceUnavailable');
  });

  it('uses a localized detail fallback for an unknown server error', () => {
    expect(service.message({error_code: 'future_error', error: 'specific detail'}))
      .toBe('feedback.errorWithDetail:specific detail');
  });

  it('uses the generic localized fallback when no detail is available', () => {
    expect(service.message({})).toBe('common.lastOperationFailed');
  });
});
