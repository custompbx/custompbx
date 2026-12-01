import {expect, Page, test} from '@playwright/test';
import {collectBrowserErrors, expectHealthyPage, installMockWebSocket, login} from './fixtures';

const catalogEvent = '[Dialplan][Get] Applications';
const updateEvent = '[Dialplan][Update] Action';
const action = {id: 4, position: 1, application: 'answer', data: 'keep-this-data', inline: false, enabled: true};
const details = (application: string, changes: Partial<typeof action> = {}) => ({
  id: 1, affected_id: 2, dialplan_details: {3: {
    actions: [{...action, application, ...changes}], antiactions: [], regexes: [],
  }},
});
const replies = {
  '[Dialplan][Get] Contexts': {dialplan_contexts: {1: {id: 1, name: 'office', enabled: true}}},
  '[Dialplan][Get] Extensions': {id: 1, dialplan_extensions: [{id: 2, name: 'Incoming', enabled: true, position: 1}]},
  '[Dialplan][Get] Conditions': {id: 1, dialplan_conditions: {2: [
    {id: 3, enabled: true, position: 1, field: 'destination_number', expression: '^1000$'},
  ]}},
  '[Dialplan][Get] Extension details': details('answer'),
};

async function openCondition(page: Page): Promise<void> {
  await login(page);
  await page.goto('dialplan/contexts');
  await page.getByRole('button', {name: /^office/}).click();
  await page.getByRole('button', {name: /^Incoming/}).click();
  await page.getByRole('button', {name: /field=destination_number/}).click();
}

test('keeps a disabled Dialplan action compact and editable', async ({page}) => {
  const actionDetails = (enabled: boolean, data = action.data) => details(action.application, {inline: true, enabled, data});
  const switchEvent = '[Dialplan][Switch] Action';
  const ws = await installMockWebSocket(page, {...replies, '[Dialplan][Get] Extension details': actionDetails(true)});
  await openCondition(page);

  const row = page.locator('.dialplan-application-row').first();
  const application = row.getByRole('combobox', {name: 'Application'});
  const data = row.getByRole('textbox', {name: 'Data'});
  const inline = row.getByRole('combobox', {name: /^Inline\b/});
  const disable = row.getByRole('button', {name: 'Disable', exact: true});
  const enable = row.getByRole('button', {name: 'Enable', exact: true});
  const background = await row.evaluate(element => getComputedStyle(element).backgroundColor);
  const toggleColor = await disable.evaluate(element => getComputedStyle(element).backgroundColor);

  ws.replyNext(switchEvent, actionDetails(false));
  await disable.click();
  await expect(enable).toHaveClass(/cpbx-button--success/);
  await expect(enable).not.toHaveCSS('background-color', toggleColor);
  await expect(row).not.toHaveCSS('background-color', background);
  await expect(row.getByRole('status')).toHaveCount(0);
  await expect(application).toBeEditable();
  await expect(inline).toBeEnabled();

  const updated = 'updated while disabled';
  await data.fill(updated);
  ws.replyNext(updateEvent, actionDetails(false, updated));
  await row.getByRole('button', {name: 'Save', exact: true}).click();
  await expect(row.getByRole('status')).toHaveText('Changes saved successfully.');
  expect(ws.received.find(message => message.event === updateEvent)?.data?.['action'])
    .toMatchObject({enabled: false, data: updated});
  await expect(enable).toBeEnabled();

  ws.replyNext(switchEvent, actionDetails(true, updated));
  await enable.click();
  await expect(disable).toHaveClass(/cpbx-button--secondary/);
  await expect(row).toHaveCSS('background-color', background);
  await expect(data).toHaveValue(updated);
});

test('chooses an installed application with the keyboard or by tapping a suggestion', async ({page}) => {
  const errors = collectBrowserErrors(page);
  const ws = await installMockWebSocket(page, {
    ...replies,
    [catalogEvent]: {data: [
      {name: 'answer', module: 'mod_dptools'},
      {name: 'bridge', module: 'mod_dptools', description: 'Bridge two endpoints', syntax: '<endpoint>'},
      {name: 'playback', module: 'mod_dptools', syntax: '<file>'},
    ]},
  });
  await openCondition(page);
  const row = page.locator('app-dialplan-application-row').first();
  const application = row.getByRole('combobox', {name: 'Application'});
  const data = row.getByRole('textbox', {name: 'Data'});
  expect(ws.received.filter(message => message.event === catalogEvent)).toHaveLength(0);
  const options = page.getByRole('listbox').getByRole('option');
  await application.focus();
  await expect(options).toHaveText([/answer/]);
  await application.clear();
  await expect(options).toHaveCount(3);
  await application.fill('BR');
  await expect(page.getByRole('listbox').getByRole('option')).toHaveCount(1);
  await expect(page.getByRole('option', {name: /Bridge two endpoints/})).toBeVisible();
  await application.press('ArrowDown');
  await expect(page.getByRole('option', {selected: true})).toContainText('bridge');
  await application.press('Enter');
  await expect(application).toHaveValue('bridge');
  await expect(application).toHaveAttribute('aria-expanded', 'false');
  await expect(data).toHaveValue('keep-this-data');
  await expect(row.getByText('<endpoint>', {exact: true})).toBeVisible();
  expect(ws.received.filter(message => message.event === updateEvent)).toHaveLength(0);

  ws.replyNext(updateEvent, details('bridge'));
  await row.getByRole('button', {name: 'Save', exact: true}).click();
  await expect(row.getByRole('status')).toHaveText('Changes saved successfully.');
  expect(ws.received.find(message => message.event === updateEvent)?.data?.['action'])
    .toMatchObject({application: 'bridge', data: 'keep-this-data'});

  await page.setViewportSize({width: 390, height: 844});
  const navigation = page.getByRole('button', {name: 'Toggle navigation', exact: true});
  if (await navigation.getAttribute('aria-expanded') === 'true') await navigation.click();
  await page.getByRole('button', {name: 'Add antiaction'}).click();
  const antiaction = page.locator('app-dialplan-application-row').last().getByRole('combobox', {name: 'Application'});
  await expect(antiaction).toBeFocused();
  await antiaction.fill('play');
  await page.getByRole('option', {name: /^playback/}).click();
  await expect(antiaction).toHaveValue('playback');
  await expect(antiaction).toHaveAttribute('aria-expanded', 'false');
  await antiaction.blur();
  await antiaction.focus();
  await expect(options).toHaveText([/playback/]);
  expect(ws.received.filter(message => message.event === catalogEvent)).toHaveLength(1);
  await expectHealthyPage(page, errors);
});

test('allows a manually entered application when the catalog is unavailable', async ({page}) => {
  const errors = collectBrowserErrors(page);
  const ws = await installMockWebSocket(page, {
    ...replies,
    [catalogEvent]: {error: 'no esl connection', error_code: 'dependency_unavailable'},
    [updateEvent]: details('custom_application'),
  });
  await openCondition(page);
  const row = page.locator('app-dialplan-application-row').first();
  const application = row.getByRole('combobox', {name: 'Application'});
  await application.click();
  await expect(page.getByText('The FreeSWITCH application list is unavailable.')).toBeVisible();
  await application.fill('custom_application');
  await application.press('Escape');
  await expect(application).toHaveValue('custom_application');
  await expect(application).toHaveAttribute('aria-expanded', 'false');
  await application.press('Enter');
  await expect(row.getByRole('status')).toHaveText('Changes saved successfully.');
  expect(ws.received.find(message => message.event === updateEvent)?.data?.['action'])
    .toMatchObject({application: 'custom_application', data: 'keep-this-data'});
  await expectHealthyPage(page, errors);
});

test('inserts caller fields, Directory variables, and regex modes in Dialplan conditions', async ({page}) => {
  const errors = collectBrowserErrors(page);
  const condition = {id: 3, enabled: false, position: 1, field: 'destination_number', expression: '^1000$'};
  const regexCondition = {id: 4, enabled: true, position: 2, regex: 'all'};
  const catalog = '[Directory][Get] Variable names';
  const ws = await installMockWebSocket(page, {
    ...replies,
    '[Dialplan][Get] Conditions': {id: 1, dialplan_conditions: {2: [condition, regexCondition]}},
    [catalog]: {data: ['tenant_route']},
  });
  await openCondition(page);
  const regular = page.locator('app-dialplan-condition-editor').first();
  const field = regular.getByRole('combobox', {name: 'Field', exact: true});
  await field.fill('caller_id_num');
  await page.getByRole('option', {name: 'caller_id_number', exact: true}).click();
  await expect(field).toHaveValue('caller_id_number');
  await field.fill('tenant_route');
  await page.getByRole('option', {name: '${tenant_route}', exact: true}).click();
  await expect(field).toHaveValue('${tenant_route}');
  await expect(regular.getByRole('textbox', {name: 'Expression'})).toHaveValue('^1000$');
  const update = '[Dialplan][Update] Condition';
  expect(ws.received.some(message => message.event === update)).toBe(false);
  ws.replyNext(update, {id: 1, dialplan_conditions: {2: [{...condition, field: '${tenant_route}'}]}});
  await regular.locator('form.dialplan-editor-section').getByRole('button', {name: 'Save', exact: true}).click();
  await expect.poll(() => ws.received.find(message => message.event === update)?.data?.['condition'])
    .toMatchObject({enabled: false, field: '${tenant_route}', expression: '^1000$'});

  await page.getByRole('button', {name: /regex=all/}).click();
  const regexEditor = page.locator('app-dialplan-condition-editor').last();
  const mode = regexEditor.getByRole('combobox', {name: 'Regular expression', exact: true});
  await mode.click();
  await page.getByRole('option', {name: 'any', exact: true}).click();
  await expect(mode).toHaveValue('any');
  await regexEditor.getByRole('button', {name: 'Add regex', exact: true}).click();
  const regexRow = regexEditor.locator('app-dialplan-regex-row');
  const regexField = regexRow.getByRole('combobox', {name: 'Field', exact: true});
  await regexField.fill('sip_from_user');
  await regexField.press('ArrowDown');
  await regexField.press('Enter');
  await expect(regexField).toHaveValue('${sip_from_user}');
  const expression = regexRow.getByRole('textbox', {name: 'Expression'});
  await expression.fill('^1000$');
  const add = '[Dialplan][Add] Regex';
  const regexDetails = (enabled: boolean, expression: string) => ({
    id: 1, affected_id: 2, dialplan_details: {4: {
      regexes: [{id: 8, field: '${sip_from_user}', expression, enabled}],
    }},
  });
  ws.replyNext(add, regexDetails(true, '^1000$'));
  await regexRow.getByRole('button', {name: 'Save', exact: true}).click();
  await expect.poll(() => ws.received.find(message => message.event === add)?.data?.['regex'])
    .toMatchObject({field: '${sip_from_user}', expression: '^1000$'});
  ws.replyNext('[Dialplan][Switch] Regex', regexDetails(false, '^1000$'));
  await regexRow.getByRole('button', {name: 'Disable', exact: true}).click();
  await expect(regexRow.getByRole('button', {name: 'Enable', exact: true})).toHaveClass(/cpbx-button--success/);
  await expect(regexRow.getByText('Disabled', {exact: true})).toHaveCount(0);
  await expression.fill('^2000$');
  const updateRegex = '[Dialplan][Update] Regex';
  ws.replyNext(updateRegex, regexDetails(false, '^2000$'));
  await regexRow.getByRole('button', {name: 'Save', exact: true}).click();
  await expect.poll(() => ws.received.find(message => message.event === updateRegex)?.data?.['regex'])
    .toMatchObject({expression: '^2000$', enabled: false});
  expect(ws.received.filter(message => message.event === catalog)).toHaveLength(1);
  await expectHealthyPage(page, errors);
});
