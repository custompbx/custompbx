import {ChangeDetectionStrategy, Component, OnInit, afterNextRender, computed, inject, input, output} from '@angular/core';
import {DatePipe, Location} from '@angular/common';
import {FormsModule} from '@angular/forms';
import {ActivatedRoute} from '@angular/router';
import {TranslocoPipe, TranslocoService} from '@jsverse/transloco';
import {Store} from '@ngrx/store';
import {InstanceWorkspaceService} from '../../services/instance-workspace.service';
import {GetInstances} from '../../store/instances/instances.actions';
import {selectCurrentInstanceId, selectInstances} from '../../store/operational.selectors';
import {logLevels, logLevel} from './log-levels';
import {RecordQueryResult, RecordSearchFilter} from './record-query';
import {RecordMode, RelatedRecordSearch, toRecordDate} from './related-records';

type RecordPeriod = 'lastHour' | 'today';
const periodLabels = {lastHour: 'workspaceUx.lastHour', today: 'workspaceUx.today'};
const fieldLabels: Record<string, string> = {
  caller_id_number: 'ui.callerNumber',
  sip_from_user: 'ui.callerNumber',
  destination_number: 'ui.calledNumber',
  sip_uri_user: 'ui.calledNumber',
  body: 'ui.logText',
  sip_call_id: 'ui.searchCallId',
  sip_first_method: 'ui.sipMethod',
  start_stamp: 'workspaceUx.time',
  created: 'workspaceUx.time',
  hep_timestamp: 'workspaceUx.time',
  user_data: 'workspaceUx.channelId',
  uuid: 'workspaceUx.channelId',
  log_level: 'recordsUx.logLevel',
};
const wordOperators: Record<string, string> = {'LIKE': 'workspaceUx.contains', 'NOT LIKE': 'workspaceUx.notContains'};
const symbolOperators: Record<string, string> = {'>=': '≥', '<=': '≤', '!=': '≠'};

interface AppliedFilter {
  filters: RecordSearchFilter[];
  label?: string;
  field?: string;
  value?: string;
  operator?: string;
  operatorLabel?: string;
}

function textFilter(field: string, value: string, contains = false): RecordSearchFilter {
  return {
    field,
    operand: contains ? 'LIKE' : '=',
    field_value: contains ? '%' + value.replace(/[\\%_]/g, '\\$&') + '%' : value,
    display: {id: 'text:' + field, label: fieldLabels[field], value, operator: contains ? 'LIKE' : '='},
  };
}

const searchableFields = {
  cdr: {
    date: 'start_stamp',
    text: [
      {name: 'caller_id_number', label: 'ui.callerNumber', contains: false},
      {name: 'destination_number', label: 'ui.calledNumber', contains: false},
      {name: 'uuid', label: 'workspaceUx.channelId', contains: false},
    ],
  },
  logs: {
    date: 'created',
    text: [
      {name: 'body', label: 'ui.logText', contains: true},
      {name: 'user_data', label: 'workspaceUx.channelId', contains: false},
    ],
  },
  hep: {
    date: 'hep_timestamp',
    text: [
      {name: 'sip_call_id', label: 'ui.searchCallId', contains: false},
      {name: 'sip_from_user', label: 'ui.callerNumber', contains: false},
      {name: 'sip_uri_user', label: 'ui.calledNumber', contains: false},
    ],
  },
};

@Component({
  selector: 'app-record-search',
  standalone: true,
  imports: [DatePipe, FormsModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './record-search.component.html',
  styles: [`
    .record-search-form {
      align-items: end;
      display: grid;
      gap: .65rem .85rem;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      margin: 0;
      padding: .9rem 1rem;
    }

    .record-search-form > .cpbx-field {
      min-inline-size: 0;
      width: 100% !important;
    }

    .record-search-form > .record-periods {
      align-self: end;
      grid-column: span 2;
    }

    .record-search-form > button {
      justify-self: start;
    }

    .record-search-form ~ .record-query-summary {
      margin-inline: 1rem;
    }

    @container (max-width: 660px) {
      .record-search-form {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        padding-inline: .75rem;
      }

      .record-search-form > :has(input[name="sip_call_id"], input[name="body"], input[name="uuid"], input[name="user_data"]) {
        grid-column: 1 / -1;
      }
    }
  `],
})
export class RecordSearchComponent implements OnInit {
  readonly mode = input.required<RecordMode>();
  readonly loading = input(false);
  readonly failed = input(false);
  readonly hasAdvancedFilters = input(false);
  readonly availableFields = input<readonly string[]>([]);
  readonly result = input<RecordQueryResult | null>(null);
  readonly search = output<RecordSearchFilter[]>();
  readonly reset = output<void>();
  readonly retry = output<void>();
  readonly removeFilters = output<RecordSearchFilter[]>();
  readonly inspectCall = output<string>();

  private readonly store = inject(Store);
  private readonly location = inject(Location);
  private readonly route = inject(ActivatedRoute);
  private readonly i18n = inject(TranslocoService);
  private readonly workspace = inject(InstanceWorkspaceService);
  private readonly instanceId = this.store.selectSignal(selectCurrentInstanceId);
  private readonly instances = this.store.selectSignal(selectInstances);
  readonly instanceLabel = computed(() => {
    const active = this.workspace.selection();
    if (active) return this.mode() === 'cdr' ? '' : active.name;
    const id = this.instanceId();
    return this.mode() !== 'cdr' && id ? this.instances()[id]?.name || String(id) : '';
  });

  readonly dateField = computed(() => {
    const date = searchableFields[this.mode()].date;
    return this.hasField(date) ? date : null;
  });
  readonly textFields = computed(() => searchableFields[this.mode()].text.filter(field => this.hasField(field.name)));
  readonly methods = ['INVITE', 'ACK', 'BYE', 'CANCEL', 'REGISTER', 'OPTIONS', 'PRACK', 'SUBSCRIBE', 'NOTIFY', 'PUBLISH', 'INFO', 'REFER', 'MESSAGE', 'UPDATE'];
  readonly logLevels = logLevels;
  readonly periods = [
    {id: 'lastHour', label: periodLabels.lastHour},
    {id: 'today', label: periodLabels.today},
  ] as const;
  readonly appliedFilters = computed(() => {
    const chips: AppliedFilter[] = [];
    const groups = new Map<string, AppliedFilter>();
    for (const filter of this.result()?.filters ?? []) {
      const display = filter.display;
      const group = display && groups.get(display.id);
      if (group) {
        group.filters.push(filter);
        continue;
      }
      const operator = display ? display.operator : filter.operand;
      const chip = {
        filters: [filter],
        label: display?.label ?? fieldLabels[filter.field],
        field: filter.field,
        value: display ? display.value : filter.field_value,
        operator: operator && (symbolOperators[operator] ?? operator),
        operatorLabel: operator && wordOperators[operator],
      };
      chips.push(chip);
      if (display) groups.set(display.id, chip);
    }
    return chips;
  });

  from = '';
  until = '';
  method = '';
  level = '';
  values: Record<string, string> = {};
  period: RecordPeriod | null = null;
  private linkedFilters: RecordSearchFilter[] = [];

  constructor() {
    afterNextRender(() => {
      if (this.route.snapshot.routeConfig?.path !== this.mode()) return;
      const state = this.location.getState() as {recordSearch?: RelatedRecordSearch};
      if (state?.recordSearch) this.applyRelatedSearch(state.recordSearch);
    });
  }

  ngOnInit(): void {
    if (this.mode() !== 'cdr' && !this.workspace.selection() && !this.instanceId()) this.store.dispatch(new GetInstances(null));
  }

  invalidRange(): boolean {
    return !!(this.from && this.until && this.from > this.until);
  }

  canReset(): boolean {
    return !!(this.period || this.linkedFilters.length || this.from || this.until || this.method || this.level || Object.values(this.values).some(Boolean) ||
      this.hasAdvancedFilters() || this.result()?.filters.length);
  }

  resetFilters(): void {
    this.from = '';
    this.until = '';
    this.method = '';
    this.level = '';
    this.values = {};
    this.period = null;
    this.linkedFilters = [];
    this.reset.emit();
  }

  setDate(bound: 'from' | 'until', value: string): void {
    this[bound] = value;
    this.period = null;
    this.linkedFilters = this.linkedFilters.filter(filter => filter.display?.id !== 'linkedTime');
  }

  usePeriod(period: RecordPeriod): void {
    this.from = '';
    this.until = '';
    this.period = period;
    this.linkedFilters = this.linkedFilters.filter(filter => filter.display?.id !== 'linkedTime');
    this.submit();
  }

  removeApplied(chip: AppliedFilter): void {
    const display = chip.filters[0].display;
    if (display) {
      if (display.id === 'period' && this.period && display.label === periodLabels[this.period]) this.period = null;
      if (display.id === 'from' && this.from === display.value) this.from = '';
      if (display.id === 'until' && this.until === display.value) this.until = '';
      if (display.id === 'method' && this.method === display.value) this.method = '';
      if (display.id === 'level' && logLevel(this.level).label === display.value) this.level = '';
      if (display.id.startsWith('text:') && this.values[chip.field]?.trim() === display.value) this.values[chip.field] = '';
      this.linkedFilters = this.linkedFilters.filter(filter => filter.display?.id !== display.id);
    }
    this.removeFilters.emit(chip.filters);
  }

  submit(): void {
    if (this.loading() || this.invalidRange()) return;
    const filters = [...this.linkedFilters];
    const dateField = this.dateField();
    if (dateField && this.period) {
      const now = new Date();
      const start = this.period === 'lastHour'
        ? new Date(now.getTime() - 60 * 60 * 1000)
        : new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const end = this.period === 'lastHour' ? now : new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      filters.push(...this.timeRange(dateField, start, end, {id: 'period', label: periodLabels[this.period]}));
    }
    if (dateField && this.from) filters.push({
      field: dateField, operand: '>=', field_value: this.from,
      display: {id: 'from', label: 'ui.dateFrom', value: this.from},
    });
    if (dateField && this.until) {
      const nextDay = new Date(this.until + 'T00:00:00Z');
      if (!Number.isNaN(nextDay.getTime())) {
        nextDay.setUTCDate(nextDay.getUTCDate() + 1);
        filters.push({
          field: dateField, operand: '<', field_value: nextDay.toISOString().slice(0, 10),
          display: {id: 'until', label: 'ui.dateTo', value: this.until},
        });
      }
    }
    for (const field of this.textFields()) {
      const value = this.values[field.name]?.trim();
      if (value) filters.push(textFilter(field.name, value, field.contains));
    }
    if (this.mode() === 'hep' && this.method) {
      filters.push({
        field: 'sip_first_method', operand: '=', field_value: this.method,
        display: {id: 'method', label: 'ui.sipMethod', value: this.method},
      });
    }
    if (this.mode() === 'logs' && this.level !== '') {
      filters.push({
        field: 'log_level', operand: '=', field_value: this.level,
        display: {id: 'level', label: 'recordsUx.logLevel', value: logLevel(this.level).label, operator: '='},
      });
    }
    this.search.emit(filters);
  }

  private applyRelatedSearch(context: RelatedRecordSearch): void {
    if (this.mode() === 'hep' && context.callId) {
      this.values['sip_call_id'] = context.callId;
      this.submit();
      this.inspectCall.emit(context.callId);
      return;
    }

    const time = this.dateField();
    const start = toRecordDate(context.start);
    if (time && start) {
      const end = toRecordDate(context.end) ?? start;
      const margin = 2 * 60 * 1000;
      const from = new Date(start.getTime() - margin);
      const through = new Date(Math.max(start.getTime(), end.getTime()) + margin);
      const formatter = new Intl.DateTimeFormat(this.i18n.getActiveLang() || undefined, {dateStyle: 'short', timeStyle: 'short'});
      this.linkedFilters.push(...this.timeRange(time, from, through, {
        id: 'linkedTime', label: 'workspaceUx.time', value: formatter.formatRange(from, through),
      }));
    }

    switch (this.mode()) {
      case 'cdr':
        if (context.uuid && this.hasField('uuid')) this.values['uuid'] = context.uuid;
        else if (context.caller) this.values['caller_id_number'] = context.caller;
        else if (context.destination) this.values['destination_number'] = context.destination;
        break;
      case 'logs':
        if (context.uuid) this.values['user_data'] = context.uuid;
        else this.values['body'] = context.callId ?? context.caller ?? context.destination ?? '';
        break;
      case 'hep':
        if (context.caller) this.values['sip_from_user'] = context.caller;
        else if (context.destination) this.values['sip_uri_user'] = context.destination;
        break;
    }
    if (this.linkedFilters.length || Object.values(this.values).some(Boolean)) this.submit();
  }

  private timeRange(field: string, from: Date, until: Date, display: RecordSearchFilter['display']): RecordSearchFilter[] {
    return [
      {field, operand: '>=', field_value: from.toISOString(), display},
      {field, operand: '<', field_value: until.toISOString(), display},
    ];
  }

  private hasField(field: string): boolean {
    const columns = this.availableFields();
    return columns.length === 0 || columns.includes(field);
  }
}
