import {
  afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef,
  inject, Injector, input, output, signal, viewChild,
} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {FormsModule} from '@angular/forms';
import {TranslocoPipe} from '@jsverse/transloco';
import {Store} from '@ngrx/store';
import {firstValueFrom} from 'rxjs';
import {CreationAction, CreationReply, CreationRequests} from '../../services/creation-requests.service';
import {NameAutocompleteComponent, NameSuggestion, SuggestionState} from '../name-autocomplete/name-autocomplete.component';

interface EntryFailure {
  name: string;
  message?: string;
  unconfirmed?: boolean;
}

let nextEditorId = 0;

@Component({
  selector: 'app-add-name-form',
  imports: [FormsModule, TranslocoPipe, NameAutocompleteComponent],
  templateUrl: './add-name-form.component.html',
  styleUrl: './add-name-form.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AddNameFormComponent {
  readonly nameLabel = input('common.fields.name');
  readonly create = input.required<(name: string, units: number) => CreationAction>();
  readonly disabled = input(false);
  readonly allowList = input(true);
  readonly units = input(1);
  readonly suggestions = input<readonly NameSuggestion[] | null>(null);
  readonly suggestionsStatus = input<SuggestionState>('loaded');
  readonly suggestionsUnavailableKey = input('dialplanUx.loadFailed');
  readonly batchSuggestionLabel = input('');
  readonly suggestionsOpened = output<void>();
  readonly created = output<string>();
  readonly showList = output<void>();

  private readonly store = inject(Store);
  private readonly requests = inject(CreationRequests);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly nameEditor = viewChild<ElementRef<HTMLInputElement | HTMLTextAreaElement>>('editor');
  private readonly suggestionEditor = viewChild<NameAutocompleteComponent>('suggestionEditor');
  private readonly form = viewChild<ElementRef<HTMLFormElement>>('form');
  readonly editorId = 'create-name-' + ++nextEditorId;

  readonly singleDraft = signal('');
  readonly listDraft = signal('');
  readonly batchLookup = signal('');
  private readonly pasteMode = signal(false);
  readonly listMode = computed(() => this.allowList() && this.pasteMode());
  readonly busy = signal(false);
  readonly added = signal(0);
  readonly total = signal(0);
  readonly lastName = signal('');
  readonly failures = signal<EntryFailure[]>([]);
  readonly names = computed(() => {
    const draft = this.listMode() ? this.listDraft().split(/\r?\n/) : [this.singleDraft()];
    return draft.map(name => name.trim()).filter(Boolean);
  });
  readonly count = computed(() => this.names().length * (this.listMode() ? 1 : this.units()));
  readonly hasEdits = computed(() => !!(this.singleDraft().trim() || this.listDraft().trim()));
  readonly batchSuggestions = computed(() => {
    const selected = new Set(this.listDraft().split(/\r?\n/).map(name => name.trim().toLowerCase()));
    return this.suggestions()?.filter(option => !selected.has(option.name.toLowerCase())) ?? [];
  });

  toggleMode(): void {
    this.pasteMode.update(value => !value);
    this.focusEditor();
  }

  submitOnEnter(event: KeyboardEvent): void {
    if (event.isComposing) return;
    event.preventDefault();
    if (!event.repeat) void this.submit();
  }

  appendSuggestion(value: string, event?: KeyboardEvent): void {
    event?.preventDefault();
    if (this.busy() || event?.repeat) return;
    const name = value.trim();
    if (name && !this.names().some(current => current.toLowerCase() === name.toLowerCase())) {
      const draft = this.listDraft().trimEnd();
      this.listDraft.set(draft ? draft + '\n' + name : name);
    }
    this.batchLookup.set('');
  }

  async submit(): Promise<void> {
    if (this.disabled() || this.busy() || !this.count()) return;

    const listMode = this.listMode();
    const units = listMode ? 1 : this.units();
    const remaining = this.names().map(name => ({name, action: this.create()(name, units), saved: false}));
    this.added.set(0);
    this.total.set(remaining.length * units);
    this.lastName.set('');
    this.failures.set([]);
    this.busy.set(true);

    try {
      for (const entry of remaining) {
        let reply: CreationReply;
        try {
          reply = await firstValueFrom(this.requests.submit(entry.action, () => this.store.dispatch(entry.action)).pipe(
            takeUntilDestroyed(this.destroyRef),
          ));
        } catch {
          if (!this.destroyRef.destroyed) this.failures.update(errors => [...errors, {name: entry.name, unconfirmed: true}]);
          break;
        }

        if (reply.error) {
          const unconfirmed = reply.error_code === 'request_timeout' || reply.error_code === 'websocket_disconnected';
          this.failures.update(errors => [...errors, {name: entry.name, message: reply.error, unconfirmed}]);
          if (reply.error_code !== 'conflict' && reply.error_code !== 'invalid_request') break;
          continue;
        }

        const confirmed = units === 1 ? 1 : (reply.total ?? 0);
        this.added.update(count => count + confirmed);
        if (confirmed < units) break;
        entry.saved = true;
        this.lastName.set(entry.name);
        this.created.emit(entry.name);
        if (listMode) this.listDraft.set(remaining.filter(item => !item.saved).map(item => item.name).join('\n'));
        else this.singleDraft.set('');
      }
    } finally {
      if (!this.destroyRef.destroyed) {
        this.busy.set(false);
        this.focusEditor(true);
      }
    }
  }

  private focusEditor(restore = false): void {
    afterNextRender(() => {
      const editor = this.nameEditor()?.nativeElement ?? this.suggestionEditor()?.editorElement();
      if (!editor?.getClientRects().length) return;
      const {activeElement, body} = editor.ownerDocument;
      const submit = this.form()?.nativeElement.querySelector('[type=submit]');
      if (!restore || activeElement === body || activeElement === editor || activeElement === submit) {
        editor.focus({preventScroll: true});
      }
    }, {injector: this.injector});
  }
}
