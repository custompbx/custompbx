import {expect, test} from '@playwright/test';
import {collectBrowserErrors, expectHealthyPage, installMockWebSocket, login} from './fixtures';

test('saves the local instance name and accent without changing its technical name', async ({page}) => {
  const errors = collectBrowserErrors(page);
  const local = {id: 1, name: 'fs-a1', description: 'First switch', enabled: true};
  const remote = {id: 2, name: 'fs-b2', description: 'Second switch', enabled: true};
  const socket = await installMockWebSocket(page, {GetInstances: {id: 1, fs_instances: {1: local, 2: remote}}});
  await login(page);
  await page.setViewportSize({width: 390, height: 844});
  await page.goto('instances');
  await page.getByRole('tab', {name: 'Edit', exact: true}).click();

  const name = page.getByRole('textbox', {name: 'Display name'});
  const edit = page.locator('form').filter({has: name});
  await expect(name).toHaveCount(1);
  await expect(name).toHaveAttribute('placeholder', 'fs-a1');
  await name.fill('Office PBX');
  await edit.getByRole('combobox', {name: 'Instance color'}).selectOption('teal');

  socket.replyNext('UpdateInstanceDescription', {fs_instances: {1: {...local, display_name: 'Office PBX', accent: 'teal'}}});
  await edit.getByRole('button', {name: 'Save', exact: true}).click();
  await expect.poll(() => socket.received.find(message => message.event === 'UpdateInstanceDescription')?.data)
    .toMatchObject({id: 1, display_name: 'Office PBX', accent: 'teal', value: 'First switch'});
  await expect(page.getByText('Saved for Office PBX.')).toBeVisible();
  await expect(edit.getByRole('textbox', {name: 'Name', exact: true})).toHaveValue('fs-a1');
  await expect(edit.getByRole('button', {name: 'Save', exact: true})).toBeDisabled();

  await page.getByRole('tab', {name: 'List', exact: true}).click();
  const card = page.locator('.instances-cards').filter({has: page.getByRole('heading', {name: 'Office PBX'})});
  await expect(card).toContainText('fs-a1');
  await expect(card.locator('.instance-accent')).toHaveAttribute('data-accent', 'teal');
  await expectHealthyPage(page, errors);
});

test('shows instance health in List and preserves the station in old overview links', async ({page}) => {
  const errors = collectBrowserErrors(page);
  const local = {id: 1, name: 'fs-a1', display_name: 'Office PBX', inspectable: true, enabled: true, group_id: 1};
  const remote = {id: 2, name: 'fs-b2', display_name: 'Standby PBX', inspectable: true, enabled: true, group_id: 1, read_only: true};
  const socket = await installMockWebSocket(page, {
    GetInstances: {id: 1, fs_instances: {1: local, 2: remote}, peer_instance_ids: [2]},
    GetAvailableInstances: {id: 1, data: [local, remote], workspace_events: ['[Dashboard]', '[Config] Get_sofia_profiles']},
    '[Dashboard]': {dashboard_data: {services: {esl: true}, calls_counter: {total: 8}}},
    GetInstanceReaders: {data: [{id: 4, login: 'operator', allowed: false}]},
  });
  await login(page);
  await page.setViewportSize({width: 390, height: 844});
  await page.goto('instances');
  await page.getByRole('tab', {name: 'Read access', exact: true}).click();
  await expect(page.getByRole('rowheader', {name: 'operator'})).toBeVisible();
  socket.replyNext('SetInstanceReadAccess', {data: [{id: 4, login: 'operator', allowed: true}]});
  await page.getByRole('button', {name: 'operator · Enable'}).click();
  await expect(page.getByText('Saved for Standby PBX.')).toBeVisible();
  await expect(page.getByRole('button', {name: 'operator · Disable'})).toBeEnabled();

  const holdOffice = socket.holdNext('[Dashboard]');
  socket.replyNext('[Dashboard]', {dashboard_data: {services: {esl: false}, calls_counter: {total: 0}}});
  await page.goto('instances/overview?instance=2');
  await expect(page).toHaveURL(/\/instances\?instance=2$/);
  await expect(page.getByRole('tab', {name: 'List'})).toHaveAttribute('aria-selected', 'true');
  const standby = page.getByRole('article').filter({has: page.getByRole('heading', {name: 'Standby PBX'})});
  const office = page.getByRole('article').filter({has: page.getByRole('heading', {name: 'Office PBX'})});
  await expect(standby.getByText('ESL · Connected')).toBeVisible();
  await expect(standby.getByText('8', {exact: true})).toBeVisible();
  await expect(standby).toHaveAttribute('aria-current', 'true');
  holdOffice();
  await expect(office.getByText('ESL · Disconnected')).toBeVisible();
  await expect(page.getByRole('combobox', {name: 'Instances', exact: true})).toHaveCount(1);
  await standby.getByRole('link', {name: 'Sofia'}).click();
  await expect(page).toHaveURL(/\/configuration\/sofia\?instance=2$/);
  await expect.poll(() => socket.received.some(message =>
    message.event === '[Config] Get_sofia_profiles' && message.data?.['instance_id'] === 2)).toBe(true);
  await expectHealthyPage(page, errors);
});

test('keeps the active instance and card actions aligned with the header selection', async ({page}) => {
  const errors = collectBrowserErrors(page);
  const local = {id: 1, name: 'fs-a1', display_name: 'Office PBX', inspectable: true, enabled: true, group_id: 1,
    host: '0.0.0.0', port: 8080};
  const remote = {...local, id: 2, name: 'fs-b2', display_name: 'Standby PBX with a name long enough to wrap on mobile'};
  await installMockWebSocket(page, {
    GetInstances: {id: 1, fs_instances: {1: local, 2: remote}, peer_instance_ids: [2]},
    GetAvailableInstances: {id: 1, data: [local, remote], workspace_events: ['[Dashboard]']},
  });
  await login(page);
  await page.getByRole('link', {name: 'Instances', exact: true}).click();
  const office = page.getByRole('article').filter({has: page.getByRole('heading', {name: local.display_name})});
  const standby = page.getByRole('article').filter({has: page.getByRole('heading', {name: remote.display_name})});
  await expect(office).toHaveAttribute('aria-current', 'true');
  await expect(page.getByText('0.0.0.0:8080')).toHaveCount(0);
  const open = standby.getByRole('link', {name: 'Dashboard'});
  for (const width of [1440, 390]) {
    await page.setViewportSize({width, height: 900});
    const heading = await standby.getByRole('heading').boundingBox();
    const action = await open.boundingBox();
    expect(heading && action && heading.y + heading.height <= action.y).toBe(true);
  }
  const picker = page.locator('app-header').getByRole('combobox', {name: 'Instances', exact: true});
  await picker.selectOption('2');
  await expect(page).toHaveURL(/\/instances\?instance=2$/);
  await expect(standby).toHaveAttribute('aria-current', 'true');
  await expect(office).not.toHaveAttribute('aria-current');
  await expect(standby.getByRole('link', {name: 'Dashboard'})).toHaveAttribute('href', /\/dashboard\?instance=2$/);
  await office.getByRole('link', {name: 'Dashboard'}).click();
  await expect(page).toHaveURL(/\/dashboard\?instance=1$/);
  await expect(picker).toHaveValue('1');
  await expectHealthyPage(page, errors);
});

test('lists accessible instances without loading admin data for an operator', async ({page}) => {
  const operator = {id: 4, login: 'operator', group_id: 2};
  const local = {id: 1, name: 'Office PBX', inspectable: true, group_id: 2};
  const remote = {id: 2, name: 'Standby PBX', inspectable: true, group_id: 2, read_only: true};
  const socket = await installMockWebSocket(page, {
    login: {user: operator},
    relogin: {user: operator},
    GetAvailableInstances: {id: 1, data: [local, remote], workspace_events: ['[Dashboard]']},
  });
  await login(page);
  await page.getByRole('link', {name: 'Instances', exact: true}).click();
  await expect(page.getByRole('heading', {name: 'Standby PBX'})).toBeVisible();
  await expect(page.getByRole('tab', {name: 'Edit'})).toHaveCount(0);
  await expect(page.locator('.instances-grid').getByRole('link', {name: 'Dashboard'})).toHaveCount(0);
  expect(socket.received.some(message => message.event === 'GetInstances')).toBe(false);
});

test('switches the regular dashboard and rejects push events from an older workspace', async ({page}) => {
  const local = {id: 1, name: 'fs-a1', display_name: 'Office PBX', inspectable: true, group_id: 1};
  const remote = {id: 2, name: 'fs-b2', display_name: 'Standby PBX', inspectable: true, group_id: 1};
  const dashboard = (host: string) => ({
    hostname: host, timestamp: new Date().toISOString(), services: {postgresql: true, esl: true},
    freeswitch: {hostname: host, heartbeat_at: new Date().toISOString()},
  });
  const socket = await installMockWebSocket(page, {
    GetAvailableInstances: {id: 1, data: [local, remote], workspace_events: ['[Dashboard]', '[Config] Get_sofia_profiles']},
    '[Instance] Select': {peer_available: true, daemon: {esl_connection: true}},
    '[Dashboard]': {dashboard_data: dashboard('office-node')},
  });
  await page.setViewportSize({width: 390, height: 844});
  await login(page);
  await expect(page.locator('.dash-switch').getByText('office-node')).toBeVisible();
  const officeRequest = socket.received.find(message => message.event === '[Dashboard]' && message.data?.['instance_id'] === 1);
  expect(officeRequest).toBeTruthy();
  const opened = socket.connectionCount;
  socket.replyNext('[Dashboard]', {dashboard_data: dashboard('standby-node')});
  await page.locator('app-header').getByRole('combobox', {name: 'Instances', exact: true}).selectOption('2');
  await expect(page).toHaveURL(/\/dashboard\?instance=2$/);
  await expect(page.locator('.dash-switch').getByText('standby-node')).toBeVisible();
  expect(socket.connectionCount).toBe(opened);
  const standbyRequest = socket.received.findLast(message => message.event === '[Dashboard]' && message.data?.['instance_id'] === 2);
  expect(standbyRequest).toBeTruthy();
  socket.pushWorkspace({MessageType: '[Dashboard]', instance_id: 1, subscription_id: officeRequest?.data?.['subscription_id'],
    dashboard_data: dashboard('late-office')});
  await expect(page.getByText('late-office')).toHaveCount(0);
  socket.pushWorkspace({MessageType: '[Dashboard]', instance_id: 2, subscription_id: standbyRequest?.data?.['subscription_id'],
    dashboard_data: dashboard('new-standby')});
  await expect(page.locator('.dash-switch').getByText('new-standby')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator('.dash-switch').getByText('office-node')).toBeVisible();
  expect(socket.connectionCount).toBe(opened);
});

test('keeps the previous station selected until an ESL draft is saved', async ({page}) => {
  const local = {id: 1, name: 'fs-a1', display_name: 'Office PBX', inspectable: true, group_id: 1};
  const remote = {id: 2, name: 'fs-b2', display_name: 'Standby PBX', inspectable: true, group_id: 1};
  const standby = {host: 'standby-node', port: 8021, timeout: 10, collect_logs: 7};
  const socket = await installMockWebSocket(page, {
    GetAvailableInstances: {id: 1, data: [local, remote], workspace_events: ['GetInstanceConnection', 'SetInstanceConnection']},
    '[Instance] Select': {peer_available: true, daemon: {esl_connection: true}},
    GetInstanceConnection: {data: standby},
  });
  await page.setViewportSize({width: 390, height: 844});
  await login(page);
  await page.goto('instances/connection?instance=2');
  await expect(page).toHaveURL(/\/settings\?instance=2$/);
  const host = page.locator('app-instance-connection input[name=host]');
  await expect(host).toHaveValue('standby-node');
  await host.fill('new-standby-node');
  await page.getByRole('combobox', {name: 'Instances', exact: true}).selectOption('1');
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('Office PBX');
  await expect(dialog).toContainText('Standby PBX');
  const release = socket.holdNext('SetInstanceConnection');
  socket.replyNext('SetInstanceConnection', {data: {...standby, host: 'new-standby-node'}});
  await dialog.getByRole('button', {name: 'Save', exact: true}).click();
  await expect.poll(() => socket.received.find(message => message.event === 'SetInstanceConnection')?.data)
    .toMatchObject({instance_id: 2, payload: {freeswitch: {esl: {host: 'new-standby-node'}}}});
  await expect(page).toHaveURL(/\/settings\?instance=2$/);
  release();
  await expect(host).toHaveCount(0);
  await expect(page).toHaveURL(/\/settings\?instance=1$/);
  await page.goto('settings?instance=99');
  await expect(page).toHaveURL(/\/instances$/);
});
