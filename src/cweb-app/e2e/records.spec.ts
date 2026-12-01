import {expect, test} from '@playwright/test';
import {collectBrowserErrors, expectHealthyPage, installMockWebSocket, login} from './fixtures';

test('opens CDR details, recording and custom fields without losing the search', async ({page}) => {
  const errors = collectBrowserErrors(page);
  const ws = await installMockWebSocket(page);
  await login(page);
  await page.goto('cdr');
  const rows = [
    {uuid: 'uuid-first', start_stamp: '2026-01-05T18:03:00Z', caller_id_number: '1200', destination_number: '1800',
      duration: 104, hangup_cause: 'NORMAL_CLEARING', accountcode: 'billing-team',
      record_path: './cdr/records/sample.wav'},
    {uuid: 'uuid-second', start_stamp: '2026-01-05T18:02:00Z', caller_id_number: '1200', destination_number: '1801',
      duration: 0, hangup_cause: 'NO_ANSWER', accountcode: 'service-team', record_path: ''},
  ];
  ws.replyNext('GetWebSettings', {web_settings: {cdr_module: 'odbc_cdr', cdr_file_serve_column: 'record_path'}});
  ws.replyNext('[CDR] Get', {cdr: rows, total: rows.length});
  const caller = page.getByRole('searchbox', {name: 'Caller number'});
  await caller.fill('1200');
  await page.getByRole('button', {name: /get records/i}).click();
  await expect(page.getByText('1:44', {exact: true})).toBeVisible();
  await expect(page.getByRole('columnheader', {name: 'accountcode'})).toHaveCount(0);
  const all = page.getByRole('checkbox', {name: 'All columns'});
  await all.check();
  await expect(page.getByRole('columnheader', {name: 'accountcode'})).toBeVisible();
  await expect(page.getByText('billing-team', {exact: true})).toBeVisible();
  await all.uncheck();

  await page.getByRole('row').filter({hasText: 'uuid-first'}).getByRole('button', {name: 'Details', exact: true}).click();
  await expect(page.getByRole('heading', {name: 'Call details'})).toBeFocused();
  const details = page.locator('app-record-details');
  await expect(details.locator('audio')).toHaveAttribute('src', './cdr/records/sample.wav');
  await expect(details.getByText('billing-team', {exact: true})).toBeVisible();
  await page.getByRole('button', {name: 'Next record'}).click();
  await expect(details.locator('audio')).toHaveCount(0);
  await expect(details.getByText('service-team', {exact: true})).toBeVisible();

  await page.getByRole('tab', {name: 'Search'}).click();
  await expect(caller).toHaveValue('1200');
  await page.getByRole('tab', {name: 'Settings'}).click();
  await expect(page.locator('.cdr-settings-form')).toBeVisible();
  expect(ws.received.filter(message => message.event === '[CDR] Get')).toHaveLength(1);
  await expectHealthyPage(page, errors);
});

test('filters logs by level and channel and reads a long message on mobile', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  const errors = collectBrowserErrors(page);
  const ws = await installMockWebSocket(page);
  await login(page);
  await page.goto('logs');
  const channel = 'a77c1e80-fcb9-40ac-9efe-bbc777f657c0';
  const message = 'Timeout\nSIP response: ' + 'x'.repeat(500);
  const rows = [
    {created: '2026-01-05 18:03:00.000', log_level: 3, body: message, user_data: channel,
      log_file: 'sofia.c', log_line: 440, log_func: 'sofia_handle_error'},
    {created: '2026-01-05 18:02:00.000', log_level: 3, body: 'Timeout retry', user_data: channel},
  ];
  await page.getByRole('searchbox', {name: 'Channel ID'}).fill(channel);
  await page.getByRole('combobox', {name: 'Log level'}).selectOption({label: 'ERROR'});
  ws.replyNext('GetLogs', {logs: rows, total: rows.length});
  await page.getByRole('button', {name: /get records/i}).click();
  await expect(page.getByRole('row').filter({hasText: 'SIP response:'})).toBeVisible();
  expect(ws.received.find(entry => entry.event === 'GetLogs')?.data?.['db_request']).toMatchObject({
    filters: [{field: 'user_data', operand: '=', field_value: channel}, {field: 'log_level', operand: '=', field_value: '3'}],
  });
  await expectHealthyPage(page, errors);

  await page.getByRole('row').filter({hasText: 'SIP response:'}).getByRole('button', {name: 'Details'}).click();
  const inspector = page.locator('app-record-details');
  await expect(inspector.locator('pre')).toHaveText(message);
  await expect(inspector.getByText('sofia.c:440')).toBeVisible();
  await inspector.getByRole('checkbox', {name: 'Wrap lines'}).uncheck();
  expect(await inspector.locator('pre').evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true);
  await inspector.getByRole('button', {name: 'Copy', exact: true}).click();
  await expect(page.getByText('Copied!', {exact: true})).toBeVisible();
  await inspector.getByRole('button', {name: 'Next record'}).click();
  await expect(inspector.locator('pre')).toHaveText('Timeout retry');
  await expectHealthyPage(page, errors);
});
