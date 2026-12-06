import {ChangeDetectionStrategy, Component, inject} from '@angular/core';
import {TranslocoPipe} from '@jsverse/transloco';
import {InstanceNavigationService} from '../../services/instance-navigation.service';
import {WorkspaceInstance} from '../../services/instance-workspace.service';

@Component({
  selector: 'app-workspace-picker',
  standalone: true,
  imports: [TranslocoPipe],
  template: `
    @if (workspace.options().length > 1) {
      <label class="picker" [attr.data-accent]="workspace.current()?.accent">
        <select #switcher [attr.aria-label]="'navigation.instances' | transloco" [disabled]="workspace.switching()"
          (change)="change(switcher)">
          @for (station of workspace.options(); track station.id) {
            <option [value]="station.id" [selected]="station.id === workspace.current()?.id">{{ label(station) }}</option>
          }
        </select>
      </label>
    }
  `,
  styles: `
    :host {display:block; min-inline-size:0;}
    .picker {display:block; min-inline-size:0; border-inline-start:.2rem solid var(--workspace-accent, transparent);}
    .picker[data-accent='blue'] {--workspace-accent:#4673d2;}
    .picker[data-accent='teal'] {--workspace-accent:#16877d;}
    .picker[data-accent='plum'] {--workspace-accent:#a363b5;}
    select {inline-size:100%; min-inline-size:0; min-height:2rem; padding:.25rem; color:inherit;
      font:inherit; background:var(--cpbx-surface, Canvas); border:1px solid var(--cpbx-border, GrayText);
      border-radius:.25rem; text-overflow:ellipsis;}
    @media (pointer:coarse) {select {min-height:44px; font-size:16px;}}
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspacePickerComponent {
  private readonly navigation = inject(InstanceNavigationService);
  readonly workspace = this.navigation.workspace;

  label(station: WorkspaceInstance): string {
    const name = station.display_name || station.name;
    return this.workspace.options().some(other => other.id !== station.id && (other.display_name || other.name) === name)
      ? `${name} · ${station.name}` : name;
  }

  change(select: HTMLSelectElement): void {
    const id = Number(select.value);
    select.value = String(this.workspace.current()?.id ?? '');
    void this.navigation.change(id);
  }
}
