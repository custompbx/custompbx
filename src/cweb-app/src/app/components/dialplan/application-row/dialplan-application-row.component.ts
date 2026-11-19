import {ChangeDetectionStrategy, Component, afterNextRender, computed, effect, inject, input, output, signal, viewChild} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {DragDropModule} from '@angular/cdk/drag-drop';
import {TranslocoPipe} from '@jsverse/transloco';

import {Iaction, Iantiaction} from '../../../store/dialplan/dialplan.reducers';
import {CpbxSelectDirective} from '../../../directives/cpbx-select.directive';
import {DialplanRequestStatus} from '../../../services/dialplan-request-state.service';
import {DialplanApplicationCatalog} from '../../../services/dialplan-application-catalog.service';
import {NameAutocompleteComponent} from '../../name-autocomplete/name-autocomplete.component';

export type DialplanApplication = Iaction | Iantiaction;

@Component({
  selector: 'app-dialplan-application-row',
  standalone: true,
  imports: [FormsModule, DragDropModule, TranslocoPipe, CpbxSelectDirective, NameAutocompleteComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dialplan-application-row.component.html',
  styleUrl: './dialplan-application-row.component.css',
})
export class DialplanApplicationRowComponent {
  readonly item = input.required<DialplanApplication>();
  readonly draft = input(false);
  readonly status = input<DialplanRequestStatus>();
  readonly rowKey = input.required<string>();
  readonly inlineActions = input<Record<string, boolean>>({});
  private readonly applicationInput = viewChild(NameAutocompleteComponent);
  readonly catalog = inject(DialplanApplicationCatalog, {optional: true});

  readonly save = output<DialplanApplication>();
  readonly toggle = output<DialplanApplication>();
  readonly remove = output<void>();
  readonly edit = signal<{application?: string; data?: string; inline?: boolean}>({});
  readonly application = computed(() => this.edit().application ?? this.item().application ?? '');
  readonly data = computed(() => this.edit().data ?? this.item().data ?? '');
  readonly inline = computed(() => this.edit().inline ?? !!(this.item() as Iaction).inline);
  readonly supportsInline = computed(() => this.isAction(this.item()) &&
    (Object.hasOwn(this.inlineActions(), this.application().trim()) || this.inline()));
  readonly pending = computed(() => this.status() === 'pending');
  readonly disabled = computed(() => !this.draft() && !this.item().enabled);
  readonly syntax = computed(() => {
    const name = this.application().trim().toLowerCase();
    return this.catalog?.applications().find(app => app.name.toLowerCase() === name)?.syntax;
  });
  readonly changed = computed(() => this.application() !== (this.item().application ?? '') ||
    this.data() !== (this.item().data ?? '') || this.inline() !== !!(this.item() as Iaction).inline);
  readonly canSave = computed(() => !this.pending() && !this.disabled() &&
    !!this.application().trim() && (this.draft() || this.changed()));
  private attemptedSave = signal(false);
  readonly showSaved = computed(() => this.attemptedSave() && this.status() === 'saved' && !this.changed());

  constructor() {
    afterNextRender(() => {
      if (this.draft() && !this.application()) this.applicationInput()?.editorElement()?.focus();
    });
    effect(() => {
      if (this.status() === 'saved') this.edit.set({});
    });
  }

  isAction(value: DialplanApplication): value is Iaction {
    return 'inline' in value;
  }

  setApplication(application: string): void {
    this.edit.update(edit => ({...edit, application: application === (this.item().application ?? '') ? undefined : application}));
  }

  setData(data: string): void {
    this.edit.update(edit => ({...edit, data: data === (this.item().data ?? '') ? undefined : data}));
  }

  setInline(inline: boolean): void {
    this.edit.update(edit => ({...edit, inline: inline === !!(this.item() as Iaction).inline ? undefined : inline}));
  }

  saveIfReady(event: Event): void {
    event.preventDefault();
    if (!this.canSave()) return;
    this.attemptedSave.set(true);
    const item = {...this.item(), application: this.application().trim(), data: this.data()};
    this.save.emit(this.isAction(item) ? {...item, inline: this.inline()} : item);
  }
}
