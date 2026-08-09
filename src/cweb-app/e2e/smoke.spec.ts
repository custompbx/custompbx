import {expect, test} from '@playwright/test';
import {collectBrowserErrors, expectHealthyPage, installMockWebSocket, login} from './fixtures';

test('authenticates, navigates, and logs out', async ({page}) => {
  const errors = collectBrowserErrors(page);
  await installMockWebSocket(page);
  await login(page);

  await expect(page.getByText('CustomPBX', {exact: true})).toBeVisible();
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
