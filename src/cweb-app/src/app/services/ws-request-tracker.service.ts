import {Injectable, Signal, computed, signal} from '@angular/core';

export type WsRequestScope =
  | 'global'
  | 'configuration'
  | 'sofia'
  | 'callcenter'
  | 'directory'
  | 'settings'
  | 'dialplan'
  | 'dialplanTrace'
  | 'cdr'
  | 'hep'
  | 'logs'
  | 'fscli'
  | 'instances'
  | 'globalVariables'
  | 'dashboard';

export interface PendingWsRequest {
  requestId: string;
  method: string;
  responseType: string;
  scope: WsRequestScope;
  startedAt: number;
}

export function classifyWsRequestScope(method: string): WsRequestScope {
  const normalized = method.trim().toLowerCase();
  if (normalized.includes('sofia')) return 'sofia';
  if (normalized.includes('callcenter')) return 'callcenter';
  if (normalized.includes('[settings]')
    || normalized === 'get_settings'
    || normalized === 'set_settings'
    || normalized.includes('web_user')
    || normalized.includes('webuser')
    || normalized.includes('user_token')) return 'settings';
  if (normalized.startsWith('getdirectory')
    || normalized.includes('[directory]')) return 'directory';
  if (normalized.includes('[dialplan]')
    || normalized.startsWith('dialplanget')) return 'dialplan';
  if (normalized.includes('[cdr]')) return 'cdr';
  if (normalized === 'gethep' || normalized === 'gethepdetails') return 'hep';
  if (normalized === 'getlogs') return 'logs';
  if (normalized === 'sendfsclicommand') return 'fscli';
  if (normalized === 'getinstances' || normalized === 'updateinstancedescription') return 'instances';
  if (normalized.includes('globalvariable')) return 'globalVariables';
  if (normalized.includes('dashboard')) return 'dashboard';
  if (normalized.includes('[config]')) return 'configuration';
  return 'global';
}

@Injectable({providedIn: 'root'})
export class WsRequestTrackerService {
  private readonly requests = signal<Readonly<Record<string, PendingWsRequest>>>({});

  readonly pendingRequests = this.requests.asReadonly();

  begin(request: PendingWsRequest): void {
    this.requests.update(current => ({...current, [request.requestId]: request}));
  }

  complete(requestId: string): void {
    this.requests.update(current => {
      if (!current[requestId]) return current;
      const next = {...current};
      delete next[requestId];
      return next;
    });
  }

  count(scope?: WsRequestScope, method?: string): number {
    return Object.values(this.requests()).filter(request =>
      (!scope || request.scope === scope) && (!method || request.method === method)
    ).length;
  }

  isPending(scope?: WsRequestScope, method?: string): boolean {
    return this.count(scope, method) > 0;
  }

  countSignal(scope?: WsRequestScope, method?: string): Signal<number> {
    return computed(() => this.count(scope, method));
  }
}
