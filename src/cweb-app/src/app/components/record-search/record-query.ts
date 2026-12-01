import {computed, DestroyRef, inject, signal} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {Observable, catchError, finalize, of, switchMap} from 'rxjs';
import {WsDataService} from '../../services/ws-data.service';
import {CpbxPageEvent} from '../paginator/paginator.component';

export interface RecordSearchFilter {
  field: string;
  operand: string;
  field_value: string;
  display?: {id: string; label: string; value?: string; operator?: string};
}

interface RecordSort {
  fields: string[];
  desc: boolean;
}

interface RecordQuery {
  page: CpbxPageEvent;
  filters: RecordSearchFilter[];
  order: RecordSort;
}

export interface RecordQueryResult extends RecordQuery {
  loadedAt: number;
  total: number;
}

export type RecordRow = Record<string, unknown> & {total?: number};

const requestEvents = {cdr: '[CDR] Get', heps: 'GetHEP', logs: 'GetLogs'};

export function createRecordQuery<Row extends RecordRow>(responseKey: keyof typeof requestEvents, defaultPageSize: number) {
  const ws = inject(WsDataService);
  const destroyRef = inject(DestroyRef);
  const result = signal<(RecordQueryResult & {rows: Row[]}) | null>(null);
  const failedQuery = signal<RecordQuery | null>(null);
  const loading = signal(false);
  const rows = computed(() => result()?.rows ?? []);

  function fetchPage(query: RecordQuery): Observable<{query: RecordQuery; result: (RecordQueryResult & {rows: Row[]}) | null}> {
    return ws.universalSender(requestEvents[responseKey], {
      db_request: {
        limit: query.page.pageSize,
        offset: query.page.pageIndex,
        filters: query.filters.map(({field, operand, field_value}) => ({field, operand, field_value})),
        order: query.order,
      },
    }).pipe(
      catchError(() => of({error: true})),
      switchMap(response => {
        if (response.error) return of({query, result: null});
        const records: Row[] = response[responseKey] ?? [];
        const total: number = response.total ?? records[0]?.total ?? 0;
        const lastPage = Math.max(0, Math.ceil(total / query.page.pageSize) - 1);
        if (query.page.pageIndex > lastPage) {
          return fetchPage({...query, page: {...query.page, pageIndex: lastPage}});
        }
        return of({query, result: {...query, total, rows: records, loadedAt: Date.now()}});
      }),
    );
  }

  function load(query: RecordQuery): void {
    if (loading()) return;
    loading.set(true);
    failedQuery.set(null);

    fetchPage(query).pipe(
      takeUntilDestroyed(destroyRef),
      finalize(() => loading.set(false)),
    ).subscribe(outcome => {
      if (outcome.result) result.set(outcome.result);
      else failedQuery.set(outcome.query);
    });
  }

  return {
    result: result.asReadonly(),
    rows,
    total: computed(() => result()?.total ?? 0),
    loading: loading.asReadonly(),
    failed: computed(() => failedQuery() !== null),
    search(filters: RecordSearchFilter[], order: RecordSort) {
      load({
        page: {pageIndex: 0, pageSize: result()?.page.pageSize ?? defaultPageSize},
        filters: filters.map(filter => ({...filter})),
        order: {...order, fields: [...order.fields]},
      });
    },
    changePage(page: CpbxPageEvent) {
      const applied = result();
      if (applied) load({page, filters: applied.filters, order: applied.order});
    },
    removeFilters(removed: RecordSearchFilter[]) {
      const applied = result();
      if (applied) {
        load({
          page: {...applied.page, pageIndex: 0},
          order: applied.order,
          filters: applied.filters.filter(filter => !removed.includes(filter)),
        });
      }
    },
    retry() {
      const query = failedQuery();
      if (query) load(query);
    },
  };
}

export function removeAdvancedRecordFilter<T extends RecordSearchFilter>(filters: T[], removed: RecordSearchFilter[]): T[] {
  const index = filters.findIndex(filter => removed.some(item => !item.display && item.field === filter.field &&
    item.operand === filter.operand && item.field_value === filter.field_value));
  return index < 0 ? filters : filters.filter((_, position) => position !== index);
}
