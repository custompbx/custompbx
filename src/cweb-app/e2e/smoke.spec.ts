import {expect, test} from '@playwright/test';
import {collectBrowserErrors, expectHealthyPage, installMockWebSocket, login} from './fixtures';

test('authenticates, navigates, and logs out', async ({page}) => {
  const errors = collectBrowserErrors(page);
  await installMockWebSocket(page);
  await login(page);

  await expect(page.getByRole('link', {name: 'CustomPBX dashboard', exact: true})).toBeVisible();
  await page.locator('summary.user-block').click();
  await page.getByRole('menuitem', {name: /log out/i}).click();
  await expect(page).toHaveURL(/\/cweb\/login$/);
  await expectHealthyPage(page, errors);
});

test('updates Users Panel cards from subscription messages', async ({page}) => {
  const errors = collectBrowserErrors(page);
  const ws = await installMockWebSocket(page);
  await login(page);
  await page.goto('monitoring/users-panel');

  await expect(page.getByRole('heading', {name: 'Users Panel'})).toBeVisible();
  await expect(page.getByText('1004', {exact: true})).toBeVisible();
  ws.pushDirectoryUser({in_call: true, talking: true, call_date: Math.floor(Date.now() / 1000)});
  await expect(page.getByText(/talking/i)).toBeVisible();

  await page.getByRole('tab', {name: 'Callcenter'}).click();
  await page.getByRole('tab', {name: 'Directory'}).click();
  await expectHealthyPage(page, errors);
});

test('renders Directory details and exposes edited parameter actions', async ({page}) => {
  const errors = collectBrowserErrors(page);
  await installMockWebSocket(page);
  await login(page);
  await page.goto('directory/users');

  await page.getByText('1004', {exact: true}).click();
  await expect(page.getByText('Parameters:', {exact: true})).toBeVisible();
  const value = page.getByRole('textbox', {name: /^value$/i}).first();
  await expect(value).toBeVisible();
  await value.fill('changed-locally');
  await expect(page.getByRole('button', {name: /save/i}).first()).toBeVisible();
  await expectHealthyPage(page, errors);
});

test('filters Directory users without losing drafts and resets search and domains together', async ({page}, testInfo) => {
  const errors = collectBrowserErrors(page);
  const domains = {
    1: {id: 1, name: 'example.test', enabled: true},
    2: {id: 2, name: 'branch.test', enabled: true},
  };
  const ws = await installMockWebSocket(page, {
    GetDirectoryUsers: {data: {domains, directory_users: {
      5: {id: 5, name: '1004', number_alias: '', parent: {id: 1}},
      6: {id: 6, name: 'Reception', number_alias: '2000', parent: {id: 2}},
    }}},
  });
  await login(page);
  await page.goto('directory/users');

  const search = page.getByRole('searchbox', {name: 'Find user'});
  const reset = page.getByRole('button', {name: 'Reset filters', exact: true});
  const count = page.locator('.directory-search__count');
  const firstUser = page.getByRole('button', {name: /^1004/});
  const secondUser = page.getByRole('button', {name: /^Reception/});
  await expect(count).toHaveText('2 / 2 shown');
  await expect(reset).toBeDisabled();
  await firstUser.click();
  const value = page.getByRole('textbox', {name: /^value$/i}).first();
  await value.fill('keep-this-draft');
  const listRequests = ws.received.filter(message => message.event === 'GetDirectoryUsers').length;

  await search.fill('  RECEPTION  ');
  await expect(count).toHaveText('1 / 2 shown');
  await expect(firstUser).toBeHidden();
  await expect(secondUser).toBeVisible();
  await expect(page.getByText('Domain: example.test', {exact: true})).toBeHidden();

  await search.fill('2000');
  await expect(secondUser).toBeVisible();
  await expect(count).toHaveText('1 / 2 shown');
  const domain = page.getByRole('combobox', {name: /^Domain/}).first();
  await domain.click();
  await page.getByRole('option', {name: 'example.test', exact: true}).click();
  await page.keyboard.press('Escape');
  await expect(count).toHaveText('0 / 2 shown');
  await expect(page.getByText('No items match this filter.', {exact: true})).toBeVisible();
  await expect(secondUser).toBeHidden();

  await reset.click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('');
  await expect(count).toHaveText('2 / 2 shown');
  await expect(reset).toBeDisabled();
  await expect(firstUser).toHaveAttribute('aria-expanded', 'true');
  await expect(value).toHaveValue('keep-this-draft');
  await expect(secondUser).toBeVisible();
  expect(ws.received.filter(message => message.event === 'GetDirectoryUserDetails')).toHaveLength(1);
  expect(ws.received.filter(message => message.event === 'GetDirectoryUsers')).toHaveLength(listRequests);
  await expectHealthyPage(page, errors);
  await testInfo.attach('Directory users on desktop', {body: await page.screenshot(), contentType: 'image/png'});

  await page.setViewportSize({width: 390, height: 844});
  const navigationToggle = page.getByRole('button', {name: 'Toggle navigation', exact: true});
  await navigationToggle.click();
  await expect(navigationToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(search).toBeVisible();
  await search.fill('missing-user');
  await expect(page.getByText('No items match this filter.', {exact: true})).toBeVisible();
  await reset.click();
  await expect(search).toBeFocused();
  await expect(value).toHaveValue('keep-this-draft');
  await expectHealthyPage(page, errors);
  await testInfo.attach('Directory users on mobile', {body: await page.screenshot({fullPage: true}), contentType: 'image/png'});
});

test('offers to add a user when a Directory domain has no users', async ({page}) => {
  const errors = collectBrowserErrors(page);
  await installMockWebSocket(page, {
    GetDirectoryUsers: {data: {
      domains: {1: {id: 1, name: 'example.test', enabled: true}},
      directory_users: {},
    }},
  });
  await login(page);
  await page.goto('directory/users');
  await expect(page.locator('.directory-search__count')).toHaveText('0 / 0 shown');
  const empty = page.locator('.directory-search-empty');
  await expect(empty.getByText('No records found', {exact: true})).toBeVisible();
  await empty.getByRole('button', {name: 'Add', exact: true}).click();
  await expect(page.getByRole('tab', {name: 'Add', exact: true})).toHaveAttribute('aria-selected', 'true');
  await expectHealthyPage(page, errors);
});

test('keeps Callcenter and Sofia internal tabs exclusive', async ({page}) => {
  const errors = collectBrowserErrors(page);
  await installMockWebSocket(page);
  await login(page);

  await page.goto('configuration/callcenter');
  await expect(page.getByRole('heading', {name: 'Callcenter'})).toBeVisible();
  await page.getByRole('tab', {name: 'Agents'}).click();
  await page.getByRole('tab', {name: 'Global settings'}).click();
  await expectHealthyPage(page, errors);

  await page.goto('configuration/sofia');
  await expect(page.getByRole('heading', {name: 'Sofia'})).toBeVisible();
  await page.getByRole('tab', {name: 'Gateways'}).click();
  await page.getByRole('tab', {name: 'Parameters'}).click();
  await expectHealthyPage(page, errors);
});

test('renders data pages without stuck loading or hidden pagination', async ({page}) => {
  const errors = collectBrowserErrors(page);
  await installMockWebSocket(page);
  await login(page);

  for (const [route, heading] of [['cdr', 'CDR'], ['logs', 'Logs'], ['hep', 'HEP']]) {
    await page.goto(route);
    await expect(page.getByRole('heading', {name: heading, exact: true})).toBeVisible();
    await page.getByRole('button', {name: /get records/i}).click();
    await expect(page.getByRole('navigation', {name: 'Pagination'})).toBeVisible();
    await expectHealthyPage(page, errors);
  }
});

test('correlates backend errors and clears the page loading state', async ({page}) => {
  const errors = collectBrowserErrors(page);
  const ws = await installMockWebSocket(page);
  await login(page);
  await page.goto('logs');

  ws.failNext('GetLogs');
  await page.getByRole('button', {name: /get records/i}).click();
  await expect(page.getByText('contract failure', {exact: false})).toBeVisible();
  await expect(page.getByText('Could not load records.', {exact: true})).toBeVisible();
  await page.getByRole('button', {name: 'Retry', exact: true}).click();
  await expect(page.getByRole('navigation', {name: 'Pagination'})).toBeVisible();
  await expectHealthyPage(page, errors);
});

test('requests new record pages and keeps the visible page on a failed request', async ({page}) => {
  const errors = collectBrowserErrors(page);
  const ws = await installMockWebSocket(page);
  await login(page);

  const cases = [
    {route: 'cdr', event: '[CDR] Get', key: 'cdr', field: 'uuid', extra: {}},
    {route: 'logs', event: 'GetLogs', key: 'logs', field: 'body', extra: {log_level: 6}},
    {route: 'hep', event: 'GetHEP', key: 'heps', field: 'sip_call_id', extra: {}},
  ];
  for (const {route, event, key, field, extra} of cases) {
    await page.goto(route);
    ws.replyNext(event, {total: 10_000, [key]: [{...extra, [field]: 'first-page-record'}]});
    await page.getByRole('button', {name: /get records/i}).click();
    await expect(page.getByText('first-page-record', {exact: true})).toBeVisible();

    ws.replyNext(event, {total: 10_000, [key]: [{...extra, [field]: 'second-page-record'}]});
    await page.getByRole('button', {name: 'Next page'}).click();
    await expect(page.getByText('second-page-record', {exact: true})).toBeVisible();
    await expect(page.getByText('first-page-record', {exact: true})).toHaveCount(0);
    expect(ws.received.filter(message => message.event === event).at(-1)?.data?.['db_request'])
      .toMatchObject({offset: 1});

    ws.failNext(event, 'page request failed');
    await page.getByRole('button', {name: 'Next page'}).click();
    await expect(page.getByText(/page request failed/i)).toBeVisible();
    await expect(page.getByText('second-page-record', {exact: true})).toBeVisible();
    await expect(page.locator('.cpbx-paginator__page')).toHaveText(/^2 \//);

    ws.replyNext(event, {total: 10_000, [key]: [{...extra, [field]: 'third-page-record'}]});
    await page.getByRole('button', {name: 'Retry', exact: true}).click();
    await expect(page.getByText('third-page-record', {exact: true})).toBeVisible();
    expect(ws.received.filter(message => message.event === event).at(-1)?.data?.['db_request'])
      .toMatchObject({offset: 2});

    const rows = page.getByRole('combobox', {name: 'Rows'});
    const previousSize = await rows.inputValue();
    const nextSize = await rows.locator('option').nth(1).getAttribute('value');
    ws.failNext(event, 'page size request failed');
    await rows.selectOption(nextSize!);
    await expect(page.getByText('Could not load records.')).toBeVisible();
    await expect(rows).toHaveValue(previousSize);
    await expect(page.getByText('third-page-record', {exact: true})).toBeVisible();
    await expect(page.locator('.cpbx-paginator__page')).toHaveText(/^3 \//);

    ws.replyNext(event, {total: 10_000, [key]: [{...extra, [field]: 'resized-page-record'}]});
    await page.getByRole('button', {name: 'Retry', exact: true}).click();
    await expect(rows).toHaveValue(nextSize!);
    await expect(page.getByText('resized-page-record', {exact: true})).toBeVisible();
    expect(ws.received.filter(message => message.event === event).at(-1)?.data?.['db_request'])
      .toMatchObject({offset: 0, limit: Number(nextSize)});
  }
  await expectHealthyPage(page, errors);
});

test('keeps parallel record searches and applied filters in their own views', async ({page}) => {
  const errors = collectBrowserErrors(page);
  const ws = await installMockWebSocket(page);
  await login(page);

  const cases = [
    {route: 'cdr', event: '[CDR] Get', key: 'cdr', field: 'uuid', label: 'Caller number', extra: {caller_id_number: '1000'}},
    {route: 'logs', event: 'GetLogs', key: 'logs', field: 'body', label: 'Log message', extra: {log_level: 6}},
    {route: 'hep', event: 'GetHEP', key: 'heps', field: 'sip_call_id', label: 'Call-ID', extra: {}},
  ];
  for (const {route, event, key, field, label, extra} of cases) {
    await page.goto(route);
    const original = page.locator(`app-${route}:not(.over-component)`);
    await original.getByRole('searchbox', {name: label, exact: true}).fill('alpha');
    ws.replyNext(event, {[key]: [{...extra, [field]: 'alpha first row', total: 1}]});
    await original.getByRole('button', {name: /get records/i}).click();
    await expect(original.getByText('alpha first row', {exact: true})).toBeVisible();

    const releaseOriginal = ws.holdNext(event);
    ws.replyNext(event, {[key]: [{...extra, [field]: 'alpha refreshed row', total: 1}]});
    await original.getByRole('button', {name: /get records/i}).click();
    await expect(original.getByRole('status').filter({hasText: /loading/i})).toBeVisible();

    const duplicateButton = page.locator('button.header-secondary-action').first();
    await duplicateButton.click();
    await expect(duplicateButton).toHaveAttribute('aria-pressed', 'true');
    const duplicate = page.locator(`app-${route}.over-component`);
    await duplicate.getByRole('searchbox', {name: label, exact: true}).fill('beta');
    ws.replyNext(event, {[key]: [{...extra, [field]: 'beta row', total: 1}]});
    await duplicate.getByRole('button', {name: /get records/i}).click();
    await expect(duplicate.getByText('beta row', {exact: true})).toBeVisible();
    await expect(duplicate.locator('.record-query-filters')).toContainText('beta');
    await expect(original.getByText('alpha first row', {exact: true})).toBeVisible();

    releaseOriginal();
    await expect(original.getByText('alpha refreshed row', {exact: true})).toBeVisible();
    await expect(original.locator('.record-query-filters')).toContainText('alpha');
    await expect(duplicate.getByText('beta row', {exact: true})).toBeVisible();
    await duplicateButton.click();
    await expect(duplicate).toHaveCount(0);
    await expect(original.getByText('beta row', {exact: true})).toHaveCount(0);
  }
  await expectHealthyPage(page, errors);
});

test('falls back to the last available log page when records are removed', async ({page}) => {
  const ws = await installMockWebSocket(page);
  await login(page);
  await page.goto('logs');
  const log = (body: string) => ({body, log_level: 6});

  ws.replyNext('GetLogs', {logs: [log('first log page')], total: 500});
  await page.getByRole('button', {name: /get records/i}).click();
  await expect(page.locator('.cpbx-paginator__page')).toHaveText('1 / 5');

  const releaseEmptyPage = ws.holdNext('GetLogs');
  ws.replyNext('GetLogs', {logs: [], total: 101});
  await page.getByRole('button', {name: 'Last page'}).click();
  await expect.poll(() => ws.received.filter(message => message.event === 'GetLogs').length).toBe(2);
  await expect(page.getByText('first log page')).toBeVisible();
  ws.replyNext('GetLogs', {logs: [log('new last log page')], total: 101});
  releaseEmptyPage();

  await expect(page.getByText('new last log page')).toBeVisible();
  await expect(page.locator('.cpbx-paginator__page')).toHaveText('2 / 2');
  expect(ws.received.filter(message => message.event === 'GetLogs')
    .map(message => (message.data?.['db_request'] as {offset: number}).offset)).toEqual([0, 4, 1]);
});

test('applies quick periods and removes individual readable filters', async ({page}) => {
  await page.clock.setFixedTime(new Date('2026-01-05T18:00:00Z'));
  const ws = await installMockWebSocket(page);
  await login(page);
  await page.goto('logs');

  const message = page.getByRole('searchbox', {name: 'Log message'});
  await message.fill('timeout_50%');
  await page.getByRole('button', {name: 'Last hour', exact: true}).click();
  const chips = page.locator('.record-query-filters');
  await expect(chips).toContainText(/Log message\s+contains\s+timeout_50%/);
  const lastRequest = () => ws.received.filter(item => item.event === 'GetLogs').at(-1)?.data?.['db_request'];
  expect(lastRequest()).toMatchObject({filters: [
    {field: 'created', operand: '>=', field_value: '2026-01-05T17:00:00.000Z'},
    {field: 'created', operand: '<', field_value: '2026-01-05T18:00:00.000Z'},
    {field: 'body', operand: 'LIKE', field_value: '%timeout\\_50\\%%'},
  ]});

  await chips.getByRole('button', {name: 'Remove filter Last hour'}).click();
  await expect(chips).not.toContainText('Last hour');
  expect(lastRequest()).toMatchObject({filters: [{field: 'body', operand: 'LIKE'}]});

  await page.getByRole('button', {name: 'Today', exact: true}).click();
  await expect(chips).toContainText('Today');
  await chips.getByRole('button', {name: 'Remove filter Log message'}).click();
  await expect(message).toHaveValue('');
  await expect(chips).not.toContainText('Log message');
  expect(lastRequest()).toMatchObject({filters: [
    {field: 'created', operand: '>='},
    {field: 'created', operand: '<'},
  ]});
});

test('opens an exact SIP diagram and carries context between all three record pages', async ({page}) => {
  const errors = collectBrowserErrors(page);
  const ws = await installMockWebSocket(page);
  await login(page);
  await page.goto('cdr');

  const instant = '2026-01-05T18:05:00Z';
  const callId = 'linked-call@example.test';
  ws.replyNext('[CDR] Get', {cdr: [{sip_call_id: callId, start_stamp: instant, caller_id_number: '1200'}], total: 1});
  await page.getByRole('button', {name: /get records/i}).click();
  await page.locator('app-cdr tbody summary').click();
  ws.replyNext('GetHEP', {heps: [{sip_call_id: callId, record_timestamp: instant, sip_from_user: '1200'}], total: 1});
  ws.replyNext('GetHEPDetails', {hep_details: [{
    hep_src_ip: '192.0.2.1', hep_src_port: 5060, hep_dst_ip: '192.0.2.2', hep_dst_port: 5060,
    sip_first_method: 'INVITE', sip_cseq_method: 'INVITE', hep_payload: 'INVITE',
  }]});
  await page.getByRole('link', {name: 'Open SIP diagram'}).click();
  await expect(page).toHaveURL(/\/cweb\/hep$/);
  await expect(page.getByRole('tab', {name: 'Details'})).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('192.0.2.2:5060')).toBeVisible();
  expect(ws.received.find(message => message.event === 'GetHEPDetails')?.data?.['values']).toEqual([callId]);

  await page.getByRole('tab', {name: 'Search'}).click();
  await page.locator('app-hep tbody summary').click();
  const channelId = 'a77c1e80-fcb9-40ac-9efe-bbc777f657c0';
  ws.replyNext('GetLogs', {logs: [{
    body: 'Related log', log_level: 6, user_data: channelId, record_timestamp: instant,
  }], total: 1});
  await page.locator('app-hep tbody').getByRole('link', {name: 'Logs'}).click();
  await expect(page).toHaveURL(/\/cweb\/logs$/);
  await expect(page.getByRole('searchbox', {name: 'Log message'})).toHaveValue(callId);
  await expect(page.locator('.record-query-filters')).toContainText(callId);
  expect(ws.received.find(message => message.event === 'GetLogs')?.data?.['db_request']).toMatchObject({
    filters: [
      {field: 'created', operand: '>=', field_value: '2026-01-05T18:03:00.000Z'},
      {field: 'created', operand: '<', field_value: '2026-01-05T18:07:00.000Z'},
      {field: 'body', operand: 'LIKE', field_value: '%' + callId + '%'},
    ],
  });
  await page.locator('app-logs .record-links summary').click();
  await page.locator('app-logs .record-links').getByRole('link', {name: 'CDR'}).click();
  await expect(page).toHaveURL(/\/cweb\/cdr$/);
  await expect(page.locator('.record-query-filters')).toContainText(channelId);
  expect(ws.received.filter(message => message.event === '[CDR] Get').at(-1)?.data?.['db_request']).toMatchObject({
    filters: [
      {field: 'start_stamp', operand: '>=', field_value: '2026-01-05T18:03:00.000Z'},
      {field: 'start_stamp', operand: '<', field_value: '2026-01-05T18:07:00.000Z'},
      {field: 'uuid', operand: '=', field_value: channelId},
    ],
  });
  await expectHealthyPage(page, errors);
});

test('searches SIP records by time and number when CDR has no SIP Call-ID', async ({page}) => {
  const ws = await installMockWebSocket(page);
  await login(page);
  await page.goto('cdr');
  ws.replyNext('[CDR] Get', {
    cdr: [{caller_id_number: '1200', start_stamp: '2026-01-05T18:05:00Z', end_stamp: '2026-01-05T18:06:00Z'}],
    total: 1,
  });
  await page.getByRole('button', {name: /get records/i}).click();
  await page.locator('app-cdr tbody summary').click();
  await page.locator('app-cdr tbody').getByRole('link', {name: 'HEP'}).click();
  await expect(page.getByRole('tab', {name: 'Search'})).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('searchbox', {name: 'Caller number'})).toHaveValue('1200');
  await expect(page.locator('.record-query-filters')).toContainText('1200');
  expect(ws.received.find(message => message.event === 'GetHEP')?.data?.['db_request']).toMatchObject({
    filters: [
      {field: 'hep_timestamp', operand: '>=', field_value: '2026-01-05T18:03:00.000Z'},
      {field: 'hep_timestamp', operand: '<', field_value: '2026-01-05T18:08:00.000Z'},
      {field: 'sip_from_user', operand: '=', field_value: '1200'},
    ],
  });
  expect(ws.received.some(message => message.event === 'GetHEPDetails')).toBe(false);
});

test('fits a duplicate record view on a narrow screen', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  await installMockWebSocket(page);
  await login(page);
  await page.goto('logs');

  await page.getByLabel('Open user menu').click();
  await page.getByRole('menuitem', {name: 'Duplicate view'}).click();
  const duplicate = page.locator('app-logs.over-component');
  await expect(duplicate.getByRole('button', {name: /get records/i})).toBeVisible();
  const bounds = (await duplicate.boundingBox())!;
  expect(bounds.width).toBeGreaterThan(350);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
});

test('retries HEP details for the selected call after an error', async ({page}) => {
  const errors = collectBrowserErrors(page);
  const ws = await installMockWebSocket(page);
  await login(page);
  await page.goto('hep');

  ws.replyNext('GetHEP', {heps: [{sip_call_id: 'call-to-inspect', total: 1}]});
  await page.getByRole('button', {name: /get records/i}).click();
  await page.getByRole('checkbox', {name: 'call-to-inspect'}).check();
  ws.failNext('GetHEPDetails', 'detail request failed');
  await page.getByRole('tab', {name: 'Details'}).click();
  await expect(page.getByText('Could not load records.')).toBeVisible();
  await expect(page.getByRole('button', {name: 'Export PNG'})).toBeDisabled();

  ws.replyNext('GetHEPDetails', {hep_details: [{
    hep_src_ip: '192.0.2.1', hep_src_port: 5060, hep_dst_ip: '192.0.2.2', hep_dst_port: 5060,
    sip_first_method: 'INVITE', sip_cseq_method: 'INVITE', hep_payload: 'INVITE',
  }]});
  await page.getByRole('button', {name: 'Retry', exact: true}).click();
  await expect(page.getByText('192.0.2.1:5060')).toBeVisible();
  await expect(page.getByText('192.0.2.2:5060')).toBeVisible();
  await expect(page.getByRole('button', {name: 'Export PNG'})).toBeEnabled();
  expect(ws.received.filter(message => message.event === 'GetHEPDetails').map(message => message.data?.['values']))
    .toEqual([['call-to-inspect'], ['call-to-inspect']]);
  await expectHealthyPage(page, errors);
});

test('finds an extension inside a collapsed context and retains an action after a failed save', async ({page}) => {
  const errors = collectBrowserErrors(page);
  const action = {id: 248, position: 1, application: 'answer', data: '', inline: false, enabled: true};
  const details = (data: string) => ({id: 3, affected_id: 88, dialplan_details: {114: {
    actions: [{...action, data}], antiactions: [], regexes: [],
  }}});
  const ws = await installMockWebSocket(page, {
    '[Dialplan][Get] Contexts': {dialplan_contexts: {3: {id: 3, name: 'default', enabled: true}}},
    '[Dialplan][Get] Extensions': {id: 3, dialplan_extensions: [
      {id: 88, name: 'Inbound route', enabled: true, position: 1},
      {id: 89, name: 'Outbound route', enabled: true, position: 2},
    ]},
    '[Dialplan][Get] Conditions': {id: 3, dialplan_conditions: {88: [
      {id: 114, enabled: true, position: 1, field: 'destination_number', expression: '^1000$'},
    ]}},
    '[Dialplan][Get] Extension details': details(''),
  });
  await login(page);
  await page.getByText('Dialplan', {exact: true}).click();
  await page.getByRole('link', {name: 'Contexts', exact: true}).click();
  const search = page.getByRole('searchbox', {name: 'Search contexts and extensions'});
  await search.fill('inbound');
  await expect(page.getByRole('button', {name: /^default/})).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('button', {name: /^Outbound route/})).toBeHidden();
  await page.getByRole('button', {name: /^Inbound route/}).click();
  await page.getByRole('button', {name: /field=destination_number/}).click();

  const row = page.locator('app-dialplan-application-row').first();
  const data = row.getByRole('textbox', {name: 'Data'});
  const text = 'first line\nsecond line';
  await data.fill(text);
  await search.fill('missing');
  await expect(page.getByText('No matches found.')).toBeVisible();
  await search.fill('inbound');
  await expect(data).toHaveValue(text);

  const save = row.getByRole('button', {name: 'Save', exact: true});
  ws.failNext('[Dialplan][Update] Action', 'dialplan write rejected');
  await save.click();
  await expect(row.getByText('Could not save. You can try again.')).toBeVisible();
  await expect(data).toHaveValue(text);

  const cdrLink = page.getByRole('link', {name: 'CDR', exact: true});
  await cdrLink.click();
  const confirm = page.getByRole('alertdialog');
  await expect(confirm.getByRole('heading', {name: 'Unsaved changes'})).toBeVisible();
  await confirm.getByRole('button', {name: 'Cancel'}).click();
  await expect(confirm).toBeHidden();
  await expect(cdrLink).toBeFocused();
  await expect(data).toHaveValue(text);

  const finishSave = ws.holdNext('[Dialplan][Update] Action');
  ws.replyNext('[Dialplan][Update] Action', details(text));
  await data.focus();
  await page.keyboard.press('Control+Enter');
  await expect(row.getByRole('status')).toHaveText('Saving…');
  await cdrLink.click();
  await expect(confirm.getByRole('heading', {name: 'Saving…'})).toBeVisible();
  await expect(confirm.getByRole('button', {name: 'Discard changes'})).toHaveCount(0);
  await confirm.getByRole('button', {name: 'Stay on this page'}).click();
  await expect(page).toHaveURL(/\/cweb\/dialplan\/contexts$/);
  finishSave();
  await expect(row.getByRole('status')).toHaveText('Changes saved successfully.');
  expect(ws.received.filter(message => message.event === '[Dialplan][Update] Action').at(-1)?.data?.['action'])
    .toMatchObject({application: 'answer', data: text});

  ws.replyNext('[Dialplan][Update] Action', details(''));
  await data.fill('');
  await save.click();
  await expect(row.getByRole('status')).toHaveText('Changes saved successfully.');
  expect(ws.received.filter(message => message.event === '[Dialplan][Update] Action').at(-1)?.data?.['action'])
    .toMatchObject({application: 'answer', data: ''});

  await cdrLink.click();
  await expect(page).toHaveURL(/\/cweb\/cdr$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/cweb\/dialplan\/contexts$/);
  await expect(search).toHaveValue('inbound');
  await expect(data).toBeVisible();
  await expect(page.getByRole('navigation', {name: 'Pagination'})).toHaveCount(0);
  await expectHealthyPage(page, errors);
});

test('imports a named dialplan XML file and asks for a context for pasted extensions', async ({page}) => {
  const errors = collectBrowserErrors(page);
  const ws = await installMockWebSocket(page, {
    '[Dialplan][Get] Contexts': {dialplan_contexts: {3: {id: 3, name: 'office', enabled: true}}},
  });
  await login(page);
  await page.goto('dialplan/contexts');
  await page.getByRole('tab', {name: 'Import from XML'}).click();

  const form = page.locator('app-dialplan-xml-import');
  const xml = form.getByRole('textbox', {name: 'XML', exact: true});
  const submit = form.getByRole('button', {name: 'Import', exact: true});
  const target = form.getByRole('combobox', {name: 'Target context'});
  const operation = '[Dialplan][Import] XML';
  const full = '<include><context name="sales"><extension name="inbound"/></context></include>';
  const contexts = {3: {id: 3, name: 'office', enabled: true}, 4: {id: 4, name: 'sales', enabled: true}};
  await form.getByLabel('XML file').setInputFiles({
    name: 'large.xml', mimeType: 'application/xml', buffer: Buffer.alloc((1 << 20) + 1, ' '),
  });
  await expect(form.getByRole('status')).toContainText('XML is too large for a single import.');
  await expect(submit).toBeDisabled();
  await form.getByLabel('XML file').setInputFiles({
    name: 'dialplan.xml', mimeType: 'application/xml', buffer: Buffer.from(full),
  });
  await expect(xml).toHaveValue(full);
  await expect(target).toHaveCount(0);
  ws.replyNext(operation, {dialplan_contexts: contexts, total: 1});
  await submit.click();
  await expect(form.getByRole('status')).toContainText('Import completed successfully.');
  const firstRequest = ws.received.filter(message => message.event === operation)[0]?.data;
  expect(firstRequest?.['file']).toBe(full);
  expect(firstRequest).not.toHaveProperty('id');
  await page.getByRole('tab', {name: 'List', exact: true}).click();
  await expect(page.getByRole('button', {name: /^sales/})).toBeVisible();
  await page.getByRole('tab', {name: 'Import from XML'}).click();

  const fragment = '<extension name="reception"/><extension name="support"/>';
  await xml.fill(fragment);
  await expect(submit).toBeDisabled();
  await target.click();
  await page.getByRole('option', {name: 'office', exact: true}).click();
  ws.failNext(operation, 'duplicate extension reception');
  await submit.click();
  await expect(form.getByRole('status')).toContainText('duplicate extension reception');
  await expect(xml).toHaveValue(fragment);
  expect(ws.received.filter(message => message.event === operation).at(-1)?.data).toMatchObject({id: 3, file: fragment});

  ws.replyNext(operation, {dialplan_contexts: contexts, total: 2});
  await submit.click();
  await expect(form.getByRole('status')).toContainText('Import completed successfully.');
  await expect(xml).toHaveValue('');
  await expect(page.getByRole('button', {name: 'Import from FreeSWITCH'})).toBeVisible();
  await expectHealthyPage(page, errors);
});

test('switches to RTL and back through the language menu', async ({page}) => {
  const errors = collectBrowserErrors(page);
  await installMockWebSocket(page);
  await login(page);

  await page.locator('summary.locale-menu__trigger').click();
  await page.locator('.locale-menu__item').filter({hasText: 'AR'}).click();
  await expect.poll(() => page.locator('html').getAttribute('dir')).toBe('rtl');

  await page.locator('summary.locale-menu__trigger').click();
  await page.locator('.locale-menu__item').filter({hasText: 'EN'}).click();
  await expect.poll(() => page.locator('html').getAttribute('dir')).toBe('ltr');
  await expectHealthyPage(page, errors);
});
