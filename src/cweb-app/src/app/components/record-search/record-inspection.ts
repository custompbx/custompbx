import {Signal, computed, linkedSignal} from '@angular/core';
import {RecordRow} from './record-query';

export function createRecordInspection<Row extends RecordRow>(rows: Signal<Row[]>) {
  const index = linkedSignal({source: rows, computation: () => -1});
  return {
    index: index.asReadonly(),
    row: computed(() => rows()[index()] ?? null),
    select(position: number): void {
      if (position >= 0 && position < rows().length) index.set(position);
    },
  };
}

export function recordValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}
