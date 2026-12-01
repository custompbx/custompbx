import {
  afterNextRender, ChangeDetectionStrategy, Component, computed, ElementRef, forwardRef, inject, Injector,
  input, model, output, signal, viewChild,
} from '@angular/core';
import {CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition} from '@angular/cdk/overlay';
import {ControlValueAccessor, FormsModule, NG_VALUE_ACCESSOR} from '@angular/forms';
import {TranslocoPipe} from '@jsverse/transloco';

export interface NameSuggestion {
  name: string;
  module?: string;
  description?: string;
  syntax?: string;
}

export type SuggestionState = 'idle' | 'loading' | 'loaded' | 'failed';

let nextListboxId = 0;

@Component({
  selector: 'app-name-autocomplete',
  imports: [FormsModule, TranslocoPipe, CdkConnectedOverlay, CdkOverlayOrigin],
  providers: [{provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => NameAutocompleteComponent), multi: true}],
  templateUrl: './name-autocomplete.component.html',
  styleUrl: './name-autocomplete.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NameAutocompleteComponent implements ControlValueAccessor {
  readonly value = model('');
  readonly options = input<readonly NameSuggestion[] | null>(null);
  readonly status = input<SuggestionState>('loaded');
  readonly labelKey = input.required<string>();
  readonly unavailableKey = input('dialplanUx.loadFailed');
  readonly inputId = input<string>();
  readonly descriptionId = input<string>();
  readonly required = input(false);
  readonly disabled = input(false);
  readonly readOnly = input(false);
  readonly allowArguments = input(false);
  readonly filterOnOpen = input(false);
  readonly opened = output<void>();
  readonly picked = output<string>();
  readonly enter = output<KeyboardEvent>();
  readonly touched = signal(false);

  private readonly injector = inject(Injector);
  private readonly editor = viewChild<ElementRef<HTMLInputElement>>('editor');
  private readonly controlDisabled = signal(false);
  private onChange: (value: string) => void = () => {};
  private onTouched: () => void = () => {};
  readonly listboxId = 'name-suggestions-' + ++nextListboxId;
  readonly fieldId = computed(() => this.inputId() ?? this.listboxId + '-input');
  readonly positions: ConnectedPosition[] = [
    {originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 4},
    {originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -4},
  ];
  private readonly popupRequested = signal(false);
  private readonly query = signal('');
  private readonly activeIndex = signal(-1);
  readonly isDisabled = computed(() => this.disabled() || this.controlDisabled());
  private readonly editingArguments = computed(() => this.allowArguments() && /\s/.test(this.value().trimStart()));
  readonly isOpen = computed(() => this.options() !== null && this.popupRequested() && !this.isDisabled() && !this.readOnly() && !this.editingArguments());
  readonly suggestions = computed(() => {
    const options = this.options() ?? [];
    const query = this.query().trim().toLowerCase();
    if (!query) return options;
    const prefix: NameSuggestion[] = [];
    const other: NameSuggestion[] = [];
    for (const option of options) {
      const name = option.name.toLowerCase();
      if (name.startsWith(query)) prefix.push(option);
      else if (name.includes(query) || option.module?.toLowerCase().includes(query)) other.push(option);
    }
    return [...prefix, ...other];
  });
  readonly activeOption = computed(() => this.suggestions()[this.activeIndex()]);

  editorElement(): HTMLInputElement | undefined {
    return this.editor()?.nativeElement;
  }

  writeValue(value: string | null): void {
    this.value.set(value ?? '');
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.controlDisabled.set(disabled);
  }

  open(): void {
    if (this.options() === null || this.isDisabled() || this.readOnly() || this.popupRequested()) return;
    this.query.set(this.filterOnOpen() || this.allowArguments() ? this.value() : '');
    this.activeIndex.set(-1);
    this.popupRequested.set(true);
    this.opened.emit();
  }

  close(): void {
    this.popupRequested.set(false);
    this.activeIndex.set(-1);
  }

  blur(): void {
    this.close();
    this.touched.set(true);
    this.onTouched();
  }

  type(value: string): void {
    this.value.set(value);
    this.onChange(value);
    this.open();
    this.query.set(value);
    this.activeIndex.set(-1);
  }

  choose(name: string): void {
    if (!this.isOpen()) return;
    this.value.set(name);
    this.onChange(name);
    this.close();
    this.picked.emit(name);
  }

  keydown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    if (event.key === 'Escape' && this.isOpen()) {
      event.preventDefault();
      event.stopPropagation();
      this.close();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (this.options() === null || this.isDisabled() || this.readOnly() || this.editingArguments()) return;
      event.preventDefault();
      this.open();
      const options = this.suggestions();
      if (!options.length) return;
      const offset = event.key === 'ArrowDown' ? 1 : -1;
      const index = this.activeIndex() < 0 && offset < 0
        ? options.length - 1
        : (this.activeIndex() + offset + options.length) % options.length;
      this.activeIndex.set(index);
      afterNextRender(() => {
        this.editorElement()?.ownerDocument.getElementById(this.optionId(options[index]))
          ?.scrollIntoView({block: 'nearest'});
      }, {injector: this.injector});
    } else if (event.key === 'Enter') {
      if (event.repeat) {
        event.preventDefault();
        return;
      }
      const selected = this.isOpen() ? this.activeOption() : undefined;
      if (selected) {
        event.preventDefault();
        this.choose(selected.name);
      } else {
        this.close();
        this.enter.emit(event);
      }
    }
  }

  optionId(option: NameSuggestion): string {
    return this.listboxId + '-' + encodeURIComponent(option.name);
  }
}
