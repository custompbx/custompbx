import {expect, test} from '@playwright/test';
import {collectBrowserErrors, expectHealthyPage, installMockWebSocket, login} from './fixtures';

const catalog = '[Directory][Get] Variable names';

test('chooses and saves variable names on domain and extension records', async ({page}) => {
  const errors = collectBrowserErrors(page);
  const domainVariable = {id: 11, parent: {id: 1}, name: 'hold_music', value: 'local_stream://moh', enabled: true};
  const ws = await installMockWebSocket(page, {
    [catalog]: {data: ['tenant_route']},
    GetDirectoryDomainDetails: {data: {variables: {11: domainVariable}, parameters: {}}},
  });
  await login(page);
  const variables = page.locator('app-key-value-pad').filter({has: page.locator('app-name-autocomplete')});
  for (const testCase of [
    {page: 'domains', entry: 'example.test', id: 1, name: 'tenant_route', event: 'AddDirectoryDomainVariable'},
    {page: 'users', entry: '1004', id: 5, name: 'toll_allow', event: 'AddDirectoryUserVariable'},
  ]) {
    await page.goto('directory/' + testCase.page);
    await page.getByText(testCase.entry, {exact: true}).click();
    await variables.getByRole('button', {name: '+ Add item', exact: true}).click();
    const draft = variables.locator('.kv-row--new');
    const name = draft.getByRole('combobox', {name: /^Name\b/});
    const value = draft.getByRole('textbox', {name: 'Value', exact: true});
    await name.fill(testCase.name.slice(0, 6));
    await page.getByRole('option', {name: testCase.name, exact: true}).click();
    await expect(name).toHaveValue(testCase.name);
    await value.fill('office');
    ws.replyNext(testCase.event, {
      data: {id: 31, parent: {id: testCase.id}, name: testCase.name, value: 'office', enabled: true},
    });
    await draft.getByRole('button', {name: 'Save', exact: true}).click();
    await expect(draft).toHaveCount(0);
    expect(ws.received.find(message => message.event === testCase.event)?.data).toMatchObject({
      id: testCase.id, name: testCase.name, value: 'office',
    });
  }
  const existing = variables.locator('.kv-row').first();
  const editableName = existing.getByRole('combobox', {name: 'Name', exact: true});
  await editableName.fill('operator_custom');
  await editableName.press('Escape');
  await expect(existing.getByRole('button', {name: 'Save'})).toBeEnabled();
  await expect(editableName).toHaveValue('operator_custom');
  await expectHealthyPage(page, errors);
});
