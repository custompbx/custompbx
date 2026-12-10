import {Component, computed, effect, inject, linkedSignal, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {TranslocoPipe} from '@jsverse/transloco';
import {Store} from '@ngrx/store';
import {WsRequestTrackerService} from '../../services/ws-request-tracker.service';
import {InstanceWorkspaceService} from '../../services/instance-workspace.service';
import {AppState} from '../../store/app.states';
import {selectCdrSettings} from '../../store/operational.selectors';
import {GetWebSettings, SaveWebSettings} from '../../store/settings/settings.actions';
import {InnerHeaderComponent} from '../inner-header/inner-header.component';
import {RecordBrowserComponent} from '../record-search/record-browser.component';
import {RecordDetailsComponent} from '../record-search/record-details.component';
import {createRecordInspection, recordValue} from '../record-search/record-inspection';
import {RecordLinksComponent} from '../record-search/record-links.component';
import {createRecordQuery, RecordRow} from '../record-search/record-query';
import {TabNavComponent} from '../tab-nav/tab-nav.component';

export interface IfilterField {
  field: string | null;
  operand: string | null;
  field_value: string | null;
}

export interface IsortField {
  fields: string[];
  desc: boolean;
}

const compactFields = ['start_stamp', 'caller_id_number', 'destination_number', 'duration', 'hangup_cause'];
const identityFields = ['sip_call_id', 'sip_invite_call_id', 'uuid', 'id'];
const standardFields = [...compactFields, 'answer_stamp', 'end_stamp', 'billsec', 'direction', ...identityFields];

@Component({
  standalone: true,
  imports: [FormsModule, InnerHeaderComponent, TabNavComponent, TranslocoPipe,
    RecordBrowserComponent, RecordDetailsComponent, RecordLinksComponent],
  selector: 'app-cdr',
  templateUrl: './cdr.component.html',
  styleUrls: ['../record-search/record-table.css', './cdr.component.css'],
})
export class CdrComponent {
  private readonly store = inject(Store<AppState>);
  private readonly requestTracker = inject(WsRequestTrackerService);
  private readonly workspace = inject(InstanceWorkspaceService);
  private readonly storeSettings = this.store.selectSignal(selectCdrSettings);

  readonly paginationScale = [25, 50, 100, 250];
  readonly query = createRecordQuery('cdr', this.paginationScale[0]);
  readonly list = this.query.rows;
  readonly inspection = createRecordInspection(this.list);
  readonly selectedTab = signal(0);
  readonly canConfigure = computed(() => !this.workspace.current()?.read_only);
  readonly activeTab = computed(() => {
    const tab = this.selectedTab();
    return (tab === 1 && !this.inspection.row()) || (tab === 2 && !this.canConfigure()) ? 0 : tab;
  });
  readonly showAllColumns = signal(false);
  readonly loadCounter = computed(() => Number(this.query.loading()) + this.requestTracker.count('settings'));

  readonly columns = linkedSignal({
    source: this.list,
    computation: (rows, previous): string[] =>
      rows.length ? Object.keys(rows[0]).filter(key => key !== 'total' && key !== 'record_timestamp') : previous?.value ?? [],
  });
  readonly filterColumns = computed(() => this.columns().length ? this.columns() : standardFields);
  readonly technicalColumns = computed(() => this.columns().filter(field => !compactFields.includes(field)));
  readonly extraColumns = computed(() => {
    if (this.showAllColumns()) return this.technicalColumns();
    return this.columns().some(field => compactFields.includes(field) || identityFields.includes(field))
      ? [] : this.technicalColumns().slice(0, 2);
  });
  readonly displayValue = recordValue;

  readonly settings = signal<Record<string, string>>({});
  readonly moduleOptions = [
    {value: 'auto', label: 'Automatic'},
    {value: 'cdr_pg_csv', label: 'PostgreSQL (cdr_pg_csv)'},
    {value: 'odbc_cdr', label: 'ODBC (odbc_cdr)'},
  ];
  readonly fieldModule = 'cdr_module';
  readonly fieldTable = 'cdr_table';
  readonly fieldFileServeColumn = 'cdr_file_serve_column';
  readonly fieldFileServerPath = 'cdr_file_server_path';
  private readonly settingKeys = [this.fieldModule, this.fieldTable, this.fieldFileServeColumn, this.fieldFileServerPath];

  constructor() {
    effect(() => {
      const settings = this.storeSettings();
      if (settings) this.settings.set(Object.fromEntries(this.settingKeys.map(key => [key, settings[key]])));
    });
  }

  tabChanged(index: number): void {
    this.selectedTab.set(index);
    if (index === 2) this.getSettings();
  }

  openDetails(index: number): void {
    if (this.query.loading()) return;
    this.inspection.select(index);
    this.selectedTab.set(1);
  }

  ensureSettings(): void {
    const settings = this.settings();
    if (!settings[this.fieldModule] || !settings[this.fieldFileServeColumn]) this.getSettings();
  }

  identifier(row: RecordRow): string {
    const field = identityFields.find(key => row[key] !== null && row[key] !== undefined && row[key] !== '');
    return field ? recordValue(row[field]) : '';
  }

  displayTime(row: RecordRow): string {
    return recordValue(row['start_stamp'] ?? row['record_timestamp']).replace(/^(\d{4}-\d{2}-\d{2})T/, '$1 ');
  }

  formatDuration(value: unknown): string {
    if (value === null || value === undefined || value === '') return '—';
    const seconds = Number(value);
    if (!Number.isFinite(seconds) || seconds < 0) return recordValue(value);
    const minutes = Math.floor(seconds / 60);
    const remainder = String(Math.floor(seconds % 60)).padStart(2, '0');
    return minutes < 60
      ? minutes + ':' + remainder
      : Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0') + ':' + remainder;
  }

  recordingUrl(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const url = value.trim();
    return url && !url.endsWith('<nil>') && !url.endsWith('/cdr/records/') ? url : null;
  }

  getSettings(): void {
    const webSettings = Object.fromEntries(this.settingKeys.map(key => [key, '']));
    this.store.dispatch(new GetWebSettings({web_settings: webSettings}));
  }

  saveSettings(): void {
    if (!this.canConfigure()) return;
    const settings = this.settings();
    const webSettings = Object.fromEntries(this.settingKeys.map(key => [key, settings[key]]));
    this.store.dispatch(new SaveWebSettings({web_settings: webSettings}));
  }
}
