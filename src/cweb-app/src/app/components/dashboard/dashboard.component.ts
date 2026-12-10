import {ChangeDetectionStrategy, Component, OnDestroy, computed, effect, inject, signal, untracked} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {ActivatedRoute, RouterLink} from '@angular/router';
import {Store} from '@ngrx/store';
import {TranslocoPipe, TranslocoService} from '@jsverse/transloco';
import {ChartData, ChartOptions} from 'chart.js';
import {BaseChartDirective, provideCharts, withDefaultRegisterables} from 'ng2-charts';
import {map, timer} from 'rxjs';
import {LocaleService} from '../../i18n/locale.service';
import {LocalizedDatePipe} from '../../i18n/localized-date.pipe';
import {LocalizedNumberPipe} from '../../i18n/localized-number.pipe';
import {WsDataService} from '../../services/ws-data.service';
import {WsRequestTrackerService} from '../../services/ws-request-tracker.service';
import {selectDashboardData} from '../../store/dataFlow/data-flow.selectors';
import {GetDashboard} from '../../store/dataFlow/dataFlow.actions';
import {Iprofile} from '../../store/dataFlow/dataFlow.reducers';
import {IconComponent} from '../icon/icon.component';
import {InnerHeaderComponent} from '../inner-header/inner-header.component';
import {TabNavComponent} from '../tab-nav/tab-nav.component';

interface ChannelSample {
  at: number;
  total: number | null;
  answered: number | null;
}

const historyWindow = 120_000;
const heartbeatTimeout = 65_000;

@Component({
  selector: 'app-dashboard',
  imports: [InnerHeaderComponent, IconComponent, TabNavComponent, RouterLink, BaseChartDirective,
    TranslocoPipe, LocalizedDatePipe, LocalizedNumberPipe],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.css',
  providers: [provideCharts(withDefaultRegisterables())],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardComponent implements OnDestroy {
  private readonly store = inject(Store);
  private readonly route = inject(ActivatedRoute);
  private readonly tracker = inject(WsRequestTrackerService);
  private readonly ws = inject(WsDataService);
  private readonly locale = inject(LocaleService);
  private readonly transloco = inject(TranslocoService);
  private readonly totalLabel = toSignal(this.transloco.selectTranslate('dashboard.total'), {initialValue: ''});
  private readonly answeredLabel = toSignal(this.transloco.selectTranslate('dashboard.answered'), {initialValue: ''});
  private readonly now = toSignal(timer(0, 2000).pipe(map(() => Date.now())), {initialValue: Date.now()});
  private readonly samples = signal<ChannelSample[]>([]);

  protected readonly data = this.store.selectSignal(selectDashboardData);
  protected readonly loadCounter = this.tracker.countSignal('dashboard');
  protected readonly connection = computed(() => this.ws.isConnected ? this.data().services : undefined);
  protected readonly esl = computed(() => this.ws.isConnected ? this.connection()?.esl : false);
  protected readonly lastSample = computed(() => this.timestamp(this.data().timestamp));
  protected readonly lastHeartbeat = computed(() => this.timestamp(this.data().freeswitch?.heartbeat_at));

  protected readonly status = computed<{label: string; tone: 'default' | 'success' | 'warning' | 'danger'}>(() => {
    if (!this.ws.isConnected) return {label: 'ui.dashboardOffline', tone: 'danger'};
    if (this.loadCounter()) return {label: 'ui.dashboardRefreshing', tone: 'warning'};
    const updated = this.lastSample();
    if (updated === null) return {label: 'ui.dashboardWaiting', tone: 'default'};
    if (this.now() - updated > 10_000) return {label: 'ui.dashboardStale', tone: 'warning'};
    return {label: 'ui.dashboardLive', tone: 'success'};
  });

  protected readonly heartbeatState = computed(() => {
    if (this.esl() === false) return 'offline';
    const last = this.lastHeartbeat();
    if (last === null) return 'waiting';
    return this.now() - last > heartbeatTimeout ? 'stale' : 'live';
  });
  protected readonly freeSwitch = computed(() => this.heartbeatState() === 'live' ? this.data().freeswitch : undefined);
  protected readonly channels = computed(() => this.esl() === false ? undefined : this.data().calls_counter);
  protected readonly registrations = computed(() => Object.entries(this.data().domain_sip_regs ?? {})
    .sort(([a, countA], [b, countB]) => countB - countA || a.localeCompare(b, this.locale.activeLocale())));
  protected readonly registrationTotal = computed(() => {
    if (this.esl() === false || !this.data().domain_sip_regs) return undefined;
    return this.registrations().reduce((total, [, count]) => total + count, 0);
  });
  protected readonly capacity = computed(() => {
    const switchData = this.freeSwitch();
    if (!switchData?.session_limit || switchData.sessions === undefined) return undefined;
    return 100 * switchData.sessions / switchData.session_limit;
  });

  protected readonly kpis = computed(() => {
    const switchData = this.freeSwitch();
    return [
      {key: 'activeChannels', icon: 'phone', value: this.channels()?.total,
        detail: this.channels() ? this.number(this.channels()!.answered) : undefined, detailKey: 'answeredCount'},
      {key: 'sipRegistrations', icon: 'folder_shared', value: this.registrationTotal(),
        detail: this.registrationTotal() !== undefined ? this.number(this.registrations().length) : undefined, detailKey: 'domainCount'},
      {key: 'sessionRate', icon: 'assessment', value: switchData?.sessions_per_second,
        detail: this.number(switchData?.sessions_per_sec_limit), detailKey: 'rateLimit'},
      {key: 'capacity', icon: 'settings_input_component', value: this.capacity(), percentage: true,
        detail: this.capacity() === undefined ? undefined : `${this.number(switchData?.sessions)} / ${this.number(switchData?.session_limit)}`,
        detailKey: 'sessionCount'},
    ];
  });

  protected readonly switchFacts = computed(() => {
    const data = this.freeSwitch();
    return [
      {key: 'peakSessions', value: this.number(data?.sessions_peak_five_min)},
      {key: 'peakRate', value: this.number(data?.sessions_per_sec_peak_five_min)},
      {key: 'sinceStart', value: this.number(data?.sessions_since_start)},
      {key: 'uptime', value: this.duration(data?.uptime_seconds)},
      {key: 'idleCpu', value: this.percent(data?.idle_cpu), hint: 'idleCpuHint'},
    ];
  });

  protected readonly processFacts = computed(() => {
    const process = this.data().custompbx;
    const facts = [
      {key: 'processCpu', value: this.percent(process?.cpu_percent), hint: 'processCpuHint'},
      {key: 'processMemory', value: this.bytes(process?.rss_bytes)},
      {key: 'uptime', value: this.duration(process?.uptime_seconds)},
      {key: 'goroutines', value: this.number(process?.goroutines)},
    ];
    const hep = process?.hep_collector;
    if (hep) {
      facts.push(
        {key: 'hepQueue', value: `${this.number(hep.queue_depth)} / ${this.number(hep.queue_capacity)}`},
        {key: 'hepDropped', value: this.number(hep.dropped_packets)},
      );
    }
    return facts;
  });

  protected readonly environment = computed(() => {
    const metrics = this.data().dynamic_metrics;
    const cores = metrics?.core_utilization;
    return [
      {key: 'environmentCpu', value: cores?.length ? cores.reduce((sum, core) => sum + core, 0) / cores.length : undefined},
      {key: 'environmentMemory', value: metrics?.total_memory ? (metrics.percentage_used_memory ?? 0) : undefined,
        detail: this.bytes(metrics?.total_memory)},
      {key: 'environmentDisk', value: metrics?.total_disc_space ? (metrics.percentage_disk_usage ?? 0) : undefined,
        detail: this.bytes(metrics?.free_disk_space)},
    ];
  });

  protected readonly sipTab = signal(0);
  protected readonly sipTabs = ['Profiles', 'Gateways', 'Registrations'];
  protected readonly sipTabKeys = ['configuration.profiles', 'liveDashboard.gateways', 'liveDashboard.sipRegistrations'];
  protected readonly sipRows = computed(() => {
    const rows = this.sipTab() === 0 ? this.data().sofia_profiles : this.data().sofia_gateways;
    return (rows ?? []).map(row => ({...row, uri: (row as Partial<Iprofile>).uri}))
      .sort((a, b) => a.name.localeCompare(b.name, this.locale.activeLocale()));
  });

  protected readonly chartOptions: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    interaction: {mode: 'index', intersect: false},
    plugins: {legend: {display: false}},
    scales: {
      x: {grid: {display: false}, ticks: {maxTicksLimit: 6, maxRotation: 0, color: '#646e86'}},
      y: {beginAtZero: true, suggestedMax: 4, grid: {color: '#e8edf4'}, ticks: {precision: 0, color: '#646e86'}},
    },
  };

  protected readonly hasActivity = computed(() => this.samples().some(sample => sample.total !== null));

  constructor() {
    effect(() => {
      const at = this.lastSample();
      if (at === null || !this.ws.isConnected) return;
      const counters = this.channels();
      untracked(() => this.samples.update(samples => {
        const last = samples.at(-1);
        if (last && at <= last.at) return samples;
        const recent = samples.filter(sample => at - sample.at < historyWindow);
        if (recent.length && last && at - last.at > 6000) recent.push({at: last.at + 2000, total: null, answered: null});
        recent.push({at, total: counters?.total ?? null, answered: counters?.answered ?? null});
        return recent.slice(-60);
      }));
    });
  }

  protected readonly chartData = computed<ChartData<'line'>>(() => {
    const samples = this.samples();
    const pointRadius = samples.length === 1 ? 3 : 0;
    return {
      labels: samples.map(sample => this.locale.formatDate(sample.at, {hour: '2-digit', minute: '2-digit', second: '2-digit'})),
      datasets: [
        {label: this.totalLabel(), data: samples.map(sample => sample.total), borderColor: '#2856a4', backgroundColor: '#2856a41e',
          fill: true, borderWidth: 2, pointRadius, pointHitRadius: 10, stepped: 'after'},
        {label: this.answeredLabel(), data: samples.map(sample => sample.answered), borderColor: '#16816b',
          borderWidth: 2, pointRadius, pointHitRadius: 10, borderDash: [5, 3], stepped: 'after'},
      ],
    };
  });

  protected refresh(): void {
    this.store.dispatch(new GetDashboard(null));
  }

  protected percent(value?: number): string | undefined {
    return value === undefined ? undefined : this.locale.formatNumber(value / 100, {style: 'percent', maximumFractionDigits: 1});
  }

  private number(value?: number): string | undefined {
    return value === undefined ? undefined : this.locale.formatNumber(value);
  }

  private bytes(value?: number): string | undefined {
    if (value === undefined) return undefined;
    const unit = value >= 1024 ** 3 ? 'GiB' : 'MiB';
    return `${this.locale.formatNumber(value / (unit === 'GiB' ? 1024 ** 3 : 1024 ** 2), {maximumFractionDigits: 1})} ${unit}`;
  }

  private duration(seconds?: number): string | undefined {
    if (seconds === undefined) return undefined;
    const format = (value: number, unit: 'day' | 'hour' | 'minute' | 'second') =>
      this.locale.formatNumber(value, {style: 'unit', unit, unitDisplay: 'short'});
    if (seconds >= 86400) return `${format(Math.floor(seconds / 86400), 'day')} ${format(Math.floor((seconds % 86400) / 3600), 'hour')}`;
    if (seconds >= 3600) return `${format(Math.floor(seconds / 3600), 'hour')} ${format(Math.floor((seconds % 3600) / 60), 'minute')}`;
    if (seconds >= 60) return format(Math.floor(seconds / 60), 'minute');
    return format(seconds, 'second');
  }

  private timestamp(value?: string): number | null {
    const parsed = Date.parse(value ?? '');
    return parsed > 0 ? parsed : null;
  }

  ngOnDestroy(): void {
    this.route.snapshot.data['reconnectUpdater']?.unsubscribe();
  }
}
