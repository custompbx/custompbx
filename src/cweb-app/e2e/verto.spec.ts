import {expect, test} from '@playwright/test';
import {installMockWebSocket, login} from './fixtures';

const getVerto = '[Config][Verto][Get]';
const getParams = '[Config][Verto][Profile][Parameters][Get]';
const updateParam = '[Config][Verto][Profile][Update]';
const addParam = '[Config][Verto][Profile][Param][Add]';

test('validates Verto bind-local rows by name and secure in the profile editor', async ({page}) => {
  const profile = {id: 4, name: 'internal', enabled: true};
  const plain = {id: 11, name: 'bind-local', enabled: true, value: '127.0.0.1:8081', secure: 'false', parent: profile};
  const secure = {...plain, id: 12, value: '127.0.0.1:8082', secure: 'true'};
  const ws = await installMockWebSocket(page, {
    [getVerto]: {data: {settings: {}, profiles: {4: profile}}},
    [getParams]: {data: {11: plain, 12: secure}},
  });
  await login(page);
  await page.goto('configuration/verto');
  await page.getByRole('button', {name: /^internal\b/}).click();
  const editor = page.locator('app-verto app-key-value-pad-position');
  const savedRows = editor.locator('.kv-row:not(.kv-row--new)');
  await expect(savedRows).toHaveCount(2);
  await expect(editor.locator('.kv-error')).toHaveCount(0);

  const row = savedRows.first();
  await expect(row.getByRole('textbox', {name: 'Value', exact: true})).toHaveValue(plain.value);
  const transport = row.getByRole('combobox', {name: 'secure', exact: true});
  const save = row.getByRole('button', {name: 'Save', exact: true});
  await transport.selectOption('true');
  await expect(row.locator('.kv-error')).toHaveText('Another item already uses this name and secure value.');
  await expect(save).toBeDisabled();
  await transport.selectOption('');
  await expect(row.locator('.kv-error')).toHaveCount(0);
  ws.replyNext(updateParam, {data: {...plain, secure: ''}});
  await save.click();
  await expect.poll(() => ws.received.find(message => message.event === updateParam)?.data?.['param'])
    .toMatchObject({id: 11, name: 'bind-local', secure: ''});
  await expect(row.locator('select')).toHaveValue('');
  await expect(save).toHaveCount(0);
  await expect(page.locator('app-toast-container .toast--success')).toHaveText(/Changes saved successfully/);

  await editor.getByRole('button', {name: '+ Add item', exact: true}).click();
  const draft = editor.locator('.kv-row--new');
  await draft.getByRole('textbox', {name: /^Name/}).fill('bind-local');
  await draft.getByRole('textbox', {name: 'Value', exact: true}).fill('127.0.0.1:8083');
  const draftTransport = draft.getByRole('combobox', {name: 'secure', exact: true});
  await draftTransport.selectOption('true');
  await expect(draft.getByRole('button', {name: 'Save', exact: true})).toBeDisabled();
  await draftTransport.selectOption('false');
  await expect(draft.locator('.kv-error')).toHaveCount(0);
  ws.replyNext(addParam, {data: {...plain, id: 13, value: '127.0.0.1:8083'}});
  await draft.getByRole('button', {name: 'Save', exact: true}).click();
  await expect(savedRows).toHaveCount(3);
  expect(ws.received.find(message => message.event === addParam)?.data?.['param'])
    .toMatchObject({name: 'bind-local', secure: 'false', value: '127.0.0.1:8083'});
});
