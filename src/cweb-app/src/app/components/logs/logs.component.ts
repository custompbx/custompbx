import {Component, computed, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {TranslocoPipe} from '@jsverse/transloco';
import {InnerHeaderComponent} from '../inner-header/inner-header.component';
import {logLevel} from '../record-search/log-levels';
import {RecordBrowserComponent} from '../record-search/record-browser.component';
import {RecordDetailsComponent} from '../record-search/record-details.component';
import {createRecordInspection, recordValue} from '../record-search/record-inspection';
import {RecordLinksComponent} from '../record-search/record-links.component';
import {createRecordQuery, RecordRow} from '../record-search/record-query';
import {TabNavComponent} from '../tab-nav/tab-nav.component';

type LogRow = RecordRow & {body?: string | null};

@Component({
  standalone: true,
  imports: [FormsModule, InnerHeaderComponent, RecordBrowserComponent, RecordDetailsComponent,
    RecordLinksComponent, TabNavComponent, TranslocoPipe],
  selector: 'app-logs',
  templateUrl: './logs.component.html',
  styleUrls: ['../record-search/record-table.css', './logs.component.css'],
})
export class LogsComponent {
  readonly paginationScale = [100, 250, 500, 1000, 2000, 3000, 4000, 5000];
  readonly query = createRecordQuery<LogRow>('logs', this.paginationScale[0]);
  readonly list = this.query.rows;
  readonly inspection = createRecordInspection(this.list);
  readonly selectedTab = signal(0);
  readonly activeTab = computed(() => this.inspection.row() ? this.selectedTab() : 0);
  readonly wrapLines = signal(false);
  readonly wrapMessage = signal(true);
  readonly showAllColumns = signal(false);

  readonly metadataColumns = ['log_file', 'log_line', 'log_func', 'text_channel', 'user_data'];
  readonly columns = ['created', 'log_level', 'body', ...this.metadataColumns];
  readonly displayValue = recordValue;
  readonly level = logLevel;

  openDetails(index: number): void {
    if (this.query.loading()) return;
    this.inspection.select(index);
    this.selectedTab.set(1);
  }
}
