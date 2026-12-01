import {expect, test} from '@playwright/test';
import {collectBrowserErrors, expectHealthyPage, installMockWebSocket, login} from './fixtures';

test('adds Dialplan extensions in one context and keeps only the rejected line', async ({page}, testInfo) => {
  const errors = collectBrowserErrors(page);
  const event = '[Dialplan][Add] Extension';
  const ws = await installMockWebSocket(page, {
    '[Dialplan][Get] Contexts': {dialplan_contexts: {3: {id: 3, name: 'office', enabled: true}}},
    [event]: {id: 3, dialplan_extensions: []},
  });
  const requests = () => ws.received.filter(message => message.event === event);
  await login(page);
  await page.goto('dialplan/contexts');
  const addTab = page.getByRole('tab', {name: 'Add', exact: true});
  await addTab.click();

  const form = page.locator('app-add-name-form').filter({has: page.getByRole('combobox', {name: 'Context', exact: true})});
  const context = form.getByRole('combobox', {name: 'Context', exact: true});
  await form.getByRole('button', {name: 'Paste a list'}).click();
  const names = form.getByRole('textbox', {name: 'Names'});
  await expect(names).toBeFocused();
  await names.fill('  reception\n\nexisting\nsupport');
  const addBatch = form.getByRole('button', {name: 'Add 3', exact: true});
  await expect(addBatch).toBeDisabled();
  await context.click();
  await page.getByRole('option', {name: 'office', exact: true}).click();

  const release = ws.holdNext(event);
  await addBatch.click();
  await expect(form.getByRole('status')).toContainText('0 of 3 added');
  await expect(names).toHaveAttribute('readonly', '');
  await expect.poll(() => requests().length).toBe(1);
  ws.replyNext(event, {error: 'Extension already exists', error_code: 'conflict'});
  await page.getByRole('tab', {name: 'List', exact: true}).click();
  release();
  await expect.poll(() => requests().length).toBe(3);
  await addTab.click();
  await expect(form.getByRole('status')).toContainText('Added 2 of 3');
  await expect(form.getByRole('status')).toContainText('Extension already exists');
  await expect(names).toHaveValue('existing');
  await expect(context).toContainText('office');

  await names.fill('billing');
  await form.getByRole('button', {name: 'Add 1', exact: true}).click();
  await expect(form.getByRole('status')).toHaveText('Added: billing');
  await expect(names).toHaveValue('');
  await expect(names).toBeFocused();
  expect(requests().map(({data}) => ({name: data?.['name'], id: data?.['id']}))).toEqual([
    {name: 'reception', id: 3}, {name: 'existing', id: 3}, {name: 'support', id: 3}, {name: 'billing', id: 3},
  ]);
  await expect(addTab).toHaveAttribute('aria-selected', 'true');
  await expectHealthyPage(page, errors);
  await testInfo.attach('Dialplan creation', {body: await page.screenshot(), contentType: 'image/png'});
  await form.getByRole('button', {name: 'View list'}).click();
  await expect(page.getByRole('tab', {name: 'List', exact: true})).toHaveAttribute('aria-selected', 'true');
});

test('keeps the Distributor form active after a failure and repeated keyboard submission', async ({page}) => {
  const errors = collectBrowserErrors(page);
  const event = 'AddDistributorList';
  const ws = await installMockWebSocket(page);
  await login(page);
  await page.goto('configuration/distributor');
  const addTab = page.getByRole('tab', {name: 'Add', exact: true});
  await addTab.click();
  const form = page.locator('app-add-name-form');
  const name = form.getByRole('textbox', {name: 'Name', exact: true});
  const status = form.getByRole('status');
  await name.fill('support');
  ws.failNext(event, 'List cannot be created');
  await name.press('Enter');
  await expect(status).toContainText('List cannot be created');
  await expect(name).toHaveValue('support');
  await expect(addTab).toHaveAttribute('aria-selected', 'true');

  await name.press('Enter');
  await expect(status).toHaveText('Added: support');
  await expect(name).toHaveValue('');
  await expect(name).toBeFocused();
  await page.keyboard.type('sales');
  await page.keyboard.press('Enter');
  await expect(status).toHaveText('Added: sales');
  await expect(addTab).toHaveAttribute('aria-selected', 'true');
  expect(ws.received.filter(message => message.event === event).map(message => message.data?.['name']))
    .toEqual(['support', 'support', 'sales']);
  await expectHealthyPage(page, errors);
});

test('reports the actual number of Directory users created and preserves the domain', async ({page}, testInfo) => {
  const errors = collectBrowserErrors(page);
  const ws = await installMockWebSocket(page);
  await login(page);
  await page.goto('directory/users');
  const addTab = page.getByRole('tab', {name: 'Add', exact: true});
  await addTab.click();

  const form = page.locator('app-add-name-form').filter({has: page.getByRole('combobox', {name: 'Domain', exact: true})});
  const name = form.getByRole('textbox', {name: 'New user name'});
  const bulk = form.getByRole('spinbutton', {name: 'Numbered users'});
  const domain = form.getByRole('combobox', {name: 'Domain', exact: true});
  await domain.click();
  await page.getByRole('option', {name: 'example.test', exact: true}).click();
  await bulk.fill('3');
  await name.fill('2000');
  ws.replyNext('AddDirectoryUser', {total: 2, data: {}});
  await form.getByRole('button', {name: 'Add 3', exact: true}).click();
  await expect(form.getByRole('status')).toHaveText('Added 2 of 3');
  await expect(name).toHaveValue('2000');
  await expect(bulk).toHaveValue('3');
  expect(ws.received.find(message => message.event === 'AddDirectoryUser')?.data).toMatchObject({
    id: 1, name: '2000', bulk: 3,
  });

  await page.setViewportSize({width: 390, height: 844});
  const navigation = page.getByRole('button', {name: 'Toggle navigation', exact: true});
  if (await navigation.getAttribute('aria-expanded') === 'true') await navigation.click();
  await form.getByRole('button', {name: 'Paste a list'}).click();
  const names = form.getByRole('textbox', {name: 'Names'});
  await names.fill('3000');
  await form.getByRole('button', {name: 'Add 1', exact: true}).click();
  await expect(form.getByRole('status')).toHaveText('Added: 3000');
  expect(ws.received.filter(message => message.event === 'AddDirectoryUser').at(-1)?.data).toMatchObject({
    id: 1, name: '3000', bulk: 1,
  });
  await expect(addTab).toHaveAttribute('aria-selected', 'true');
  await expectHealthyPage(page, errors);
  await testInfo.attach('Directory creation on mobile', {body: await page.screenshot(), contentType: 'image/png'});
});
