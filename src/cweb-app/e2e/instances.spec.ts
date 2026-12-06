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

test('switches read-only Sofia and dashboard snapshots on the same socket', async ({page}) => {
  const errors = collectBrowserErrors(page);
  const local = {id: 1, name: 'fs-a1', display_name: 'Office PBX', inspectable: true, enabled: true};
  const remote = {id: 2, name: 'fs-b2', display_name: 'Standby PBX', inspectable: true, enabled: true};
  const socket = await installMockWebSocket(page, {
    GetInstances: {id: 1, fs_instances: {1: local, 2: remote}, peer_instance_ids: [2]},
    GetAvailableInstances: {id: 1, data: [local, remote]},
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

  socket.replyNext('[Dashboard]', {instance_id: 1, dashboard_data: {freeswitch: {hostname: 'office-node'}, services: {esl: true}}});
  await page.getByRole('link', {name: 'Instance overview'}).click();
  await expect(page.getByText('office-node')).toBeVisible();
  const sofia = '[Config] Get_sofia_profiles';
  const release = socket.holdNext(sofia);
  socket.replyNext(sofia, {instance_id: 1, data: {1: {id: 1, name: 'office-sip', state: 'RUNNING'}}});
  await page.getByRole('tab', {name: 'Sofia', exact: true}).click();
  await expect.poll(() => socket.received.find(message => message.event === sofia && message.data?.['instance_id'] === 1)).toBeTruthy();

  socket.replyNext(sofia, {instance_id: 2, data: {1: {id: 1, name: 'standby-sip', state: 'RUNNING'}}});
  await page.locator('.instance-overview select').selectOption('2');
  await expect(page.getByRole('rowheader', {name: 'standby-sip'})).toBeVisible();
  release();
  await expect(page.getByRole('rowheader', {name: 'office-sip'})).toHaveCount(0);
  await expect(page.getByRole('rowheader', {name: 'standby-sip'})).toBeVisible();
  socket.replyNext('[Dashboard]', {instance_id: 2, dashboard_data: {freeswitch: {hostname: 'standby-node'}, services: {esl: true}}});
  await page.getByRole('tab', {name: 'Dashboard', exact: true}).click();
  await expect(page.getByText('standby-node')).toBeVisible();
  await expectHealthyPage(page, errors);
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
  await page.getByRole('combobox', {name: 'Instances', exact: true}).selectOption('2');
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
  const office = {host: 'office-node', port: 8021, timeout: 10, collect_logs: 7};
  const standby = {...office, host: 'standby-node'};
  const socket = await installMockWebSocket(page, {
    GetAvailableInstances: {id: 1, data: [local, remote], workspace_events: ['GetInstanceConnection', 'SetInstanceConnection']},
    '[Instance] Select': {peer_available: true, daemon: {esl_connection: true}},
    GetInstanceConnection: {data: office},
  });
  await page.setViewportSize({width: 390, height: 844});
  await login(page);
  await page.goto('instances/connection');
  const host = page.locator('input[name=host]');
  await expect(host).toHaveValue('office-node');
  await host.fill('new-office-node');
  await page.getByRole('combobox', {name: 'Instances', exact: true}).selectOption('2');
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('Office PBX');
  await expect(dialog).toContainText('Standby PBX');
  const release = socket.holdNext('SetInstanceConnection');
  socket.replyNext('SetInstanceConnection', {data: {...office, host: 'new-office-node'}});
  socket.replyNext('GetInstanceConnection', {data: standby});
  await dialog.getByRole('button', {name: 'Save', exact: true}).click();
  await expect.poll(() => socket.received.find(message => message.event === 'SetInstanceConnection')?.data)
    .toMatchObject({instance_id: 1, payload: {freeswitch: {esl: {host: 'new-office-node'}}}});
  await expect(page).toHaveURL(/\/instances\/connection$/);
  release();
  await expect(host).toHaveValue('standby-node');
  await expect(page).toHaveURL(/\/instances\/connection\?instance=2$/);
});
