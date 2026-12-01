import {expect, test} from '@playwright/test';
import {collectBrowserErrors, expectHealthyPage, installMockWebSocket, login} from './fixtures';

const request = 'INVITE sip:1800@example.test SIP/2.0\r\nCall-ID: first@example.test\r\n\r\n';
const response = 'SIP/2.0 486 Busy Here\r\nCall-ID: first@example.test\r\n\r\n';
const rows = [
  {sip_call_id: 'first@example.test', sip_first_method: 'INVITE', sip_from_user: '1200', sip_uri_user: '1800',
    hep_timestamp: '2026-01-05 18:05:00.000', hep_node_id: 11},
  {sip_call_id: 'second-' + 'x'.repeat(160) + '@example.test', sip_first_method: 'BYE', sip_from_user: '1200',
    sip_uri_user: '1800', hep_timestamp: '2026-01-05 18:06:00.000'},
];
const packets = [
  {hep_src_ip: '192.0.2.1', hep_src_port: 5060, hep_dst_ip: '192.0.2.2', hep_dst_port: 5060,
    hep_timestamp: '2026-01-05 18:05:00.000', sip_first_method: 'INVITE', sip_cseq_method: 'INVITE', hep_payload: request},
  {hep_src_ip: '192.0.2.2', hep_src_port: 5060, hep_dst_ip: '192.0.2.1', hep_dst_port: 5060,
    hep_timestamp: '2026-01-05 18:05:00.200', sip_first_method: '486', sip_cseq_method: 'INVITE', hep_payload: response},
];

test('finds SIP records by number and inspects or exports a diagram directly from a row', async ({page}) => {
  const errors = collectBrowserErrors(page);
  const ws = await installMockWebSocket(page);
  await login(page);
  await page.goto('hep');

  await page.getByRole('searchbox', {name: 'Caller number'}).fill('1200');
  await page.getByRole('searchbox', {name: 'Destination number'}).fill('1800');
  ws.replyNext('GetHEP', {heps: rows, total: rows.length});
  await page.getByRole('button', {name: /get records/i}).click();
  await expect(page.getByText(rows[0].sip_call_id, {exact: true})).toBeVisible();
  expect(ws.received.find(message => message.event === 'GetHEP')?.data?.['db_request']).toMatchObject({
    filters: [
      {field: 'sip_from_user', operand: '=', field_value: '1200'},
      {field: 'sip_uri_user', operand: '=', field_value: '1800'},
    ],
  });
  await expect(page.getByRole('columnheader', {name: 'hep_node_id'})).toHaveCount(0);
  await page.getByRole('checkbox', {name: 'All columns'}).check();
  await expect(page.getByRole('columnheader', {name: 'hep_node_id'})).toBeVisible();
  await page.getByRole('checkbox', {name: 'All columns'}).uncheck();

  ws.replyNext('GetHEPDetails', {hep_details: packets});
  const row = page.getByRole('row').filter({hasText: rows[0].sip_call_id});
  await row.getByRole('button', {name: 'Open SIP diagram'}).click();
  await expect(page.getByRole('heading', {name: 'SIP diagram'})).toBeFocused();
  const payload = page.locator('.hep-message-payload');
  await expect(payload).toContainText('INVITE sip:1800@example.test');
  const reply = page.getByRole('button', {name: /^2\. 486/});
  await reply.focus();
  await reply.press('Enter');
  await expect(reply).toHaveAttribute('aria-pressed', 'true');
  await expect(payload).toContainText('486 Busy Here');
  await page.getByRole('button', {name: 'Previous message'}).click();
  await expect(payload).toContainText('INVITE sip:1800@example.test');
  await page.getByRole('button', {name: 'Copy', exact: true}).click();
  await expect(page.getByText('Copied!', {exact: true})).toBeVisible();

  const textDownload = page.waitForEvent('download');
  await page.getByRole('button', {name: 'Export TXT'}).click();
  expect(await (await textDownload).failure()).toBeNull();
  const pngDownload = page.waitForEvent('download');
  await page.getByRole('button', {name: 'Export PNG'}).click();
  expect(await (await pngDownload).failure()).toBeNull();

  await page.getByRole('tab', {name: 'Search'}).click();
  await page.getByRole('tab', {name: 'Details'}).click();
  await expect(payload).toContainText('INVITE sip:1800@example.test');
  expect(ws.received.filter(message => message.event === 'GetHEPDetails').map(message => message.data?.['values']))
    .toEqual([[rows[0].sip_call_id]]);
  await expectHealthyPage(page, errors);
});

test('applies an edited packet filter and sorting from the advanced controls', async ({page}) => {
  const ws = await installMockWebSocket(page);
  await login(page);
  await page.goto('hep');
  const advanced = page.locator('.hep-advanced');
  await advanced.locator('summary').click();
  await advanced.getByRole('combobox', {name: 'Field', exact: true}).selectOption({label: 'hep_node_id'});
  await advanced.getByRole('combobox', {name: 'Operand', exact: true}).selectOption({label: '='});
  await advanced.getByLabel('Value', {exact: true}).fill('11');
  await advanced.getByRole('button', {name: 'Add filter'}).click();
  await advanced.locator('summary').click();
  await page.getByRole('button', {name: 'hep_node_id = 11', exact: true}).click();
  await advanced.getByLabel('Value', {exact: true}).fill('12');
  await advanced.getByRole('button', {name: 'Save', exact: true}).click();
  await advanced.getByRole('combobox', {name: 'Sort field', exact: true}).selectOption({label: 'hep_timestamp'});
  await advanced.getByRole('checkbox', {name: 'Descending'}).check();
  await advanced.getByRole('button', {name: 'Add sorting'}).click();

  ws.replyNext('GetHEP', {heps: [], total: 0});
  await page.getByRole('button', {name: /get records/i}).click();
  await expect(page.getByText('No records found', {exact: true})).toBeVisible();
  expect(ws.received.find(message => message.event === 'GetHEP')?.data?.['db_request']).toMatchObject({
    filters: [{field: 'hep_node_id', operand: '=', field_value: '12'}],
    order: {fields: ['hep_timestamp'], desc: true},
  });
});

test('keeps multi-call selection and long SIP values usable on a narrow screen', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  const errors = collectBrowserErrors(page);
  const ws = await installMockWebSocket(page);
  await login(page);
  await page.goto('hep');
  ws.replyNext('GetHEP', {heps: rows, total: rows.length});
  await page.getByRole('button', {name: /get records/i}).click();
  await page.getByRole('checkbox', {name: rows[0].sip_call_id}).check();
  await page.getByRole('checkbox', {name: rows[1].sip_call_id}).check();
  await expect(page.getByText('Selected Call-IDs: 2')).toBeVisible();
  await expectHealthyPage(page, errors);

  ws.replyNext('GetHEPDetails', {hep_details: [
    ...packets,
    {...packets[1], hep_src_ip: '2001:db8::1', hep_dst_ip: '2001:db8::1', sip_first_method: 'BYE',
      hep_payload: 'Call-ID: ' + rows[1].sip_call_id},
  ]});
  await page.getByRole('button', {name: 'Open selected in diagram'}).click();
  await expect(page.getByRole('button', {name: 'Next message'})).toBeEnabled();
  await page.getByRole('button', {name: 'Next message'}).click();
  await page.getByRole('button', {name: 'Next message'}).click();
  await expect(page.locator('.hep-message-payload')).toContainText(rows[1].sip_call_id);
  await expect(page.getByRole('button', {name: /^3\. BYE, \[2001:db8::1\]:5060/})).toHaveAttribute('aria-pressed', 'true');
  expect(ws.received.find(message => message.event === 'GetHEPDetails')?.data?.['values'])
    .toEqual(rows.map(row => row.sip_call_id));
  await expectHealthyPage(page, errors);
});
