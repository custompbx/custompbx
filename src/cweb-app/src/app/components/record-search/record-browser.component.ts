import {ChangeDetectionStrategy, Component, computed, input, output} from '@angular/core';
import {TranslocoPipe} from '@jsverse/transloco';
import {IconComponent} from '../icon/icon.component';
import {PaginatorComponent} from '../paginator/paginator.component';
import {RecordAdvancedComponent} from './record-advanced.component';
import {createRecordQuery, RecordSearchFilter} from './record-query';
import {RecordSearchComponent} from './record-search.component';
import {RecordMode} from './related-records';

@Component({
  selector: 'app-record-browser',
  standalone: true,
  imports: [IconComponent, PaginatorComponent, RecordAdvancedComponent, RecordSearchComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './record-browser.component.html',
  styleUrl: './record-workspace.css',
})
export class RecordBrowserComponent {
  readonly mode = input.required<Extract<RecordMode, 'cdr' | 'logs'>>();
  readonly query = input.required<ReturnType<typeof createRecordQuery>>();
  readonly pageSizes = input.required<number[]>();
  readonly columns = input.required<readonly string[]>();
  readonly availableFields = input<readonly string[]>([]);
  readonly searchStarted = output<void>();
  readonly result = computed(() => this.query().result());

  search(filters: RecordSearchFilter[], advanced: RecordAdvancedComponent): void {
    this.searchStarted.emit();
    this.query().search([...filters, ...advanced.filters()], advanced.order());
  }
}
