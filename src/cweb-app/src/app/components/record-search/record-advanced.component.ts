import {ChangeDetectionStrategy, Component, computed, input, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {TranslocoPipe} from '@jsverse/transloco';
import {RecordSearchFilter, removeAdvancedRecordFilter} from './record-query';

@Component({
  selector: 'app-record-advanced',
  standalone: true,
  imports: [FormsModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './record-advanced.component.html',
  styleUrl: './record-workspace.css',
})
export class RecordAdvancedComponent {
  readonly columns = input.required<readonly string[]>();
  readonly operators = ['=', '>', '<', 'LIKE', '>=', '<=', '!=', 'NOT LIKE'];
  readonly filters = signal<RecordSearchFilter[]>([]);
  readonly order = signal({fields: [] as string[], desc: false});
  readonly active = computed(() => this.filters().length > 0 || this.order().fields.length > 0);
  readonly edited = signal<RecordSearchFilter | null>(null);
  draft = this.emptyFilter();
  sortField = '';

  save(): void {
    const {field, operand, field_value} = this.draft;
    const value = field_value.trim();
    if (!field || !operand || !value) return;
    const filter = {field, operand, field_value: value};
    const current = this.edited();
    this.filters.update(filters => current ? filters.map(entry => entry === current ? filter : entry) : [...filters, filter]);
    this.cancel();
  }

  edit(filter: RecordSearchFilter): void {
    this.edited.set(filter);
    this.draft = {...filter};
  }

  cancel(): void {
    this.edited.set(null);
    this.draft = this.emptyFilter();
  }

  remove(filter: RecordSearchFilter): void {
    this.filters.update(list => list.filter(entry => entry !== filter));
    if (this.edited() === filter) this.cancel();
  }

  removeApplied(removed: RecordSearchFilter[]): void {
    const next = removeAdvancedRecordFilter(this.filters(), removed);
    const edited = this.edited();
    if (edited && !next.includes(edited)) this.cancel();
    this.filters.set(next);
  }

  addSort(): void {
    if (!this.sortField || this.order().fields.includes(this.sortField)) return;
    this.order.update(order => ({...order, fields: [...order.fields, this.sortField]}));
    this.sortField = '';
  }

  setDescending(desc: boolean): void {
    this.order.update(order => ({...order, desc}));
  }

  clearSort(): void {
    this.sortField = '';
    this.order.set({fields: [], desc: false});
  }

  reset(): void {
    this.filters.set([]);
    this.cancel();
    this.clearSort();
  }

  private emptyFilter(): RecordSearchFilter {
    return {field: '', operand: '', field_value: ''};
  }
}
