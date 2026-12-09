import {Component, computed, effect, inject} from '@angular/core';
import {CommonModule} from "@angular/common";
import {Store} from '@ngrx/store';
import {AppState} from '../../store/app.states';
import {Instance, Iinstances} from '../../store/instances/instances.reducers';
import {ToastService} from '../../services/toast.service';
import {UpdateInstanceDescription} from '../../store/instances/instances.actions';
import {FormsModule} from '@angular/forms';
import {InnerHeaderComponent} from "../inner-header/inner-header.component";
import {TabNavComponent} from '../tab-nav/tab-nav.component';
import {TranslocoPipe} from '@jsverse/transloco';
import {RouterLink} from '@angular/router';
import {InstanceReadAccessComponent} from './instance-read-access.component';
import {InstanceWorkspaceService} from '../../services/instance-workspace.service';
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

  public selectedIndex = 0;

  public readonly list = this.store.selectSignal(selectInstances) as () => Iinstances;
  public readonly loadCounter = this.requestTracker.countSignal('instances');
  readonly localInstanceId = this.store.selectSignal(selectCurrentInstanceId);
  readonly selectedInstanceId = computed(() => this.workspace.current()?.id ?? this.localInstanceId());
  readonly availableInstanceIds = computed(() => new Set(this.workspace.options().map(station => station.id)));
  private readonly peerIds = this.store.selectSignal(selectPeerInstanceIds);
  public readonly peerInstances = computed(() => this.peerIds().flatMap(id => this.list()[id] ?? []));
  public readonly hasPeerInstances = computed(() => this.peerInstances().length > 0);
  private readonly errorMessage = this.store.selectSignal(selectInstancesError);
  private lastShownError: string | null = null;

  constructor(
    private store: Store<AppState>,
    private _snackBar: ToastService,
  ) {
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

  instanceAddress(instance: Instance): string | undefined {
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
