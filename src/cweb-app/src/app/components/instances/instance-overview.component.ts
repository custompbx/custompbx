import {ChangeDetectionStrategy, Component, inject} from '@angular/core';
import {toObservable, toSignal} from '@angular/core/rxjs-interop';
import {RouterLink} from '@angular/router';
import {TranslocoPipe} from '@jsverse/transloco';
import {combineLatest, exhaustMap, from, map, merge, mergeMap, of, scan, Subject, switchMap, timer} from 'rxjs';
import {InnerHeaderComponent} from '../inner-header/inner-header.component';
import {InstanceWorkspaceService} from '../../services/instance-workspace.service';
import {IMessage, WsDataService} from '../../services/ws-data.service';
import {Idashboard} from '../../store/dataFlow/dataFlow.reducers';
import {UserService} from '../../services/user.service';

interface OverviewSnapshot {
  dashboard?: Idashboard;
  unavailable: boolean;
}

@Component({
  selector: 'app-instance-overview',
  standalone: true,
  imports: [InnerHeaderComponent, RouterLink, TranslocoPipe],
  templateUrl: './instance-overview.component.html',
  styleUrl: './instance-overview.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InstanceOverviewComponent {
  private readonly ws = inject(WsDataService);
  private readonly user = inject(UserService);
  readonly workspace = inject(InstanceWorkspaceService);
  readonly refresh = new Subject<void>();
  readonly connected = toSignal(this.ws.status, {initialValue: false});
  readonly canManagePanel = () => this.user.userSignal()?.group_id === 1;

  readonly snapshots = toSignal(combineLatest([toObservable(this.workspace.options), this.ws.status]).pipe(
    switchMap(([stations, connected]) => connected ? merge(timer(0, 10000), this.refresh).pipe(
      exhaustMap(() => from(stations).pipe(mergeMap(station => this.ws.readInstanceOverview(station.id).pipe(
        map((response: IMessage & {dashboard_data?: Idashboard}) => ({
          id: station.id,
          dashboard: response.dashboard_data,
          unavailable: !!response.error || !response.dashboard_data,
        })),
      ), 4))),
      scan((snapshots, {id, dashboard, unavailable}) => new Map(snapshots).set(id, {dashboard, unavailable}),
        new Map<number, OverviewSnapshot>()),
    ) : of(new Map<number, OverviewSnapshot>())),
  ), {initialValue: new Map<number, OverviewSnapshot>()});
}
