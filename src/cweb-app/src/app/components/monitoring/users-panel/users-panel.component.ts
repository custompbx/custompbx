import {Component, computed, DestroyRef, effect, inject, OnDestroy, OnInit, signal} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {finalize} from 'rxjs';
import {CommonModule} from "@angular/common";
import {Iusers} from '../../../store/directory/directory.reducers';
import {Store} from '@ngrx/store';
import {AppState} from '../../../store/app.states';
import {InstanceWorkspaceService} from '../../../services/instance-workspace.service';
import {ToastService} from '../../../services/toast.service';
import {ActivatedRoute} from '@angular/router';
import {StoreCommand} from '../../../store/phone/phone.actions';
import {
  GetCallcenterQueues,
  SubscribeCallcenterAgents,
  SubscribeCallcenterTiers
} from '../../../store/config/callcenter/config.actions.callcenter';
import {FormsModule} from "@angular/forms";
import {InnerHeaderComponent} from "../../inner-header/inner-header.component";
import {FormatTimerPipe} from "../../../pipes/format-timer.pipe";
import {
  selectDirectoryAdditionalData,
  selectDirectoryDomains,
  selectDirectoryError,
  selectDirectoryUserDetails,
  selectDirectoryUsers,
} from '../../../store/directory/directory.selectors';
import {WsRequestTrackerService} from '../../../services/ws-request-tracker.service';
import {selectPhoneIsRunning, selectPhoneStatus, selectPhoneUserName} from '../../../store/phone/phone.selectors';
import {WsDataService} from '../../../services/ws-data.service';
import {selectCallcenter, selectConfigurationError} from '../../../store/config/config.selectors';
import {CpbxSelectDirective} from '../../../directives/cpbx-select.directive';
import {TabNavComponent} from '../../tab-nav/tab-nav.component';
import {IconComponent} from '../../icon/icon.component';
import {TranslocoPipe} from '@jsverse/transloco';

interface UserStatusTimer {
  status: string;
  startedAt: number;
}

interface MonitoringUser {
  name: string;
  in_call?: boolean;
  talking?: boolean;
  last_uuid?: string;
  sip_register?: boolean;
  verto_register?: boolean;
}

@Component({
standalone: true,
  imports: [CommonModule, FormsModule, InnerHeaderComponent, FormatTimerPipe, CpbxSelectDirective, TabNavComponent, IconComponent, TranslocoPipe],
    selector: 'app-users-panel',
    templateUrl: './users-panel.component.html',
    styleUrls: ['./users-panel.component.css']
})
export class UsersPanelComponent implements OnInit, OnDestroy {

  public selectedIndex = 0;
  private lastErrorMessage: string;
  public timersIntervalUpdater: any;
  public timersIntervalUpdaterTier: any;
  public domainIds: Array<string> = [];
  public userStatuses: Array<string> = [
    'Calling',
    'Registered',
    'Enabled'
  ];
  public chosenUserStatuses: Array<string> = [];
  public agentsListEnabled: boolean;
  public agentsListOnly: boolean;

  public queueIds: Array<string> = [];
  public agentStatuses: Array<string> = [
    'Available',
    'Logged Out',
    'On Break'
  ];
  public chosenAgentStatuses: Array<string> = [];

  private store = inject(Store<AppState>);
  private readonly workspace = inject(InstanceWorkspaceService);
  private readonly ws = inject(WsDataService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly monitorRequestPending = signal(false);
  private requestTracker = inject(WsRequestTrackerService);
  private _snackBar = inject(ToastService);
  private route = inject(ActivatedRoute);

  private directoryError = this.store.selectSignal(selectDirectoryError);
  private configurationError = this.store.selectSignal(selectConfigurationError);
  private callcenter = this.store.selectSignal(selectCallcenter);

  public list = this.store.selectSignal(selectDirectoryDomains);
  public userList = this.store.selectSignal(selectDirectoryUsers);
  public listDetails = this.store.selectSignal(selectDirectoryUserDetails);
  public additionalData = this.store.selectSignal(selectDirectoryAdditionalData);
  public loadCounter = this.requestTracker.countSignal('directory');
  public phoneStatus = this.store.selectSignal(selectPhoneIsRunning);
  public phoneUser = this.store.selectSignal(selectPhoneUserName);
  private readonly phoneCallStatus = this.store.selectSignal(selectPhoneStatus);
  public queuesList = computed(() => this.callcenter().queues || {});
  public agentsList = computed(() => this.callcenter().agents?.list || {});

  public agentsListByName = computed<{[name: string]: object}>(() => {
    const agents = this.agentsList();
    const result: {[name: string]: object} = {};
    if (agents) {
      Object.keys(agents).forEach(key => {
        result[agents[key].name] = agents[key];
      });
    }
    return result;
  });
  // 1. Dedicated Signal to act as a change trigger
  private refreshTrigger = signal(0);
  private readonly userStatusTimers = new Map<number, UserStatusTimer>();

  userActionTimer(user: Iusers): number {
    this.refreshTrigger();
    const now = Math.floor(Date.now() / 1000);
    const userId = Number(user['id']);
    const status = this.getUserStatusKey(user);
    const currentTimer = this.userStatusTimers.get(userId);

    if (!currentTimer || currentTimer.status !== status) {
      const callDate = Number(user['call_date'] || 0);
      const startedAt = currentTimer
        ? now
        : this.initialUserStatusStartedAt(status, callDate, now);

      this.userStatusTimers.set(userId, {status, startedAt});
      return Math.max(0, now - startedAt);
    }

    return Math.max(0, now - currentTimer.startedAt);
  }

  private initialUserStatusStartedAt(status: string, callDate: number, now: number): number {
    const isActiveCall = status === 'ringing' || status === 'talking';
    return isActiveCall && callDate > 0 && callDate <= now ? callDate : now;
  }

  private getUserStatusKey(user: Iusers | object): string {
    if (user['talking']) {
      return 'talking';
    }
    if (user['in_call']) {
      return 'ringing';
    }
    if (!user['enabled']) {
      return 'disabled';
    }
    if (user['sip_register'] || user['verto_register']) {
      return 'idle';
    }
    return 'away';
  }

  agentActionTimer(agent: any): number {
    this.refreshTrigger();
    return agent?.last_status_change
      ? Math.max(0, Math.floor(Date.now() / 1000) - Number(agent.last_status_change))
      : 0;
  }


  public tiersList = computed<{[name: string]: Array<object>}>(() => {
    const tiers = this.callcenter().tiers?.list;
    const result: {[name: string]: Array<object>} = {};
    if (tiers) {
      Object.keys(tiers).forEach(key => {
        const queueName = tiers[key].queue;
        if (!result[queueName]) {
          result[queueName] = [];
        }
        result[queueName] = [...result[queueName], tiers[key]];
      });
    }
    return result;
  });

  // Derived Directory State (Users List by Agent ID)
  public usersListByAgentId = computed<{[id: number]: object}>(() => {
    const users = this.userList();
    const result: {[id: number]: object} = {};
    if (users) {
      Object.values(users).forEach(user => {
        if (user['cc_agent']) {
          result[user['cc_agent']] = {[user['id']]: user};
        }
      });
    }
    return result;
  });

  // --- Side Effect (Snackbar Logic) ---
  // Use effect() to handle side effects (snackbars) whenever an error changes.
  private directoryErrorEffect = effect(() => {
    const directoryError = this.directoryError();
    if (directoryError) {
      this._snackBar.open('Error: ' + directoryError + '!', null, {
        duration: 3000,
        panelClass: ['error-snack'],
      });
    }
  });

  private configErrorEffect = effect(() => {
    const configError = this.configurationError();
    if (configError) {
      this._snackBar.open('Error: ' + configError + '!', null, {
        duration: 3000,
        panelClass: ['error-snack'],
      });
    }
  });


  ngOnInit() {
    this.timersIntervalUpdater = setInterval(() => this.updateTimers(), 1000);
  }

  ngOnDestroy() {
    // Clear the interval set in ngOnInit
    if (this.timersIntervalUpdater) {
      clearInterval(this.timersIntervalUpdater);
      this.timersIntervalUpdater = null;
    }
    // Store-backed signals require no manual subscription cleanup.
    if (this.route.snapshot?.data?.reconnectUpdater) {
      this.route.snapshot.data.reconnectUpdater.unsubscribe();
    }
  }

  trackByFnId(index, item) {
    return item?.value?.id ?? item?.key ?? index;
  }

  getUserCardColor(user: object): string {
    switch (true) {
      case user['talking']:
        return 'warn';
      case user['in_call']:
        return 'yellow';
      case !user['enabled']:
        return 'basic';
      case user['sip_register']:
      case user['verto_register']:
        return 'green';
      default:
        return 'basic';
    }
  }

  getUserStatus(user: object): string {
    switch (this.getUserStatusKey(user)) {
      case 'talking':
        return 'talking';
      case 'ringing':
        return 'ringing';
      case 'disabled':
        return 'user is disabled';
      case 'idle':
        return 'Idle';
      default:
        return 'away';
    }
  }


  // 3. Simple Interval Function: Only updates the trigger signal
  updateTimers() {
    // This single line causes userListWithTimers to re-run,
    // generating a new list with updated timers.
    this.refreshTrigger.update(v => v + 1);
  }

  domainFilter (): Record<number, object>  {
    if (this.domainIds.length === 0) {
      return this.list(); // Read signal
    }

    const res: Record<number, object> = {};
    const list = this.list(); // Read signal
    if (!list) {
      return res;
    }
    Object.keys(list).forEach(
      key => {
        if (this.domainIds.includes(key)) {
          res[key] = list[key];
        }
      }
    );

    return res;
  }

  usersFilter (users: []): Array<any> {
    const res = [];
    if (!Array.isArray(users)) {
      return res;
    }
    users.forEach(
      user => {
        if (this.chosenUserStatuses.length === 0 && !this.agentsListOnly) {
          res.push(user);
          return;
        }

        if (this.agentsListOnly) {
          if (this.chosenUserStatuses.length === 0 && user['cc_agent']) {
            res.push(user);
            return;
          } else if (!user['cc_agent']) {
            return;
          }
        }
        switch (true) {
          case this.chosenUserStatuses.includes('Calling'):
            if (user['in_call']) {
              res.push(user);
            }
            break;
          case this.chosenUserStatuses.includes('Registered'):
            if (user['sip_register'] || user['verto_register']) {
              res.push(user);
            }
            break;
          case this.chosenUserStatuses.includes('Enabled'):
            if (user['enabled']) {
              res.push(user);
            }
            break;
        }
      }
    );

    return res.sort((a, b) => a.name.localeCompare(b.name));
  }

  canConnectToUser(user: MonitoringUser): boolean {
    const scope = this.workspace.selection();
    if (scope && this.workspace.phoneInstance() !== scope.instanceId) return false;
    if (!this.phoneStatus() || this.phoneCallStatus()?.inCall || this.monitorRequestPending() ||
        !user.name || this.phoneUser() === user.name) {
      return false;
    }
    return user.in_call || user.talking
      ? Boolean(user.last_uuid)
      : Boolean(user.sip_register || user.verto_register);
  }

  connectToUser(user: MonitoringUser, domainName: string) {
    if (!this.canConnectToUser(user)) {
      return;
    }

    if (user.in_call || user.talking) {
      this.monitorRequestPending.set(true);
      this.ws.universalSender('[Phone][Prepare] Call monitor', {uuid: user.last_uuid})
        .pipe(
          takeUntilDestroyed(this.destroyRef),
          finalize(() => this.monitorRequestPending.set(false)),
        )
        .subscribe(response => {
          const destination = response?.data?.destination;
          if (!response?.error && typeof destination === 'string') {
            this.store.dispatch(StoreCommand({callTo: destination}));
          }
        });
      return;
    }
    this.store.dispatch(StoreCommand({callTo: user.name + '@' + domainName}));
  }

  agentsListChange() {
    // Read signal value
    if (!this.agentsListEnabled || Object.keys(this.agentsList()).length > 0) {
      return;
    }
    this.store.dispatch(new SubscribeCallcenterAgents({keep_subscription: true}));
  }

  getAgentState(user: object) {
    const agents = this.agentsList(); // Read signal value
    if (!this.agentsListEnabled || !agents || !user['cc_agent']) {
      return '';
    }

    return agents[user['cc_agent']];
  }

  getAgentCardColor(agent: object): string {
    switch (true) {
      case agent['state'] === 'Idle':
        return 'basic';
      case agent['state'] === 'Receiving':
        return 'accent';
      case agent['state'] === 'In a queue call':
        return 'warn';
      case agent['status'] === 'Logged Out':
        return 'basic';
      case agent['status'] === 'On Break':
        return 'yellow';
      case agent['status'] === 'Available':
      case agent['status'] === 'Available (On Demand)':
        return 'green';
      default:
        return 'basic';
    }
  }

  getAgentStatus(agent: object): string {
    switch (true) {
      case agent['state'] === 'Idle':
        return 'Idle';
      case agent['state'] === 'Receiving':
        return 'Receiving';
      case agent['state'] === 'In a queue call':
        return 'In a queue call';
      case agent['status'] === 'Logged Out':
        return 'Logged Out';
      case agent['status'] === 'On Break':
        return 'On Break';
      case agent['status'] === 'Available':
      case agent['status'] === 'Available (On Demand)':
        return 'Available';
      default:
        return 'Unknown';
    }
  }

  mainTabChanged(event) {
    if (event === 1) {
      // Dispatch actions to load callcenter data when the tab is switched
      this.store.dispatch(new SubscribeCallcenterAgents({keep_subscription: true}));
      this.store.dispatch(new GetCallcenterQueues(null));
      this.store.dispatch(new SubscribeCallcenterTiers({keep_subscription: true}));
    }
  }

  queueFilter (): Record<number, object> {
    if (this.queueIds.length === 0) {
      return this.queuesList(); // Read signal
    }

    const res: Record<number, object> = {};
    const queues = this.queuesList(); // Read signal
    if (!queues) {
      return res;
    }
    Object.keys(queues).forEach(
      key => {
        if (this.queueIds.includes(key)) {
          res[key] = queues[key];
        }
      }
    );

    return res;
  }

  agentsFilter(queueName: string): Array<any> {
    let res = [];
    const tiers = this.tiersList(); // Read signal
    const agentsByName = this.agentsListByName(); // Read signal

    if (!tiers || !tiers[queueName]) {
      return res;
    }
    tiers[queueName].forEach(
      tier => {
        if (!agentsByName || !agentsByName[tier['agent']]) {
          return;
        }
        if (agentsByName[tier['agent']]) {
          res = [...res, agentsByName[tier['agent']]];
        }
      }
    );

    if (this.chosenAgentStatuses.length) {
      res = res.filter(
        agent => {
          switch (true) {
            case this.chosenAgentStatuses.includes('Available'):
              return (agent.status === 'Available');
            case this.chosenAgentStatuses.includes('Logged Out'):
              return (agent.status === 'Logged Out');
            case this.chosenAgentStatuses.includes('On Break'):
              return (agent.status === 'On Break');
            default:
              return false;
          }
        }
      );
    }
    return res.sort((a, b) => a.name.localeCompare(b.name));
  }

  getUserForAgent(id: number): object {
    const usersByAgent = this.usersListByAgentId(); // Read signal
    if (!usersByAgent || !usersByAgent[id]) {
      return null;
    }
    return usersByAgent[id];
  }

  cutNameAndDomain(fullName: string): Array<string> { /* ... kept as is ... */
    if (!fullName) {
      return ['', ''];
    }

    const posAt = fullName.indexOf('@');
    switch (posAt) {
      case -1:
        return [fullName, 'Agent'];
      case 0:
        return [fullName, 'Agent'];
      default:
        return [fullName.slice(0, posAt), fullName.slice(posAt + 1, fullName.length)];
    }
  }

  onlyValuesByParent(obj: object, parentId: number): Array<any> {
    if (!obj) {
      return [];
    }
    return Object.values(obj).filter(u => u.parent.id === Number(parentId));
  }

  protected readonly Number = Number;
}
