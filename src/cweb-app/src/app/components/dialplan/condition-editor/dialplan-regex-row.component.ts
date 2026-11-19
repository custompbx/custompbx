import {ChangeDetectionStrategy, Component, afterNextRender, computed, effect, inject, input, output, signal, viewChild} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {TranslocoPipe} from '@jsverse/transloco';
import {DialplanRequestStatus} from '../../../services/dialplan-request-state.service';
import {dialplanFieldSuggestions, FreeswitchVariableNames} from '../../../services/freeswitch-variable-names.service';
import {Iregex} from '../../../store/dialplan/dialplan.reducers';
import {NameAutocompleteComponent} from '../../name-autocomplete/name-autocomplete.component';

@Component({
  selector: 'app-dialplan-regex-row',
  standalone: true,
  imports: [FormsModule, TranslocoPipe, NameAutocompleteComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './dialplan-condition-editor.component.css',
  template: `
    <form class="dialplan-editor-row" [class.is-draft]="draft()" (ngSubmit)="submit()">
      <label class="cpbx-field cpbx-field--md">
        <span class="cpbx-label">{{'dialplan.field' | transloco}}</span>
        <app-name-autocomplete labelKey="dialplan.field" [value]="field()" [required]="true"
          [options]="fieldSuggestions()" (valueChange)="setValue('field', $event)" (opened)="variableNames?.load()"
          [disabled]="disabled()" [readOnly]="pending()" />
      </label>
      <label class="cpbx-field cpbx-field--md">
        <span class="cpbx-label">{{'dialplan.expression' | transloco}}</span>
        <input class="cpbx-input" name="expression" required [ngModel]="expression()"
          (ngModelChange)="setValue('expression', $event)" [disabled]="disabled()" [readOnly]="pending()">
      </label>
      <button class="cpbx-button cpbx-button--primary" type="submit" [disabled]="!canSave()">
        {{(pending() ? 'dialplanUx.saving' : 'common.actions.save') | transloco}}
      </button>
      @if (!draft()) {
        <button class="cpbx-button cpbx-button--secondary" type="button" [disabled]="changed() || pending()" (click)="toggle.emit()">
          {{(disabled() ? 'common.actions.enable' : 'common.actions.disable') | transloco}}
        </button>
        @if (changed()) {
          <button class="cpbx-button cpbx-button--secondary" type="button" [disabled]="pending()" (click)="edit.set({})">
            {{'common.actions.cancel' | transloco}}
          </button>
        }
      }
      <button class="cpbx-button cpbx-button--danger-outline" type="button" [disabled]="pending()" (click)="remove.emit()">
        {{(draft() ? 'common.actions.cancel' : 'common.actions.delete') | transloco}}
      </button>
      @if (status() === 'failed' && changed()) {
        <span class="form-field-error" role="status">{{'dialplanUx.saveFailed' | transloco}}</span>
      } @else if (disabled()) {
        <span class="dialplan-edit-path">{{'dialplanUx.disabled' | transloco}}</span>
      }
    </form>
  `,
})
export class DialplanRegexRowComponent {
  readonly item = input.required<Iregex>();
  readonly draft = input(false);
  readonly status = input<DialplanRequestStatus>();
  readonly save = output<Iregex>();
  readonly toggle = output<void>();
  readonly remove = output<void>();

  private readonly fieldInput = viewChild(NameAutocompleteComponent);
  readonly variableNames = inject(FreeswitchVariableNames, {optional: true});
  readonly fieldSuggestions = computed(() => this.variableNames?.dialplan() ?? dialplanFieldSuggestions);
  readonly edit = signal<Partial<Pick<Iregex, 'field' | 'expression'>>>({});
  readonly field = computed(() => this.edit().field ?? this.item().field ?? '');
  readonly expression = computed(() => this.edit().expression ?? this.item().expression ?? '');
  readonly pending = computed(() => this.status() === 'pending');
  readonly disabled = computed(() => !this.draft() && !this.item().enabled);
  readonly changed = computed(() =>
    this.field() !== (this.item().field ?? '') || this.expression() !== (this.item().expression ?? ''));
  readonly canSave = computed(() => !this.disabled() && !this.pending() &&
    !!this.field().trim() && !!this.expression() && (this.draft() || this.changed()));

  constructor() {
    afterNextRender(() => {
      if (this.draft() && !this.field()) this.fieldInput()?.editorElement()?.focus();
    });
    effect(() => {
      if (this.status() === 'saved') this.edit.set({});
    });
  }

  setValue(key: 'field' | 'expression', value: string): void {
    this.edit.update(edit => ({...edit, [key]: value === (this.item()[key] ?? '') ? undefined : value}));
  }

  submit(): void {
    if (this.canSave()) this.save.emit({...this.item(), field: this.field().trim(), expression: this.expression()});
  }
}
