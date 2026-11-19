import {ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, signal} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {FormsModule} from '@angular/forms';
import {TranslocoPipe} from '@jsverse/transloco';
import {Store} from '@ngrx/store';
import {finalize} from 'rxjs';
import {CpbxSelectDirective} from '../../../directives/cpbx-select.directive';
import {WsDataService} from '../../../services/ws-data.service';
import {GetContexts, StoreGetContexts} from '../../../store/dialplan/dialplan.actions';
import {Icontext} from '../../../store/dialplan/dialplan.reducers';

// Leave room in the WebSocket's 1 MiB message limit for the request envelope.
const maxXmlMessageBytes = (1 << 20) - 1024;
const importEvent = '[Dialplan][Import] XML';

@Component({
  selector: 'app-dialplan-xml-import',
  standalone: true,
  imports: [FormsModule, TranslocoPipe, CpbxSelectDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dialplan-xml-import.component.html',
})
export class DialplanXmlImportComponent {
  readonly contexts = input.required<readonly Icontext[]>();

  private readonly ws = inject(WsDataService);
  private readonly store = inject(Store);
  private readonly destroyRef = inject(DestroyRef);

  readonly xml = signal('');
  readonly target = signal<number | null>(null);
  readonly importing = signal(false);
  readonly reading = signal(false);
  readonly saved = signal(false);
  readonly localError = signal('');
  readonly error = signal('');

  readonly format = computed(() => {
    const raw = this.xml();
    if (raw.length > maxXmlMessageBytes || new TextEncoder().encode(JSON.stringify(raw)).length > maxXmlMessageBytes) {
      return 'oversize';
    }
    const text = raw.trim();
    if (!text) return 'empty';
    if (/<!DOCTYPE/i.test(text)) return 'invalid';

    // A pasted fragment can contain more than one top-level extension.
    const source = text.replace(/^<\?xml\s[\s\S]*?\?>/, '');
    const parsed = new DOMParser().parseFromString('<dialplan-fragment>' + source + '</dialplan-fragment>', 'text/xml');
    if (parsed.querySelector('parsererror')) return 'invalid';

    const contexts = Array.from(parsed.querySelectorAll('context')).filter(isDialplanElement);
    const extensions = Array.from(parsed.querySelectorAll('extension')).filter(element =>
      isDialplanElement(element) && !element.closest('context'));
    if (contexts.length && !extensions.length) return 'contexts';
    if (extensions.length && !contexts.length) return 'extensions';
    return 'invalid';
  });
  readonly busy = computed(() => this.importing() || this.reading());
  readonly canSubmit = computed(() => !this.busy() && (this.format() === 'contexts' ||
    (this.format() === 'extensions' && this.contexts().some(context => context.id === this.target()))));

  hasEdits(): boolean {
    return !!this.xml().trim();
  }

  selectTarget(id: number | null): void {
    this.target.set(id);
    this.error.set('');
    this.saved.set(false);
  }

  setSource(xml: string): void {
    this.xml.set(xml);
    this.localError.set('');
    this.error.set('');
    this.saved.set(false);
  }

  async readFile(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.busy()) return;
    this.saved.set(false);
    this.error.set('');
    this.localError.set('');
    if (file.size > maxXmlMessageBytes) {
      this.localError.set('dialplanUx.xmlTooLarge');
      return;
    }
    this.reading.set(true);
    try {
      this.setSource(await file.text());
    } catch {
      this.localError.set('dialplanUx.xmlReadFailed');
    } finally {
      this.reading.set(false);
    }
  }

  submit(): void {
    if (!this.canSubmit()) return;
    const id = this.format() === 'extensions' ? this.target() : null;
    this.importing.set(true);
    this.saved.set(false);
    this.localError.set('');
    this.error.set('');
    this.ws.universalSender(importEvent, {file: this.xml(), ...(id === null ? {} : {id})}).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.importing.set(false)),
    ).subscribe({
      next: response => {
        if (response.error) {
          this.error.set(response.error);
          return;
        }
        this.setSource('');
        this.saved.set(true);
        this.store.dispatch(response.dialplan_contexts ? new StoreGetContexts({response}) : new GetContexts(null));
      },
      error: () => this.localError.set('dialplanUx.saveFailed'),
    });
  }
}

function isDialplanElement(element: Element): boolean {
  const section = element.closest('section[name]');
  return !section || section.getAttribute('name') === '' || section.getAttribute('name') === 'dialplan';
}
