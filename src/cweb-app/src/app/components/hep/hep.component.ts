import {Clipboard} from '@angular/cdk/clipboard';
import {Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, signal, untracked, viewChild} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {FormsModule} from '@angular/forms';
import {TranslocoPipe, TranslocoService} from '@jsverse/transloco';
import {finalize, Subscription} from 'rxjs';
import {ToastService} from '../../services/toast.service';
import {WsDataService} from '../../services/ws-data.service';
import {IconComponent} from '../icon/icon.component';
import {InnerHeaderComponent} from '../inner-header/inner-header.component';
import {PaginatorComponent} from '../paginator/paginator.component';
import {RecordLinksComponent} from '../record-search/record-links.component';
import {createRecordQuery, RecordRow, RecordSearchFilter, removeAdvancedRecordFilter} from '../record-search/record-query';
import {RecordSearchComponent} from '../record-search/record-search.component';
import {SipPacket, SvgSeqDiagramComponent, sipPacketLabel} from '../svg-seq-diagram/svg-seq-diagram.component';
import {TabNavComponent} from '../tab-nav/tab-nav.component';

type HepRow = RecordRow & {
  sip_call_id?: string | null;
  sip_first_method?: string | null;
  sip_from_user?: string | null;
  sip_uri_user?: string | null;
};

interface HepFilter {
  field: string | null;
  operand: string | null;
  field_value: string | null;
}

function svgSize(svgElement: SVGSVGElement): { width: number; height: number } {
  const rect = svgElement.getBoundingClientRect();
  const viewBox = svgElement.viewBox?.baseVal;
  const width = Number(svgElement.getAttribute('width')) || viewBox?.width || rect.width;
  const height = Number(svgElement.getAttribute('height')) || viewBox?.height || rect.height;

  if (!width || !height) {
    throw new Error('SVG has no drawable size.');
  }

  return {width, height};
}

function triggerDownload(url: string, filename: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function downloadSvgAsPng(svgElement: SVGSVGElement, filename: string, scale = 1): Promise<void> {
  return new Promise((resolve, reject) => {
    const {width, height} = svgSize(svgElement);
    const clonedSvg = svgElement.cloneNode(true) as SVGSVGElement;
    clonedSvg.setAttribute('width', String(width));
    clonedSvg.setAttribute('height', String(height));
    clonedSvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');

    const svgSource = new XMLSerializer().serializeToString(clonedSvg);
    const svgUrl = URL.createObjectURL(new Blob([svgSource], {type: 'image/svg+xml;charset=utf-8'}));
    const image = new Image();

    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(width * scale);
      canvas.height = Math.ceil(height * scale);

      const context = canvas.getContext('2d');
      if (!context) {
        URL.revokeObjectURL(svgUrl);
        reject(new Error('Canvas 2D context is not available.'));
        return;
      }

      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(blob => {
        URL.revokeObjectURL(svgUrl);
        if (!blob) {
          reject(new Error('Unable to render SVG as PNG.'));
          return;
        }
        const pngUrl = URL.createObjectURL(blob);
        triggerDownload(pngUrl, filename);
        URL.revokeObjectURL(pngUrl);
        resolve();
      }, 'image/png');
    };

    image.onerror = () => {
      URL.revokeObjectURL(svgUrl);
      reject(new Error('Unable to load SVG for PNG export.'));
    };

    image.src = svgUrl;
  });
}

@Component({
  standalone: true,
  imports: [FormsModule, IconComponent, InnerHeaderComponent, PaginatorComponent, RecordLinksComponent,
    RecordSearchComponent, SvgSeqDiagramComponent, TabNavComponent, TranslocoPipe],
  selector: 'app-hep',
  templateUrl: './hep.component.html',
  styleUrl: './hep.component.css',
})
export class HepComponent {
  private readonly ws = inject(WsDataService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly toast = inject(ToastService);
  private readonly clipboard = inject(Clipboard);
  private readonly i18n = inject(TranslocoService);
  private readonly sequenceDiagram = viewChild('sequenceDiagram', {read: ElementRef<HTMLElement>});
  private readonly diagramWindow = viewChild<ElementRef<HTMLElement>>('diagramWindow');
  private readonly detailsHeading = viewChild<ElementRef<HTMLElement>>('detailsHeading');
  private detailsRequest?: Subscription;
  private linkedCallId?: string;

  readonly paginationScale = [100, 200, 500, 1000];
  readonly query = createRecordQuery<HepRow>('heps', this.paginationScale[0]);
  readonly list = this.query.rows;
  readonly details = signal<SipPacket[]>([]);
  readonly detailsLoading = signal(false);
  readonly detailsFailed = signal(false);
  readonly loadCounter = computed(() => Number(this.query.loading()) + Number(this.detailsLoading()));
  readonly selectedIndex = signal(0);

  readonly selectedCallIds = signal<readonly string[]>([]);
  readonly selectedCalls = computed(() => new Set(this.selectedCallIds()));
  readonly inspectedCallIds = signal<readonly string[]>([]);
  readonly packetIndex = signal(0);
  readonly activePacket = computed(() => this.details()[this.packetIndex()]);
  readonly packetLabel = sipPacketLabel;

  readonly filters = signal<HepFilter[]>([]);
  readonly filter = signal<HepFilter>({field: null, operand: null, field_value: null});
  readonly toEditFilter = signal<number | null>(null);
  readonly sortObject = signal<{fields: string[]; desc: boolean}>({fields: [], desc: false});
  readonly hasAdvancedFilters = computed(() => this.filters().length > 0 || this.sortObject().fields.length > 0);
  readonly operands = ['=', '>', '<', 'LIKE', '>=', '<=', '!=', 'NOT LIKE'];
  readonly showAllColumns = signal(false);
  readonly metadataColumns = ['sip_from_host', 'sip_uri_host', 'hep_src_ip', 'hep_src_port',
    'hep_dst_ip', 'hep_dst_port', 'sip_user_agent', 'hep_node_id'];
  readonly columns = ['hep_timestamp', 'sip_first_method', 'sip_call_id', 'sip_from_user', 'sip_uri_user', ...this.metadataColumns];
  sortColumn: string | null = null;

  constructor() {
    effect(() => {
      const result = this.query.result();
      if (!result) return;
      untracked(() => {
        this.selectedCallIds.set([]);
        this.inspectedCallIds.set([]);
        this.clearDetails();

        const callId = this.linkedCallId;
        if (callId && result.filters.some(filter => filter.field === 'sip_call_id' && filter.operand === '=' && filter.field_value === callId)) {
          this.linkedCallId = undefined;
          this.openDiagram([callId]);
        } else {
          this.selectedIndex.set(0);
        }
      });
    });
  }

  search(filters: RecordSearchFilter[]): void {
    this.linkedCallId = undefined;
    this.query.search([...filters, ...this.filters()], this.sortObject());
  }

  inspectLinkedCall(callId: string): void {
    this.linkedCallId = callId;
  }

  removeAppliedFilters(removed: RecordSearchFilter[]): void {
    const current = this.filters();
    const next = removeAdvancedRecordFilter(current, removed);
    if (current !== next) {
      const editing = this.toEditFilter();
      if (editing !== null) {
        const index = next.indexOf(current[editing]);
        if (index === -1) this.cancelFilter();
        else this.toEditFilter.set(index);
      }
      this.filters.set(next);
    }
    this.query.removeFilters(removed);
  }

  resetFilters(): void {
    this.filters.set([]);
    this.cancelFilter();
    this.clearSorting();
    this.sortColumn = null;
    this.search([]);
  }

  removeFilter(index: number): void {
    const editing = this.toEditFilter();
    if (editing === index) this.cancelFilter();
    else if (editing !== null && editing > index) this.toEditFilter.set(editing - 1);
    this.filters.update(filters => filters.filter((_, position) => position !== index));
  }

  cancelFilter(): void {
    this.toEditFilter.set(null);
    this.filter.set({field: null, operand: null, field_value: null});
  }

  editFilter(index: number): void {
    this.toEditFilter.set(index);
    this.filter.set({...this.filters()[index]});
  }

  saveFilter(): void {
    const {field, operand, field_value} = this.filter();
    const value = field_value?.trim();
    if (!field || !operand || !value) return;
    const entry = {field, operand, field_value: value};
    const editIndex = this.toEditFilter();
    this.filters.update(filters => editIndex === null
      ? [...filters, entry]
      : filters.map((filter, index) => index === editIndex ? entry : filter));
    this.cancelFilter();
  }

  addSorter(): void {
    const field = this.sortColumn;
    if (!field || this.sortObject().fields.includes(field)) return;
    this.sortObject.update(sort => ({...sort, fields: [...sort.fields, field]}));
    this.sortColumn = null;
  }

  clearSorting(): void {
    this.sortObject.set({fields: [], desc: false});
  }

  setSortDirection(desc: boolean): void {
    this.sortObject.update(sort => ({...sort, desc}));
  }

  chooseCallId(callId: string): void {
    if (!callId || this.query.loading()) return;
    this.selectedCallIds.update(ids => ids.includes(callId) ? ids.filter(id => id !== callId) : [...ids, callId]);
  }

  mainTabChanged(index: number): void {
    this.selectedIndex.set(index);
    if (index === 1 && !this.inspectedCallIds().length) this.openDiagram(this.selectedCallIds(), false);
  }

  openDiagram(callIds: readonly string[], focusHeading = true): void {
    if (!callIds.length || this.query.loading()) return;
    const previous = this.inspectedCallIds();
    if (previous.length !== callIds.length || !previous.every((id, index) => id === callIds[index])) {
      this.inspectedCallIds.set(callIds);
      this.loadDetails();
    }
    this.selectedIndex.set(1);
    if (focusHeading) {
      afterNextRender(() => {
        if (this.selectedIndex() === 1) this.detailsHeading()?.nativeElement.focus();
      }, {injector: this.injector});
    }
  }

  loadDetails(): void {
    const values = this.inspectedCallIds();
    if (!values.length) return;
    this.clearDetails();
    this.detailsLoading.set(true);
    this.detailsRequest = this.ws.universalSender('GetHEPDetails', {values}).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.detailsLoading.set(false)),
    ).subscribe({
      next: response => {
        if (response.error) this.detailsFailed.set(true);
        else this.details.set(response.hep_details ?? []);
      },
      error: () => this.detailsFailed.set(true),
    });
  }

  private clearDetails(): void {
    this.detailsRequest?.unsubscribe();
    this.detailsRequest = undefined;
    this.details.set([]);
    this.detailsFailed.set(false);
    this.packetIndex.set(0);
  }

  selectPacket(index: number): void {
    if (index < 0 || index >= this.details().length) return;
    this.packetIndex.set(index);
    const viewport = this.diagramWindow()?.nativeElement;
    const row = viewport?.querySelectorAll('.packet')[index]?.getBoundingClientRect();
    if (!row || !viewport) return;
    const bounds = viewport.getBoundingClientRect();
    if (row.top < bounds.top) viewport.scrollTop += row.top - bounds.top;
    else if (row.bottom > bounds.bottom) viewport.scrollTop += row.bottom - bounds.bottom;
  }

  copyMessage(payload: string): void {
    if (this.clipboard.copy(payload)) this.toast.copied();
    else this.toast.error(this.i18n.translate('hepUx.copyFailed'));
  }

  exportAsText(): void {
    if (!this.details().length) return;
    const text = this.details().map(message => message.hep_payload ?? '').join('\n');
    const url = URL.createObjectURL(new Blob([text], {type: 'text/plain'}));
    triggerDownload(url, 'sip-messages.txt');
    URL.revokeObjectURL(url);
  }

  exportAsPng(): void {
    const svg = this.sequenceDiagram()?.nativeElement.querySelector('svg');
    if (svg) downloadSvgAsPng(svg, 'callflow.png').catch(() => this.toast.error(this.i18n.translate('hepUx.exportFailed')));
  }
}
