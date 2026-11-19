import {ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, viewChildren} from '@angular/core';
import {DragDropModule, CdkDragDrop} from '@angular/cdk/drag-drop';
import {FormsModule} from '@angular/forms';
import {TranslocoPipe} from '@jsverse/transloco';

import {CpbxSelectDirective} from '../../../directives/cpbx-select.directive';
import {DialplanRequestState} from '../../../services/dialplan-request-state.service';
import {dialplanFieldSuggestions, FreeswitchVariableNames} from '../../../services/freeswitch-variable-names.service';
import {DialplanBreak, Iaction, Iantiaction, Icondition, Iregex} from '../../../store/dialplan/dialplan.reducers';
import {DialplanApplication, DialplanApplicationRowComponent} from '../application-row/dialplan-application-row.component';
import {DialplanRegexRowComponent} from './dialplan-regex-row.component';
import {NameAutocompleteComponent} from '../../name-autocomplete/name-autocomplete.component';

export interface IndexedDialplanItem<T> {
  index: number;
  item: T;
}

type ConditionTextField = 'field' | 'expression' | 'regex' | 'break' | 'dst' | 'hour' | 'mday' | 'minday' | 'minute' | 'mon' |
  'mweek' | 'date_time' | 'time_of_day' | 'tz_offset' | 'wday' | 'week' | 'yday' | 'year';

@Component({
  selector: 'app-dialplan-condition-editor',
  standalone: true,
  imports: [FormsModule, DragDropModule, TranslocoPipe, CpbxSelectDirective, DialplanApplicationRowComponent, DialplanRegexRowComponent, NameAutocompleteComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dialplan-condition-editor.component.html',
  styleUrl: './dialplan-condition-editor.component.css',
})
export class DialplanConditionEditorComponent {
  readonly condition = input.required<Icondition>();
  readonly editPath = input('');
  readonly inlineActions = input<Record<string, boolean>>({});
  readonly draftRequests = inject(DialplanRequestState);
  readonly variableNames = inject(FreeswitchVariableNames, {optional: true});
  readonly fieldSuggestions = computed(() => this.variableNames?.dialplan() ?? dialplanFieldSuggestions);
  readonly regexModes = ['all', 'any', 'xor'].map(name => ({name}));
  private readonly applicationRows = viewChildren(DialplanApplicationRowComponent);
  private readonly regexRows = viewChildren(DialplanRegexRowComponent);
  readonly conditionEdits = signal<Partial<Record<ConditionTextField, string>>>({});
  private readonly conditionStatus = computed(() => this.draftRequests.status('condition', this.condition().id));
  readonly conditionLocked = computed(() => !this.condition().enabled || this.conditionStatus() === 'pending');
  readonly conditionChanged = computed(() => Object.entries(this.conditionEdits())
    .some(([field, value]) => value !== undefined && value !== (this.condition()[field] ?? '')));
  readonly hasEdits = computed(() => this.conditionChanged() ||
    this.regexRows().some(row => row.draft() || row.changed()) ||
    this.applicationRows().some(row => row.draft() || row.changed()));

  readonly conditionSave = output<Icondition>();
  readonly conditionToggle = output<Icondition>();
  readonly conditionRemove = output<void>();

  readonly regexSave = output<Iregex>();
  readonly regexToggle = output<Iregex>();
  readonly regexRemove = output<Iregex>();
  readonly regexAdd = output<IndexedDialplanItem<Iregex>>();
  readonly regexDraftAdd = output<void>();
  readonly regexDraftRemove = output<number>();

  readonly actionSave = output<Iaction>();
  readonly actionToggle = output<Iaction>();
  readonly actionRemove = output<Iaction>();
  readonly actionAdd = output<IndexedDialplanItem<Iaction>>();
  readonly actionDraftAdd = output<void>();
  readonly actionDraftRemove = output<number>();
  readonly actionDropped = output<CdkDragDrop<string[]>>();

  readonly antiactionSave = output<Iantiaction>();
  readonly antiactionToggle = output<Iantiaction>();
  readonly antiactionRemove = output<Iantiaction>();
  readonly antiactionAdd = output<IndexedDialplanItem<Iantiaction>>();
  readonly antiactionDraftAdd = output<void>();
  readonly antiactionDraftRemove = output<number>();
  readonly antiactionDropped = output<CdkDragDrop<string[]>>();

  readonly scheduleFieldPairs: ReadonlyArray<readonly [ConditionTextField, ConditionTextField]> = [
    ['dst', 'hour'],
    ['mday', 'minday'],
    ['minute', 'mon'],
    ['mweek', 'date_time'],
    ['time_of_day', 'tz_offset'],
    ['wday', 'week'],
    ['yday', 'year'],
  ];
  readonly hasSchedule = computed(() => this.scheduleFieldPairs.some(pair => pair.some(field => this.condition()[field])));

  constructor() {
    effect(() => {
      if (this.conditionStatus() === 'saved') this.conditionEdits.set({});
    });
  }

  conditionValue(field: ConditionTextField): string {
    return this.conditionEdits()[field] ?? this.condition()[field] ?? '';
  }

  setConditionValue(field: ConditionTextField, value: string): void {
    this.conditionEdits.update(edit => ({...edit, [field]: value === (this.condition()[field] ?? '') ? undefined : value}));
  }

  saveCondition(): void {
    if (this.conditionLocked() || !this.conditionChanged()) return;
    const fields = Object.fromEntries(Object.entries(this.conditionEdits()).filter(([, value]) => value !== undefined));
    const {break: breakValue, ...values} = fields;
    this.conditionSave.emit({
      ...this.condition(),
      ...values,
      break: breakValue === undefined ? this.condition().break : (breakValue || undefined) as DialplanBreak,
    });
  }

  saveAction(item: DialplanApplication): void {
    if ('inline' in item) this.actionSave.emit(item);
  }

  toggleAction(item: DialplanApplication): void {
    if ('inline' in item) this.actionToggle.emit(item);
  }

  addAction(index: number, item: DialplanApplication): void {
    if ('inline' in item) this.actionAdd.emit({index, item});
  }

}
