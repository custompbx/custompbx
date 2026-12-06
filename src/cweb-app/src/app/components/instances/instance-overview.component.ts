import {ChangeDetectionStrategy, Component, computed, inject, signal} from '@angular/core';
import {toObservable, toSignal} from '@angular/core/rxjs-interop';
import {RouterLink} from '@angular/router';
import {TranslocoPipe} from '@jsverse/transloco';
import {combineLatest, concat, filter, map, merge, of, Subject, switchMap, timer, exhaustMap} from 'rxjs';
import {InnerHeaderComponent} from '../inner-header/inner-header.component';
import {TabNavComponent} from '../tab-nav/tab-nav.component';
import {Idashboard, Iprofile} from '../../store/dataFlow/dataFlow.reducers';
import {IMessage, WsDataService} from '../../services/ws-data.service';

interface InstanceOption {
  id: number;
  name: string;
  display_name: string;
  accent: string;
  inspectable: boolean;
}

interface InstanceOverviewReply extends IMessage {
  dashboard_data?: Idashboard;
  data?: Record<string, Iprofile>;
}

interface OverviewState {
  instanceId: number;
  section: number;
  loading?: boolean;
  error?: boolean;
  dashboard?: Idashboard;
  profiles?: Iprofile[];
}

@Component({
  selector: 'app-instance-overview',
  standalone: true,
  imports: [InnerHeaderComponent, RouterLink, TabNavComponent, TranslocoPipe],
  templateUrl: './instance-overview.component.html',
  styleUrls: ['./instance-overview.component.css', './instances.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InstanceOverviewComponent {
  private readonly ws = inject(WsDataService);
  private readonly refreshRequests = new Subject<void>();
  private readonly chosenId = signal<number | null>(null);

  readonly section = signal(0);
  readonly connected = toSignal(this.ws.status, {initialValue: false});
  readonly catalog = toSignal(this.ws.status.pipe(
    filter(Boolean),
    switchMap(() => this.ws.getAvailableInstances()),
    map(response => ({
      localId: response.id,
      instances: Array.isArray(response.data) ? (response.data as InstanceOption[]).filter(entry => entry.inspectable) : [],
      error: Boolean(response.error),
    })),
  ));
  readonly selected = computed(() => {
    const catalog = this.catalog();
    if (!catalog) return undefined;
    const id = this.chosenId();
    if (id !== null) return catalog.instances.find(entry => entry.id === id);
    return catalog.instances.find(entry => entry.id === catalog.localId) ?? catalog.instances[0];
  });

  private readonly snapshot = toSignal(combineLatest([
    toObservable(this.selected),
    toObservable(this.section),
    this.ws.status,
  ]).pipe(
    switchMap(([instance, section, connected]) => {
      if (!instance || !connected) return of(undefined);
      const instanceId = instance.id;
      const method = section === 0 ? '[Dashboard]' : '[Config] Get_sofia_profiles';
      const refresh = section === 0 ? timer(0, 10000) : of(0);
      return concat(
        of<OverviewState>({instanceId, section, loading: true}),
        merge(refresh, this.refreshRequests).pipe(
          exhaustMap(() => this.ws.readInstanceOverview(method, instanceId)),
          map((response: InstanceOverviewReply): OverviewState => {
            if (response.error || response.instance_id !== instanceId) return {instanceId, section, error: true};
            return section === 0
              ? {instanceId, section, dashboard: response.dashboard_data}
              : {instanceId, section, profiles: Object.values(response.data ?? {})};
          }),
        ),
      );
    }),
  ));
  readonly overview = computed(() => {
    const snapshot = this.snapshot();
    return snapshot?.instanceId === this.selected()?.id && snapshot?.section === this.section() ? snapshot : undefined;
  });

  choose(id: string): void {
    this.chosenId.set(Number(id));
  }

  refresh(): void {
    this.refreshRequests.next();
  }
}
