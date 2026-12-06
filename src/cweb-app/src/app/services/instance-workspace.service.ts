import {computed, Injectable, signal} from '@angular/core';
import {Subject} from 'rxjs';

export interface WorkspaceInstance {
  id: number;
  name: string;
  display_name: string;
  accent: string;
  group_id: number;
  read_only: boolean;
  inspectable: boolean;
}

export interface WorkspaceSelection {
  instanceId: number;
  subscriptionId: number;
  name: string;
}

const controls = new Set(['[Instance] Select', 'SubscriptionList', '[UnSubscribe]']);

export const resetWorkspaceData = '[Instances] Reset workspace data';
export const workspaceStatusEvent = '[Instance] Status';
export const selectWorkspaceEvent = '[Instance] Select';

export function isWorkspaceRoute(path: string | undefined): boolean {
  return Boolean(path && (path === 'dashboard' || path === 'cdr' || path === 'logs' || path === 'hep' ||
    path === 'fs-cli' || path === 'global-variables' || path === 'instances/connection' ||
    /^(directory|configuration|dialplan|monitoring)\//.test(path)));
}

const monitoringRoutes = new Set(['dashboard', 'configuration/sofia', 'cdr', 'logs', 'hep', 'monitoring/users-panel']);

export function isMonitoringWorkspaceRoute(path: string | undefined): boolean {
  return monitoringRoutes.has(path ?? '');
}

@Injectable({providedIn: 'root'})
export class InstanceWorkspaceService {
  private readonly catalog = signal<WorkspaceInstance[]>([]);
  private readonly methods = signal<ReadonlySet<string>>(new Set());
  private readonly home = signal(0);
  private readonly selectedId = signal<number | null>(null);
  private readonly generation = signal(0);
  private readonly active = signal(false);
  private readonly connection = signal<{available: boolean; esl: boolean | undefined} | null>(null);
  private readonly reconnect = new Subject<void>();

  readonly recovered = this.reconnect.asObservable();
  readonly switching = signal(false);
  readonly phoneInstance = signal<number | null>(null);
  readonly localId = this.home.asReadonly();
  readonly configured = computed(() => this.methods().size > 0);
  readonly options = computed(() => this.catalog().filter(station => station.inspectable));
  readonly current = computed(() => this.options().find(station => station.id === this.selectedId()));
  readonly isWorkspacePage = this.active.asReadonly();
  readonly status = this.connection.asReadonly();
  readonly selection = computed<WorkspaceSelection | null>(() => {
    const station = this.current();
    return this.active() && this.configured() && station
      ? {instanceId: station.id, subscriptionId: this.generation(), name: station.display_name || station.name}
      : null;
  });
  readonly linkParams = computed(() => {
    const station = this.current();
    return this.configured() && station && (this.options().length > 1 || station.id !== this.localId())
      ? {instance: station.id} : {};
  });

  setCatalog(localId: number, entries: WorkspaceInstance[], methods: string[]): void {
    this.home.set(localId);
    this.catalog.set(entries);
    this.methods.set(new Set(methods));
  }

  choose(id: number | null, active: boolean): boolean {
    const changed = this.active() !== active || this.selectedId() !== id;
    if (changed) {
      this.connection.set(null);
      this.generation.update(value => value + 1);
      this.selectedId.set(id);
      this.active.set(active);
    }
    return changed;
  }

  scopeFor(method: string): WorkspaceSelection | null {
    return this.methods().has(method) || controls.has(method) ? this.selection() : null;
  }

  isWorkspaceEvent(method: string): boolean {
    return this.methods().has(method) || method === workspaceStatusEvent;
  }

  accepts(instanceId?: number, subscriptionId?: number): boolean {
    const selection = this.selection();
    return selection ? selection.instanceId === instanceId && selection.subscriptionId === subscriptionId : !instanceId;
  }

  name(id: number): string {
    const instance = this.catalog().find(station => station.id === id);
    return instance?.display_name || instance?.name || String(id);
  }

  setStatus(instanceId: number | undefined, subscriptionId: number | undefined, available: boolean, esl: boolean | undefined): void {
    if (!this.selection() || !this.accepts(instanceId, subscriptionId)) return;
    const previous = this.connection();
    this.connection.set({available, esl});
    if (previous?.available === false && available) this.reconnect.next();
  }

  clear(): void {
    this.choose(null, false);
    this.setCatalog(0, [], []);
  }
}
