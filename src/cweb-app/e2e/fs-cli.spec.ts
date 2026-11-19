import {expect, test} from '@playwright/test';
import {collectBrowserErrors, expectHealthyPage, installMockWebSocket, login} from './fixtures';

const catalog = '[FSCLI][Get] Commands';
const run = 'SendFSCLICommand';

test('completes FreeSWITCH commands and keeps their arguments editable', async ({page}) => {
  const errors = collectBrowserErrors(page);
  const ws = await installMockWebSocket(page, {
    [catalog]: {data: [
      {name: 'show', module: 'mod_commands', description: 'List runtime data', syntax: '<subject> [as json]'},
      {name: 'status', module: 'mod_commands', description: 'Show switch status'},
    ]},
    [run]: {response: '0 total.'},
  });
  await login(page);
  await page.getByRole('link', {name: 'FS_CLI', exact: true}).click();
  const input = page.getByRole('combobox', {name: 'Command', exact: true});
  await input.fill('sho');
  const show = page.getByRole('option', {name: /^show\b/});
  await expect(show).toContainText('List runtime data');
  await expect(show).toContainText('<subject> [as json]');
  await input.press('ArrowDown');
  await expect(show).toHaveAttribute('aria-selected', 'true');
  await input.press('Enter');
  await expect(input).toHaveValue('show');
  await expect(input).toHaveAccessibleDescription(/<subject> \[as json\]/);
  expect(ws.received.filter(message => message.event === run)).toHaveLength(0);

  await input.fill('show channels');
  await expect(input).toHaveAttribute('aria-expanded', 'false');
  await input.press('ArrowDown');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await input.press('Enter');
  await expect(page.getByRole('region', {name: 'Command output'})).toHaveText('0 total.');
  expect(ws.received.filter(message => message.event === run).map(message => message.data?.['name'])).toEqual(['show channels']);
  await expectHealthyPage(page, errors);
});

test('keeps manual FS_CLI entry and long output usable without the catalog', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  const errors = collectBrowserErrors(page);
  const output = 'name,description,' + 'd'.repeat(300);
  const ws = await installMockWebSocket(page, {
    [catalog]: {error: 'ESL unavailable', error_code: 'dependency_unavailable'},
    [run]: {response: output},
  });
  await login(page);
  await page.goto('fs-cli');
  const input = page.getByRole('combobox', {name: 'Command', exact: true});
  await input.click();
  await expect(page.getByText('The FreeSWITCH command list is unavailable.')).toBeVisible();
  await input.fill('custom_inspect tenant');
  await page.getByRole('button', {name: 'Run command', exact: true}).click();
  await expect(page.getByRole('region', {name: 'Command output'})).toHaveText(output);
  expect(ws.received.find(message => message.event === run)?.data?.['name']).toBe('custom_inspect tenant');
  await expectHealthyPage(page, errors);
});
