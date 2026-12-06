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
import {IconComponent} from '../icon/icon.component';
import {TranslocoPipe} from '@jsverse/transloco';
import {RouterLink} from '@angular/router';
import {InstanceReadAccessComponent} from './instance-read-access.component';
import {InstanceNavigationService} from '../../services/instance-navigation.service';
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
  imports: [CommonModule, FormsModule, InnerHeaderComponent, TabNavComponent, IconComponent, TranslocoPipe, RouterLink, InstanceReadAccessComponent],
  selector: 'app-instances',
  templateUrl: './instances.component.html',
  styleUrls: ['./instances.component.css']
})
export class InstancesComponent {

  private readonly requestTracker = inject(WsRequestTrackerService);
  private readonly navigation = inject(InstanceNavigationService);

  public selectedIndex = 0;

  public readonly list = this.store.selectSignal(selectInstances) as () => Iinstances;
  public readonly loadCounter = this.requestTracker.countSignal('instances');
  public readonly currentInstanceId = this.store.selectSignal(selectCurrentInstanceId);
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

  trackByFnId(_index: number, item: {value: {id: number}}): number {
    return item.value.id;
  }

  switchInstance(id: number): void {
    if (this.navigation.workspace.options().some(station => station.id === id)) {
      void this.navigation.change(id);
      return;
    }
    const instance = this.list()[id];
    if (!instance) {
      this._snackBar.open('Error: Wrong instance id!', undefined, {
        duration: 3000,
        panelClass: ['error-snack'],
      });
      return;
    }
    window.open(`https://${instance.host}:${instance.port}/cweb`, '_blank', 'noopener,noreferrer');
  }

  canEdit(instance: Instance): boolean {
    return instance.id === this.currentInstanceId() || Boolean(instance.editable_appearance) || !this.hasPeerInstances();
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
