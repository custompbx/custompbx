import {ChangeDetectionStrategy, Component, DestroyRef, HostListener, computed, effect, inject, signal} from '@angular/core';
import { toSignal, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Store } from '@ngrx/store';
import {ToastService} from '../../services/toast.service';

import { AppState } from '../../store/app.states';
import { Status } from '../../store/daemon/daemon.actions';
import { ReLogIn } from '../../store/auth/auth.actions';
import { CookiesStorageService } from '../../services/cookies-storage.service';
import { UserService } from '../../services/user.service';
import { WsDataService } from '../../services/ws-data.service';
import {InstanceWorkspaceService} from '../../services/instance-workspace.service';
import { filter } from 'rxjs';
import {IconComponent} from '../icon/icon.component';
import {TranslocoPipe, TranslocoService} from '@jsverse/transloco';
import {selectIsAuthenticated} from '../../store/auth/auth.selectors';
import {
  selectDaemonTokenFailed,
  selectDatabaseConnection,
  selectEslConnection,
} from '../../store/daemon/daemon.selectors';

@Component({
  standalone: true,
  imports: [IconComponent, TranslocoPipe],
  selector: 'app-service-status',
  templateUrl: './service-status.component.html',
  styleUrls: ['./service-status.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ServiceStatusComponent {

  // Injectable services
  private ws = inject(WsDataService);
  private store = inject(Store<AppState>);
  private cookie = inject(CookiesStorageService);
  private _snackBar = inject(ToastService);
  public userService = inject(UserService);
  private destroyRef = inject(DestroyRef);
  private i18n = inject(TranslocoService);
  private readonly workspace = inject(InstanceWorkspaceService);

  private readonly panelEsl = this.store.selectSignal(selectEslConnection);
  private readonly eslConnection = computed(() => {
    const active = this.workspace.selection();
    return active && active.instanceId !== this.workspace.localId() ? this.workspace.status()?.esl : this.panelEsl();
  });
  readonly eslStation = computed(() => this.workspace.options().length > 1 ? this.workspace.selection()?.name : undefined);
  readonly eslOnline = computed(() => this.daemonStatusReceived() && this.eslConnection() === true);
  private readonly databaseConnection = this.store.selectSignal(selectDatabaseConnection);
  private readonly daemonTokenFailed = this.store.selectSignal(selectDaemonTokenFailed);

  // WebSocket Connection Status Signal
  // We use filter(Boolean) to ensure we only get boolean true/false states.
  public isConnected = toSignal(this.ws.status.pipe(
    filter(val => typeof val === 'boolean')
  ), { initialValue: null });

  // Component State Signals
  public readonly isAuthenticated = this.store.selectSignal(selectIsAuthenticated);
  public noConnect = computed(() => this.isConnected() === false);
  public noESL = computed(() => this.daemonStatusReceived() && this.eslConnection() === false);
  public noDB = computed(() => this.daemonStatusReceived() && !this.databaseConnection());
  public tokenFailed = signal(false);
  public detailsOpen = signal(false);
  public daemonStatusReceived = signal(false);
  private hasConnectedOnce = false;
  private connectionInterrupted = false;
  private lastServiceWarning = '';

  public connectionState = computed<'connecting' | 'checking' | 'online' | 'degraded' | 'offline'>(() => {
    if (this.isConnected() === null) return 'connecting';
    if (this.isConnected() === false) return 'offline';
    if (!this.daemonStatusReceived()) return 'checking';
    if (this.noESL() || this.noDB()) return 'degraded';
    return 'online';
  });

  public statusSummary = computed(() => {
    switch (this.connectionState()) {
      case 'online': return 'All services online';
      case 'degraded': return 'Service connection issue';
      case 'offline': return 'Web app disconnected';
      case 'checking': return 'Checking services';
      default: return 'Connecting';
    }
  });

  public websocketLabel = computed(() => {
    if (this.isConnected() === null) return 'Connecting';
    return this.isConnected() ? 'Connected' : 'Disconnected';
  });

  public eslLabel = computed(() => this.serviceLabel(this.eslConnection()));
  public databaseLabel = computed(() => this.serviceLabel(this.databaseConnection()));

  // Flag to ensure we only subscribe to daemon data once
  private dDataSubscribed: boolean = false;

  constructor() {
    // Effect to handle WebSocket connection status changes
    effect(() => {
      const connected = this.isConnected();

      if (connected) {
        if (this.connectionInterrupted) {
          this.connectionInterrupted = false;
          this.detailsOpen.set(false);
          this._snackBar.open(this.i18n.translate('workspaceUx.connectionRestored'), null, {duration: 4000, tone: 'success'});
        }
        this.hasConnectedOnce = true;
        this.trackDaemonState();
        if (this.cookie.getToken() && !this.isAuthenticated()) {
          const payload = {
            route: window.location.pathname.replace('cweb/', '') + window.location.search + window.location.hash,
          };
          this.store.dispatch(new ReLogIn(payload));
        }
      } else {
        this.daemonStatusReceived.set(false);
        this.lastServiceWarning = '';
        if (this.hasConnectedOnce && connected === false && !this.connectionInterrupted) {
          this.connectionInterrupted = true;
          this._snackBar.open('WebSocket connection lost. Reconnecting...', null, {
            duration: 7000,
            tone: 'error',
          });
        }
      }
    });

    // Effect to handle Daemon state changes (ESL/DB connection and Token Failure)
    effect(() => {
      const dbConnection = this.databaseConnection();
      const eslConnection = this.eslConnection();
      const tokenFailed = this.daemonTokenFailed();

      // SnackBar for FreeSwitch/DB connection issues
      if (this.noESL() || this.noDB()) {
        const station = this.eslStation();
        const esl = eslConnection === undefined ? 'unknown' : eslConnection ? 'connected' : 'unavailable';
        const warning = 'Backend service issue. Database: ' + (dbConnection ? 'connected' : 'unavailable') +
          '. FreeSWITCH ESL' + (station ? ` (${station})` : '') + ': ' + esl + '.';
        if (warning !== this.lastServiceWarning) {
          this.lastServiceWarning = warning;
          this._snackBar.open(warning, null, { duration: 10000, tone: 'warning' });
        }
      } else {
        this.lastServiceWarning = '';
      }

      // Token failed logic
      if (!tokenFailed) {
        this.tokenFailed.set(false);
      }

      if (dbConnection && tokenFailed && !this.tokenFailed()) {
        this.tokenFailed.set(true);
        this.userService.logOut();
        // this.store.dispatch(new StoreFlushTokenState(null)); // Kept commented as in original
      }
    });
  }

  /**
   * Subscribes to the WebSocket to receive and dispatch daemon status updates.
   * This is only run once upon the first successful connection.
   */
  trackDaemonState() {
    if (this.dDataSubscribed) return;
    this.ws.watchDaemonStatus().pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(payload => {
      this.daemonStatusReceived.set(true);
      this.store.dispatch(new Status(payload));
    });
    this.dDataSubscribed = true;
  }

  toggleDetails(): void {
    this.detailsOpen.update(open => !open);
  }

  @HostListener('document:keydown.escape')
  closeDetails(): void {
    this.detailsOpen.set(false);
  }

  private serviceLabel(available: boolean | undefined): string {
    if (!this.isConnected() || !this.daemonStatusReceived() || available === undefined) return 'Unknown';
    return available ? 'Connected' : 'Unavailable';
  }
}
