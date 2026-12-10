import {ChangeDetectionStrategy, Component, computed, inject, input, signal} from '@angular/core';
import {toObservable, toSignal} from '@angular/core/rxjs-interop';
import {TranslocoPipe} from '@jsverse/transloco';
import {concat, exhaustMap, map, merge, Observable, of, Subject, switchMap, tap} from 'rxjs';
import {WsDataService} from '../../services/ws-data.service';
import {InstanceNavigationService} from '../../services/instance-navigation.service';
import {Instance} from '../../store/instances/instances.reducers';

interface Reader {
  id: number;
  login: string;
  allowed: boolean;
  role?: 'none' | 'read' | 'manage';
  phone_id?: number;
}

interface ReaderMutation {
  userId: number;
  allowed?: boolean;
  role?: 'read' | 'manage';
  phoneId?: number;
}

interface ReaderState {
  instanceId: number;
  busy?: boolean;
  error?: boolean;
  saved?: boolean;
  readers?: Reader[];
  phoneUsers?: Array<{id: number; login: string}>;
}

@Component({
  selector: 'app-instance-read-access',
  standalone: true,
  imports: [TranslocoPipe],
  template: `
    @if (selected(); as station) {
      <label class="cpbx-field cpbx-field--md">
        <span class="cpbx-label">{{ 'navigation.instances' | transloco }}</span>
        <select class="cpbx-select" #peer (change)="chosenId.set(+peer.value)">
          @for (option of instances(); track option.id) {
            <option [value]="option.id" [selected]="option.id === station.id">{{ option.display_name || option.name }}{{ option.display_name ? ' · ' + option.name : '' }}</option>
          }
        </select>
      </label>
      @if (state()?.busy) {
        <p role="status">{{ 'instances.overviewLoading' | transloco:{name: station.display_name || station.name} }}</p>
      }
      @if (state()?.error) {
        <p role="status">{{ 'instances.overviewUnavailable' | transloco:{name: station.display_name || station.name} }}</p>
        <button type="button" class="cpbx-button" (click)="reload.next()">{{ 'liveDashboard.refresh' | transloco }}</button>
      }
      @if (state()?.saved) {
        <p role="status">{{ 'instances.saved' | transloco:{name: station.display_name || station.name} }}</p>
      }
      @if (state()?.readers; as readers) {
        <div class="cpbx-table-scroll">
          <table class="cpbx-table">
            <thead>
              <tr><th scope="col">{{ 'settingsPage.userLogin' | transloco }}</th><th scope="col">{{ 'instances.readAccess' | transloco }}</th></tr>
            </thead>
            <tbody>
              @for (reader of readers; track reader.id) {
                <tr>
                  <th scope="row">{{ reader.login }}</th>
                  <td><button type="button" class="cpbx-button cpbx-button--primary-outline"
                    [disabled]="state()?.busy" [attr.aria-label]="reader.login + ' · ' + (('common.actions.' + (reader.allowed ? 'disable' : 'enable')) | transloco)"
                    (click)="update(reader)">{{ ('common.actions.' + (reader.allowed ? 'disable' : 'enable')) | transloco }}</button>
                    @if (reader.allowed) {
                      <button type="button" class="cpbx-button" [disabled]="state()?.busy"
                        (click)="update(reader, reader.role === 'manage' ? 'read' : 'manage')">
                        {{ (reader.role === 'manage' ? 'instances.readAccess' : 'instances.manageAccess') | transloco }}
                      </button>
                    }
                    @if (reader.role === 'manage' && state()?.phoneUsers?.length) {
                      <label class="cpbx-field">
                        <span class="cpbx-label">{{ 'header.phone' | transloco }}</span>
                        <select #phone class="cpbx-select" [disabled]="state()?.busy" (change)="setPhone(reader.id, +phone.value)">
                          <option value="0" [selected]="!reader.phone_id">{{ 'settingsPage.none' | transloco }}</option>
                          @for (user of state()?.phoneUsers; track user.id) {
                            <option [value]="user.id" [selected]="reader.phone_id === user.id">{{ user.login }}</option>
                          }
                        </select>
                      </label>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InstanceReadAccessComponent {
  private readonly ws = inject(WsDataService);
  private readonly navigation = inject(InstanceNavigationService);
  private readonly changes = new Subject<ReaderMutation>();
  readonly reload = new Subject<void>();

  readonly instances = input.required<readonly Instance[]>();
  readonly chosenId = signal<number | null>(null);
  readonly selected = computed(() => this.instances().find(instance => instance.id === this.chosenId()) ?? this.instances()[0]);

  private readonly response = toSignal(toObservable(this.selected).pipe(
    switchMap(instance => {
      if (!instance) return of(undefined);
      const requests: Observable<ReaderMutation | undefined> = merge(of(undefined), this.reload.pipe(map(() => undefined)), this.changes);
      return requests.pipe(
        exhaustMap(change => concat(
          of<ReaderState>({instanceId: instance.id, busy: true}),
          this.ws.instanceReaders(instance.id, change).pipe(tap(response => {
            if (change && !response.error) this.navigation.refreshCatalog().subscribe();
          }), map((response): ReaderState => ({
            instanceId: instance.id,
            error: Boolean(response.error),
            saved: Boolean(change && !response.error),
            readers: Array.isArray(response.data) ? response.data as Reader[] : undefined,
            phoneUsers: response.instance_phone_users,
          }))),
        )),
      );
    }),
  ));
  readonly state = computed(() => {
    const response = this.response();
    return response?.instanceId === this.selected()?.id ? response : undefined;
  });

  update(reader: Reader, role?: 'read' | 'manage'): void {
    this.changes.next({userId: reader.id, allowed: role !== undefined || !reader.allowed, role});
  }

  setPhone(userId: number, phoneId: number): void {
    this.changes.next({userId, phoneId});
  }
}
