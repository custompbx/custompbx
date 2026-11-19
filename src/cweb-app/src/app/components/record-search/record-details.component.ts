import {ClipboardModule} from '@angular/cdk/clipboard';
import {ChangeDetectionStrategy, Component, ElementRef, afterNextRender, inject, input, output, viewChild} from '@angular/core';
import {TranslocoPipe, TranslocoService} from '@jsverse/transloco';
import {ToastService} from '../../services/toast.service';
import {IconComponent} from '../icon/icon.component';
import {RecordLinksComponent} from './record-links.component';
import {RecordRow} from './record-query';

@Component({
  selector: 'app-record-details',
  standalone: true,
  imports: [ClipboardModule, IconComponent, RecordLinksComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="record-workspace">
      <section class="page-section record-workspace__card">
        <header class="record-workspace__bar">
          <h2 class="cpbx-card__title" tabindex="-1" #heading>{{title() | transloco}}</h2>
          <div class="record-workspace__actions">
            @if (copyText()) {
              <button class="cpbx-button cpbx-button--secondary record-small-button" type="button"
                [cdkCopyToClipboard]="copyText()" (cdkCopyToClipboardCopied)="copied($event)">
                {{'common.actions.copy' | transloco}}
              </button>
            }
            <app-record-links [mode]="mode()" [row]="row()" />
            <div class="record-workspace__actions record-stepper">
              <button class="cpbx-button cpbx-button--secondary record-small-button record-stepper__previous" type="button"
                [disabled]="index() <= 0" (click)="move.emit(index() - 1)"
                [attr.aria-label]="'recordsUx.previous' | transloco"><app-icon name="chevron_right" /></button>
              <span role="status">{{index() + 1}} / {{count()}}</span>
              <button class="cpbx-button cpbx-button--secondary record-small-button record-stepper__next" type="button"
                [disabled]="index() + 1 >= count()" (click)="move.emit(index() + 1)"
                [attr.aria-label]="'recordsUx.next' | transloco"><app-icon name="chevron_right" /></button>
            </div>
          </div>
        </header>
        <ng-content />
      </section>
    </div>
  `,
  styleUrl: './record-workspace.css',
})
export class RecordDetailsComponent {
  readonly title = input.required<string>();
  readonly mode = input.required<'cdr' | 'logs'>();
  readonly row = input.required<RecordRow>();
  readonly index = input.required<number>();
  readonly count = input.required<number>();
  readonly copyText = input('');
  readonly move = output<number>();
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(TranslocoService);

  constructor() {
    afterNextRender(() => this.heading()?.nativeElement.focus());
  }

  copied(success: boolean): void {
    if (success) this.toast.copied();
    else this.toast.error(this.i18n.translate('recordsUx.copyFailed'));
  }
}
