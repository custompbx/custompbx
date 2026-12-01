import {expect, test} from '@playwright/test';
import {collectBrowserErrors, expectHealthyPage, installMockWebSocket, login} from './fixtures';

const get = '[Dialplan][Get] Trace';
const start = '[Dialplan][Start] Trace';
const stop = '[Dialplan][Stop] Trace';

test('traces one call and distinguishes routing decisions from execution results', async ({page}) => {
  const errors = collectBrowserErrors(page);
  const filter = {from: '1001', to: '2000'};
  const call = {...filter, context: 'office', uuid: '50be9a4e-c139-4529-86dc-c88311340ac6'};
  const snapshot = {state: 'capturing', filter, call, mode: 'static', steps: [
    {kind: 'condition', source: 'static', extension: 'route', outcome: 'pass', field: 'destination_number', expression: '^2000$', value: '2000'},
    {kind: 'action', source: 'static', application: 'bridge', data: 'user/2000'},
    {kind: 'execute', source: 'esl', outcome: 'finished', application: 'bridge', data: 'user/2000', detail: 'SUCCESS'},
    {kind: 'log', source: 'static', detail: 'EXECUTE [depth=0] sofia/internal/2000 bridge(user/2000)'},
  ]};
  const replies: Record<string, Record<string, unknown>> = {
    [get]: {data: {state: 'idle'}},
    [start]: {data: {state: 'waiting', filter}},
    [stop]: {data: {...snapshot, state: 'stopped', cause: 'NORMAL_CLEARING'}},
  };
  const ws = await installMockWebSocket(page, replies);
  await login(page);
  await page.goto('dialplan/contexts');
  await page.getByRole('tab', {name: 'Call trace'}).click();
  const panel = page.locator('app-dialplan-trace');
  const arm = panel.getByRole('button', {name: 'Start trace'});
  await expect(arm).toBeDisabled();
  await panel.getByRole('textbox', {name: 'From (caller ID)'}).fill(filter.from);
  await panel.getByRole('textbox', {name: 'To (destination number)'}).fill(filter.to);
  await arm.click();
  await expect(panel.getByRole('status')).toHaveText('Waiting for the first matching call…');
  expect(ws.received.find(message => message.event === start)?.data).toMatchObject({trace_from: filter.from, trace_to: filter.to});
  replies[get] = {data: snapshot};
  await expect(panel.getByText('Static (FreeSWITCH)', {exact: true})).toBeVisible();
  await expect(panel.getByText('Passed', {exact: true})).toBeVisible();
  await expect(panel.getByRole('list', {name: 'Routing decisions'}).getByText('Action selected', {exact: true})).toBeVisible();
  await expect(panel.getByRole('list', {name: 'Execution'}).getByText('SUCCESS', {exact: true})).toBeVisible();
  await panel.getByRole('button', {name: 'Stop trace'}).click();
  await expect(panel.getByRole('status')).toHaveText('Trace stopped');
  await expect(panel.getByText('NORMAL_CLEARING')).toBeVisible();
  await panel.getByText('FreeSWITCH log lines', {exact: true}).click();
  await expect(panel.getByText(/^EXECUTE \[depth=0\]/)).toBeVisible();
  await expectHealthyPage(page, errors);
});
