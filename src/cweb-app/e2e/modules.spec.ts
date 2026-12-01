import {expect, test} from '@playwright/test';
import {collectBrowserErrors, expectHealthyPage, installMockWebSocket, login} from './fixtures';

const getModules = '[Config][Get] Modules';
const createConfig = '[Config][From scratch] Module';
const importConfig = '[Config][Import] Module';
const importAll = '[Config][Import] All Modules';
const importXml = 'ImportXMLModuleConfig';
const availableModules = '[Config][Get] Available modules';

test('adds selected module configurations and leaves rejected configurations selected', async ({page}) => {
  const errors = collectBrowserErrors(page);
  const ws = await installMockWebSocket(page, {[getModules]: {modules: {sofia: null, verto: null}}});
  await login(page);
  await page.goto('configuration/modules');
  const row = (name: string) => page.locator('.module-row').filter({has: page.getByRole('button', {name, exact: true})});
  await row('sofia').getByRole('button', {name: 'Add configurations'}).click();
  const addTab = page.getByRole('tab', {name: 'Add configurations'});
  await expect(addTab).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('checkbox', {name: 'sofia', exact: true})).toBeChecked();

  const search = page.getByRole('searchbox', {name: 'Search modules'});
  await search.fill('mod_verto');
  await page.getByRole('button', {name: 'Select visible'}).click();
  await expect(page.getByText('2 selected', {exact: true})).toBeVisible();
  await search.clear();

  const released = ws.holdNext(createConfig);
  const sofia = {id: 7, name: 'sofia.conf', enabled: true};
  ws.replyNext(createConfig, {modules: {sofia, verto: null}});
  await page.getByRole('button', {name: 'Create empty configurations'}).click();
  await expect(page.getByText('0 of 2 added')).toBeVisible();
  await expect.poll(() => ws.received.filter(message => message.event === createConfig).length).toBe(1);
  ws.replyNext(createConfig, {error: 'Verto configuration already exists', error_code: 'conflict'});
  released();
  await expect(page.getByText('Added 1 of 2')).toBeVisible();
  await expect(page.getByText(/Verto configuration already exists/)).toBeVisible();
  await expect(page.getByRole('checkbox', {name: 'sofia', exact: true})).toBeDisabled();
  await expect(page.getByRole('checkbox', {name: 'verto', exact: true})).toBeChecked();
  await expect(addTab).toHaveAttribute('aria-selected', 'true');
  expect(ws.received.filter(message => message.event === createConfig).map(message => message.data?.['name']))
    .toEqual(['sofia', 'verto']);

  ws.replyNext(importConfig, {modules: {sofia, verto: {id: 8, name: 'verto.conf', enabled: true}}});
  await page.getByRole('button', {name: 'Import from FreeSWITCH', exact: true}).click();
  await expect(page.getByText('Imported 1 of 1')).toBeVisible();
  expect(ws.received.find(message => message.event === importConfig)?.data?.['name']).toBe('verto');
  await page.getByRole('button', {name: 'View list'}).click();
  await expect(row('verto').getByText('No configuration')).toHaveCount(0);
  await expectHealthyPage(page, errors);
});

test('reports partial XML and FreeSWITCH imports without losing the XML document', async ({page}) => {
  const errors = collectBrowserErrors(page);
  const ws = await installMockWebSocket(page);
  await login(page);
  await page.goto('configuration/modules');
  await page.setViewportSize({width: 390, height: 844});
  const navigation = page.getByRole('button', {name: 'Toggle navigation', exact: true});
  if (await navigation.getAttribute('aria-expanded') === 'true') await navigation.click();
  const xmlTab = page.getByRole('tab', {name: 'Import from XML'});
  await xmlTab.click();
  const form = page.locator('form.module-workflow--xml');
  const xml = form.getByRole('textbox');
  const importButton = form.getByRole('button', {name: 'Import', exact: true});
  const config = '<configuration name="acl.conf"><network-lists /></configuration>';
  await expect(importButton).toBeDisabled();
  await form.getByLabel('XML file').setInputFiles({name: 'acl.xml', mimeType: 'text/xml', buffer: Buffer.from(config)});
  await expect(xml).toHaveValue(config);
  ws.replyNext(importXml, {error: 'A second configuration was rejected', error_code: 'invalid_request', total: 1,
    modules: {acl: {id: 1, name: 'acl.conf', enabled: true}}});
  await importButton.click();
  await expect(form.getByRole('status')).toContainText('Configurations imported: 1');
  await expect(form.getByRole('status')).toContainText('A second configuration was rejected');
  await expect(xml).toHaveValue(config);
  expect(ws.received.find(message => message.event === importXml)?.data?.['file']).toBe(config);
  await expect(xmlTab).toHaveAttribute('aria-selected', 'true');

  const corrected = '<configuration name="sofia.conf"><profiles /></configuration>';
  await xml.fill(corrected);
  await form.getByRole('button', {name: 'Beautify content'}).click();
  expect(await xml.inputValue()).toContain('sofia.conf');
  ws.replyNext(importXml, {total: 1, modules: {sofia: {id: 2, name: 'sofia.conf', enabled: true}}});
  await importButton.click();
  await expect(xml).toHaveValue('');
  await expect(form.getByRole('status')).toHaveText('Configurations imported: 1');
  await page.getByRole('tab', {name: 'Add configurations'}).click();
  ws.failNext(importAll, 'FreeSWITCH is disconnected');
  await page.getByRole('button', {name: 'Import all from FreeSWITCH'}).click();
  await expect(page.getByText('FreeSWITCH is disconnected', {exact: true})).toBeVisible();
  await expectHealthyPage(page, errors);
});

test('adds multiple post-load modules from the common Add tab', async ({page}) => {
  const errors = collectBrowserErrors(page);
  const ws = await installMockWebSocket(page);
  await login(page);
  await page.goto('configuration/post-load-modules');
  const tab = page.getByRole('tab', {name: 'Add', exact: true});
  await tab.click();
  const form = page.locator('app-add-name-form');
  await form.getByRole('button', {name: 'Paste a list'}).click();
  const names = form.getByRole('textbox', {name: 'Names'});
  await names.fill('mod_sofia\nmod_verto');
  const release = ws.holdNext('AddPostLoadModule');
  ws.replyNext('AddPostLoadModule', {data: {id: 20, name: 'mod_sofia', enabled: true}});
  await form.getByRole('button', {name: 'Add 2', exact: true}).click();
  await expect.poll(() => ws.received.filter(message => message.event === 'AddPostLoadModule').length).toBe(1);
  ws.replyNext('AddPostLoadModule', {data: {id: 21, name: 'mod_verto', enabled: true}});
  release();
  await expect(form.getByRole('status')).toHaveText('Added 2 of 2');
  await expect(names).toHaveValue('');
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  expect(ws.received.filter(message => message.event === 'AddPostLoadModule').map(message => message.data?.['param']))
    .toEqual([{name: 'mod_sofia', enabled: true}, {name: 'mod_verto', enabled: true}]);
  await form.getByRole('button', {name: 'View list'}).click();
  const moduleNames = page.locator('app-key-value-pad-2 .kv-row input.kv-input');
  await expect(moduleNames).toHaveCount(2);
  await expect(moduleNames.nth(0)).toHaveValue('mod_sofia');
  await expect(moduleNames.nth(1)).toHaveValue('mod_verto');
  await expectHealthyPage(page, errors);
});

test('shows available FreeSWITCH modules outside the configuration catalog', async ({page}) => {
  const errors = collectBrowserErrors(page);
  const ws = await installMockWebSocket(page, {
    [getModules]: {modules: {sofia: {id: 7, name: 'sofia.conf', enabled: true}}},
    [availableModules]: {data: ['mod_opus', 'mod_sofia', 'mod_vmd']},
  });
  await login(page);
  await page.goto('configuration/modules');
  expect(ws.received.filter(message => message.event === availableModules)).toHaveLength(0);
  await page.getByRole('tab', {name: 'Available modules'}).click();
  const inventory = page.locator('.module-available-list');
  await expect(inventory.getByRole('listitem')).toHaveCount(3);
  await expect(inventory.getByText('mod_vmd', {exact: true})).toBeVisible();
  const search = page.getByRole('searchbox', {name: 'Search modules'});
  await search.fill('VMD');
  await expect(inventory.getByRole('listitem')).toHaveCount(1);
  await expect(inventory.getByText('mod_vmd', {exact: true})).toBeVisible();
  await search.clear();
  ws.replyNext(availableModules, {data: ['mod_opus', 'mod_sofia', 'mod_vmd', 'mod_avmd']});
  await page.getByRole('button', {name: 'Refresh list'}).click();
  await expect(inventory.getByRole('listitem')).toHaveCount(4);
  await expectHealthyPage(page, errors);
});

test('suggests available modules for individual and batch post-load drafts', async ({page}) => {
  const errors = collectBrowserErrors(page);
  const ws = await installMockWebSocket(page, {
    GetPostLoadModules: {data: {9: {id: 9, name: 'mod_sofia', enabled: true}}},
    [availableModules]: {data: ['mod_opus', 'mod_sofia', 'mod_vmd']},
  });
  await login(page);
  await page.goto('configuration/post-load-modules');
  await page.getByRole('tab', {name: 'Add', exact: true}).click();
  const form = page.locator('app-add-name-form');
  const name = form.getByRole('combobox', {name: 'Module name'});
  await name.click();
  await expect(page.getByRole('option', {name: 'mod_opus'})).toBeVisible();
  await expect(page.getByRole('option', {name: 'mod_sofia'})).toHaveCount(0);
  await name.fill('VMD');
  await name.press('ArrowDown');
  await name.press('Enter');
  await expect(name).toHaveValue('mod_vmd');
  expect(ws.received.some(message => message.event === 'AddPostLoadModule')).toBe(false);
  ws.replyNext('AddPostLoadModule', {data: {id: 20, name: 'mod_vmd', enabled: true}});
  await name.press('Enter');
  await expect(form.getByText('Added: mod_vmd')).toBeVisible();
  await expect(name).toBeFocused();

  await form.getByRole('button', {name: 'Paste a list'}).click();
  const names = form.getByRole('textbox', {name: 'Names'});
  const lookup = form.getByRole('combobox', {name: 'Find a module to add to the list'});
  await names.fill('mod_custom');
  await lookup.fill('opus');
  await page.getByRole('option', {name: 'mod_opus'}).click();
  await expect(names).toHaveValue('mod_custom\nmod_opus');
  await expect(lookup).toHaveValue('');
  await lookup.click();
  await expect(page.getByRole('option', {name: 'mod_opus'})).toHaveCount(0);
  await expect(page.getByRole('option', {name: 'mod_vmd'})).toHaveCount(0);
  expect(ws.received.filter(message => message.event === availableModules)).toHaveLength(1);
  await expectHealthyPage(page, errors);
});
