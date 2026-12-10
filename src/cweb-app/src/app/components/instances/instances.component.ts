import {Component, computed, effect, inject, signal} from '@angular/core';
import {CommonModule} from "@angular/common";
import {toObservable, toSignal} from '@angular/core/rxjs-interop';
import {Store} from '@ngrx/store';
import {combineLatest, exhaustMap, from, map, merge, mergeMap, of, scan, startWith, Subject, switchMap, timer} from 'rxjs';
import {AppState} from '../../store/app.states';
import {Instance, Iinstances} from '../../store/instances/instances.reducers';
import {ToastService} from '../../services/toast.service';
import {GetInstances, UpdateInstanceDescription} from '../../store/instances/instances.actions';
import {Idashboard} from '../../store/dataFlow/dataFlow.reducers';
import {FormsModule} from '@angular/forms';
import {InnerHeaderComponent} from "../inner-header/inner-header.component";
import {TabNavComponent} from '../tab-nav/tab-nav.component';
import {TranslocoPipe} from '@jsverse/transloco';
import {RouterLink} from '@angular/router';
import {InstanceReadAccessComponent} from './instance-read-access.component';
import {InstanceWorkspaceService} from '../../services/instance-workspace.service';
import {UserService} from '../../services/user.service';
import {WsDataService} from '../../services/ws-data.service';
import {WsRequestTrackerService} from '../../services/ws-request-tracker.service';
import {
  selectCurrentInstanceId,
  selectInstances,
  selectInstancesError,
  selectPeerInstanceIds,
} from '../../store/operational.selectors';


interface InstanceForm {
  description?: string;
  display_name?: string;
  accent?: string;
}

type InstanceCard = Pick<Instance, 'id' | 'name' | 'display_name' | 'accent'> &
  Partial<Pick<Instance, 'host' | 'port' | 'enabled' | 'description'>>;

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, InnerHeaderComponent, TabNavComponent, TranslocoPipe, RouterLink, InstanceReadAccessComponent],
  selector: 'app-instances',
  templateUrl: './instances.component.html',
  styleUrls: ['./instances.component.css']
})
export class InstancesComponent {

  private readonly requestTracker = inject(WsRequestTrackerService);
  private readonly workspace = inject(InstanceWorkspaceService);
  private readonly ws = inject(WsDataService);
  private readonly user = inject(UserService);

  readonly selectedIndex = signal(0);
  readonly canManagePanel = computed(() => this.user.userSignal()?.group_id === 1);
  readonly activeTab = computed(() => this.canManagePanel() ? this.selectedIndex() : 0);
  readonly connected = toSignal(this.ws.status, {initialValue: this.ws.isConnected});
  readonly refresh = new Subject<void>();

  public readonly list = this.store.selectSignal(selectInstances) as () => Iinstances;
  public readonly loadCounter = this.requestTracker.countSignal('instances');
  readonly localInstanceId = this.store.selectSignal(selectCurrentInstanceId);
  readonly selectedInstanceId = computed(() => this.workspace.current()?.id ?? (this.workspace.localId() || this.localInstanceId()));
  readonly availableInstances = computed(() => new Map(this.workspace.options().map(station => [station.id, station])));
  readonly cards = computed<InstanceCard[]>(() => {
    const metadata = this.canManagePanel() ? this.list() : {};
    const cards: Record<number, InstanceCard> = {...metadata};
    for (const station of this.workspace.options()) cards[station.id] ??= station;
    return Object.values(cards);
  });
  private readonly dashboardInstances = computed(() => this.workspace.options().filter(station => station.group_id === 1));
  readonly snapshots = toSignal(combineLatest([
    toObservable(this.dashboardInstances), toObservable(this.activeTab), this.ws.status,
  ]).pipe(
    switchMap(([stations, tab, connected]) => {
      const empty = new Map<number, Idashboard | null>();
      if (!connected || tab !== 0 || !stations.length) return of(empty);
      return merge(timer(0, 10000), this.refresh).pipe(
        exhaustMap(() => from(stations).pipe(mergeMap(station => this.ws.readInstanceDashboard(station.id).pipe(
          map(response => ({id: station.id, dashboard: response.error ? null : response.dashboard_data ?? null})),
        ), 4))),
        scan((snapshots, {id, dashboard}) => new Map(snapshots).set(id, dashboard), empty),
        startWith(empty),
      );
    }),
  ), {initialValue: new Map<number, Idashboard | null>()});
  private readonly peerIds = this.store.selectSignal(selectPeerInstanceIds);
  public readonly peerInstances = computed(() => this.peerIds().flatMap(id => this.list()[id] ?? []));
  public readonly hasPeerInstances = computed(() => this.peerInstances().length > 0);
  readonly tabs = computed(() => !this.canManagePanel() ? ['List'] : this.hasPeerInstances() ? ['List', 'Edit', 'Read access'] : ['List', 'Edit']);
  readonly showRefresh = computed(() => this.activeTab() === 0 && this.dashboardInstances().length > 0);
  private readonly errorMessage = this.store.selectSignal(selectInstancesError);
  private lastShownError: string | null = null;

  constructor(
    private store: Store<AppState>,
    private _snackBar: ToastService,
  ) {
    effect(() => {
      if (this.canManagePanel() && this.connected()) this.store.dispatch(new GetInstances(null));
    });
    effect(() => {
      const error = this.errorMessage();
      if (error && error !== this.lastShownError) {
        this.lastShownError = error;
        this._snackBar.open('Error: ' + error + '!', undefined, {
          duration: 3000,
          panelClass: ['error-snack'],
        });
      }
    });
  }

  instanceAddress(instance: InstanceCard): string | undefined {
    const host = instance.host?.trim();
    if (!host || ['0.0.0.0', '::', '[::]', '*'].includes(host) || !instance.port) return undefined;
    const address = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
    return `${address}:${instance.port}`;
  }

  canEdit(instance: Instance): boolean {
    return instance.id === this.localInstanceId() || Boolean(instance.editable_appearance) || !this.hasPeerInstances();
  }

  hasChanges(instance: Instance, form: InstanceForm): boolean {
    return (form.description ?? '') !== (instance.description ?? '')
      || (form.display_name !== undefined && form.display_name.trim() !== (instance.display_name ?? ''))
      || (form.accent !== undefined && form.accent !== (instance.accent ?? ''));
  }

  updateInstance(instance: Instance, form: InstanceForm): void {
    if (this.loadCounter() || !this.hasChanges(instance, form)) {
      return;
    }
    const data = {
      id: instance.id,
      value: form.description ?? '',
      display_name: form.display_name?.trim(),
      accent: form.accent,
    };
    this.store.dispatch(new UpdateInstanceDescription(data));
  }
}
