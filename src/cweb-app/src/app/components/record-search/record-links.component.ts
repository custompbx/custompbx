import {ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, signal} from '@angular/core';
import {RouterLink} from '@angular/router';
import {TranslocoPipe} from '@jsverse/transloco';
import {RecordMode, relatedSearch} from './related-records';

@Component({
  selector: 'app-record-links',
  standalone: true,
  imports: [RouterLink, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (targets().length) {
      <details #menu class="record-links" (toggle)="expanded.set(menu.open)">
        <summary [attr.aria-label]="'workspaceUx.relatedRecords' | transloco" [title]="'workspaceUx.relatedRecords' | transloco">
          @if (mode() === 'logs') { <span aria-hidden="true">↗</span> }
          @else { {{'workspaceUx.relatedRecords' | transloco}} }
        </summary>
        @if (expanded()) {
          <div class="record-links__items">
            @for (target of targets(); track target) {
              <a [routerLink]="['/', target]" queryParamsHandling="preserve" [state]="navigationState()">
                {{(target === 'hep' && context().callId ? 'workspaceUx.openSipFlow' : 'navigation.' + target) | transloco}}
              </a>
            }
          </div>
        }
      </details>
    }
  `,
})
export class RecordLinksComponent {
  private readonly host = inject(ElementRef<HTMLElement>);
  readonly mode = input.required<RecordMode>();
  readonly row = input.required<Record<string, unknown>>();
  readonly expanded = signal(false);
  readonly context = computed(() => relatedSearch(this.mode(), this.row()));
  readonly targets = computed(() => {
    const {source, start, callId, caller, destination, uuid} = this.context();
    const targets: RecordMode[] = [];
    if (source !== 'hep' && (callId || start || caller || destination)) targets.push('hep');
    if (source !== 'logs' && (start || uuid || callId || caller || destination)) targets.push('logs');
    if (source !== 'cdr' && (start || uuid || caller || destination)) targets.push('cdr');
    return targets;
  });

  navigationState() {
    return {recordSearch: this.context(), fromDuplicate: !!this.host.nativeElement.closest('.over-component')};
  }
}
