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
      <label class="picker" [attr.data-accent]="workspace.current()?.accent"
        [class.picker--offline]="workspace.status()?.available === false || workspace.status()?.esl === false"
        [attr.title]="workspace.current()?.id ? workspace.name(workspace.current().id) : null">
        <span class="picker__indicator" aria-hidden="true"></span>
        <select #switcher [attr.aria-label]="'navigation.instances' | transloco" aria-describedby="header-instance-status" [disabled]="workspace.switching()"
          (change)="change(switcher)">
          @for (station of workspace.options(); track station.id) {
            <option [value]="station.id" [selected]="station.id === workspace.current()?.id">{{ label(station) }}</option>
          }
        </select>
        <span class="picker__chevron" aria-hidden="true"></span>
      </label>
      <span class="sr-only" id="header-instance-status" aria-live="polite">
        @if (workspace.current()?.read_only) { {{ 'instances.readAccess' | transloco }} }
        @if (workspace.status()?.available === false && workspace.current(); as station) {
          {{ 'instances.overviewUnavailable' | transloco:{name: workspace.name(station.id)} }}
        } @else if (workspace.status()?.esl === false) { {{ 'liveDashboard.heartbeat_offline' | transloco }} }
      </span>
    }
  `,
  styles: `
    :host {display:block; min-inline-size:0;}
    .picker {display:block; min-inline-size:0; position:relative; --workspace-accent:var(--cpbx-primary);}
    .picker[data-accent='blue'] {--workspace-accent:#4673d2;}
    .picker[data-accent='teal'] {--workspace-accent:#16877d;}
    .picker[data-accent='plum'] {--workspace-accent:#a363b5;}
    select {appearance:none; inline-size:100%; min-inline-size:0; min-height:2.375rem; padding:.375rem 1.85rem .375rem 1.65rem;
      padding-inline:1.65rem 1.85rem; color:var(--cpbx-text); font:inherit; font-size:.875rem; font-weight:600;
      background:var(--cpbx-surface); border:1px solid var(--cpbx-border); border-radius:.65rem; cursor:pointer; text-overflow:ellipsis;}
    select:hover {background:var(--cpbx-surface-subtle); border-color:var(--workspace-accent);}
    select:focus-visible {outline:2px solid var(--workspace-accent); outline-offset:2px;}
    select:disabled {cursor:wait;}
    .picker__indicator, .picker__chevron {position:absolute; inset-block-start:50%; pointer-events:none;}
    .picker__indicator {inset-inline-start:.7rem; width:.5rem; height:.5rem; border-radius:50%; background:var(--workspace-accent); transform:translateY(-50%);}
    .picker--offline .picker__indicator {background:#bb2424;}
    .picker__chevron {inset-inline-end:.8rem; width:.45rem; height:.45rem; border:solid currentColor;
      border-width:0 1.5px 1.5px 0; transform:translateY(-70%) rotate(45deg);}
    @media (pointer:coarse) {select {min-height:44px; font-size:16px;}}
    @media (max-width:480px) {
      select {padding-inline:1.35rem 1.4rem;}
      .picker__indicator {inset-inline-start:.5rem;}
      .picker__chevron {inset-inline-end:.65rem;}
    }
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
