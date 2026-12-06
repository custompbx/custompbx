import {expect, test} from '@playwright/test';
import {collectBrowserErrors, expectHealthyPage, installMockWebSocket, login} from './fixtures';

test('separates host and FreeSWITCH metrics and updates telemetry from WebSocket pushes', async ({page}) => {
  const errors = collectBrowserErrors(page);
  const hepCollector = {queue_depth: 0, queue_capacity: 2048, dropped_packets: 0};
  const local = {version: '0.3.1', uptime_seconds: 7200, cpu_percent: 173.4, rss_bytes: 268435456, goroutines: 31,
    hep_collector: hepCollector};
  const freeswitch = {hostname: 'switch-node', version: '1.10.12', heartbeat_at: new Date().toISOString(), idle_cpu: 72.5,
    sessions: 10, session_limit: 500, sessions_per_second: 0, sessions_per_sec_limit: 30, sessions_peak_five_min: 21};
  const socket = await installMockWebSocket(page, {'[Dashboard]': {dashboard_data: {
    hostname: 'custom-node', timestamp: new Date().toISOString(), custompbx: local, freeswitch,
    services: {esl: true, postgresql: true}, calls_counter: {total: 5, answered: 3}, domain_sip_regs: {'office.test': 4},
    dynamic_metrics: {core_utilization: [25, 35], total_memory: 1073741824, percentage_used_memory: 25},
    sofia_profiles: [{id: 2, name: 'internal', started: true, enabled: true, uri: 'sip:mod_sofia@switch-node', state: 'RUNNING'}],
    sofia_gateways: [{id: 3, name: 'trunk', started: true, enabled: true, state: 'REGED'}], sofia_snapshot: true,
  }}});
  await login(page);

  const localCard = page.locator('section.dash-process');
  const remoteCard = page.locator('section.dash-switch');
  await expect(localCard.getByText('custom-node')).toBeVisible();
  await expect(localCard.getByText('173.4%', {exact: true})).toBeVisible();
  const hepQueue = localCard.locator('.dash-facts div').filter({hasText: 'HEP queue'}).locator('dd');
  const hepDrops = localCard.locator('.dash-facts div').filter({hasText: 'Dropped HEP packets'}).locator('dd');
  await expect(hepQueue).toHaveText('0 / 2,048');
  await expect(hepDrops).toHaveText('0');
  await expect(remoteCard.getByText('switch-node')).toBeVisible();
  await expect(remoteCard.getByText('72.5%', {exact: true})).toBeVisible();
  await expect(page.locator('.dash-kpi').filter({hasText: 'New sessions / s'}).locator('.dash-kpi-value')).toHaveText('0');
  await expect(page.locator('.dash-kpi').filter({hasText: 'Session capacity'}).locator('.dash-kpi-value')).toHaveText('2%');
  await expect(page.getByRole('img', {name: 'Channel activity'})).toBeVisible();
  await page.getByRole('button', {name: 'Refresh', exact: true}).click();
  await expect.poll(() => socket.received.filter(message => message.event === '[Dashboard]').length).toBe(2);

  await expect(page.getByText('sip:mod_sofia@switch-node')).toBeVisible();
  await page.getByRole('tab', {name: 'Gateways'}).click();
  await expect(page.getByRole('row').filter({hasText: 'trunk'})).toContainText('REGED');
  await page.getByRole('tab', {name: 'SIP registrations'}).click();
  await expect(page.getByRole('row').filter({hasText: 'office.test'})).toContainText('4');

  socket.pushDashboard({timestamp: new Date().toISOString(), services: {esl: true, postgresql: true},
    calls_counter: {total: 9, answered: 6}, domain_sip_regs: {}, freeswitch,
    custompbx: {...local, hep_collector: {...hepCollector, queue_depth: 2048, dropped_packets: 17}}});
  await expect(page.locator('.dash-kpi--primary')).toContainText('6 answered');
  await expect(page.getByText('No registrations to display.')).toBeVisible();
  await expect(hepQueue).toHaveText('2,048 / 2,048');
  await expect(hepDrops).toHaveText('17');

  socket.pushDashboard({timestamp: new Date().toISOString(), services: {esl: false, postgresql: true}, freeswitch: {hostname: 'switch-node'}});
  await expect(remoteCard.getByText('ESL disconnected')).toBeVisible();
  await expect(remoteCard.getByText('72.5%', {exact: true})).toHaveCount(0);
  await expect(localCard.getByText('173.4%', {exact: true})).toBeVisible();

  await page.setViewportSize({width: 390, height: 844});
  const navigation = page.getByRole('button', {name: 'Toggle navigation', exact: true});
  if (await navigation.getAttribute('aria-expanded') === 'true') await navigation.click();
  await localCard.getByText('CustomPBX environment', {exact: true}).click();
  await expect(localCard.getByRole('meter', {name: 'OS CPU'})).toBeVisible();
  await expectHealthyPage(page, errors);
});

test('marks an old FreeSWITCH heartbeat separately from fresh CustomPBX metrics', async ({page}) => {
  await installMockWebSocket(page, {'[Dashboard]': {dashboard_data: {
    hostname: 'app-node', timestamp: new Date().toISOString(), services: {esl: true, postgresql: false},
    freeswitch: {hostname: 'remote-node', heartbeat_at: new Date(Date.now() - 100000).toISOString(), sessions: 12, session_limit: 100},
  }}});
  await login(page);
  await expect(page.getByText('Heartbeat is stale')).toBeVisible();
  await expect(page.locator('.dash-kpi').filter({hasText: 'Session capacity'}).locator('.dash-kpi-value')).toHaveText('—');
  await expect(page.locator('.dash-service').filter({hasText: 'PostgreSQL'})).toContainText('Disconnected');
  await expect(page.getByText('app-node')).toBeVisible();
});
