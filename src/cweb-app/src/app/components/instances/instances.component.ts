import {Component, effect, inject} from '@angular/core';
import {CommonModule} from "@angular/common";
import {Store} from '@ngrx/store';
import {AppState} from '../../store/app.states';
import {Iinstances} from '../../store/instances/instances.reducers';
import {ToastService} from '../../services/toast.service';
import {UpdateInstanceDescription} from '../../store/instances/instances.actions';
import {AbstractControl, FormsModule} from '@angular/forms';
import {InnerHeaderComponent} from "../inner-header/inner-header.component";
import {TabNavComponent} from '../tab-nav/tab-nav.component';
import {IconComponent} from '../icon/icon.component';
import {TranslocoPipe} from '@jsverse/transloco';
import {WsRequestTrackerService} from '../../services/ws-request-tracker.service';
import {
  selectCurrentInstanceId,
  selectInstances,
  selectInstancesError,
} from '../../store/operational.selectors';


@Component({
standalone: true,
    imports: [CommonModule, FormsModule, InnerHeaderComponent, TabNavComponent, IconComponent, TranslocoPipe],
    selector: 'app-instances',
    templateUrl: './instances.component.html',
    styleUrls: ['./instances.component.css']
})
export class InstancesComponent {

  private readonly requestTracker = inject(WsRequestTrackerService);

  public selectedIndex = 0;

  public readonly list = this.store.selectSignal(selectInstances) as () => Iinstances;
  public readonly loadCounter = this.requestTracker.countSignal('instances');
  public readonly currentInstanceId = this.store.selectSignal(selectCurrentInstanceId);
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

  checkDirty(condition: AbstractControl): boolean {
    if (condition) {
      return !condition.dirty;
    } else {
      return true;
    }
  }

  updateDescription(instance: {id: number}, description: string): void {
    const data = {id: instance.id, value: description};
    this.store.dispatch(new UpdateInstanceDescription(data));
  }
}
