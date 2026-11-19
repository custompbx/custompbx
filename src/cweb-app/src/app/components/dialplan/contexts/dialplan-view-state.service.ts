import {Injectable, signal} from '@angular/core';

export type DialplanBranch = 'context' | 'extension' | 'condition';

@Injectable({providedIn: 'root'})
export class DialplanViewState {
  readonly tab = signal(0);
  readonly search = signal('');
  readonly extensionSearch = signal<Record<number, string>>({});
  private readonly expanded = signal<ReadonlySet<string>>(new Set());
  scrollPosition = 0;

  isExpanded(branch: DialplanBranch, id: number): boolean {
    return this.expanded().has(branch + ':' + id);
  }

  setExpanded(branch: DialplanBranch, id: number, open: boolean): void {
    const key = branch + ':' + id;
    this.expanded.update(previous => {
      const next = new Set(previous);
      if (open) next.add(key);
      else next.delete(key);
      return next;
    });
  }
}
