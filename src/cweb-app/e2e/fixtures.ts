import {expect, Page, WebSocketRoute} from '@playwright/test';

type SentMessage = {event: string; data?: Record<string, unknown>};

const admin = {
  id: 1,
  login: 'admin',
  group_id: 1,
  locale: 'en',
  lang: 0,
  sip_id: {Int64: 0, Valid: false},
};

const domain = {id: 1, position: 1, enabled: true, name: 'example.test'};
const baseUser = {
  id: 5,
  position: 1,
  enabled: true,
  name: '1004',
  cache: 1000,
  cidr: '',
  number_alias: '',
  parent: domain,
  call_date: 0,
  in_call: false,
  talking: false,
  last_uuid: '',
  call_direction: '',
  sip_register: true,
  verto_register: false,
};

function responseFor(message: SentMessage): Record<string, unknown> {
  const event = message.event;
  const common = {MessageType: event, exists: true};

  switch (event) {
    case 'login':
    case 'relogin':
      return {...common, token: 'playwright-token', user: admin};
    case 'logout':
    case '[Auth] Logout':
      return common;
    case 'GetDirectoryDomains':
      return {...common, data: {1: domain}};
    case 'GetDirectoryUsers':
      return {...common, data: {domains: {1: domain}, directory_users: {5: baseUser}}};
    case 'GetDirectoryUserDetails':
      return {
        ...common,
        data: {
          user: baseUser,
          parameters: {1: {id: 1, name: 'password', value: 'test-only', enabled: true}, new: []},
          variables: {2: {id: 2, name: 'user_context', value: 'default', enabled: true}, new: []},
        },
      };
    case 'GetWebUsersByDirectory':
      return {...common, additional_data: {}};
    case '[Config][Get] Modules':
      return {...common, modules: {}};
    case 'GetDashboard':
      return {...common, data: {}};
    case 'GetCallcenterQueues':
      return {...common, data: {}};
    case '[Config] Get_sofia_profiles':
      return {...common, data: {1: {id: 1, name: 'internal', enabled: true, started: true}}};
    case '[Config] Get_sofia_global_settings':
    case '[Config] Get_sofia_profiles_params':
    case '[Config] Get_sofia_profile_gateways':
    case '[Config] Get_sofia_profile_domains':
    case '[Config] Get_sofia_profile_aliases':
      return {...common, data: {}};
    case '[Settings][Users][Update] Locale':
      return {
        ...common,
        web_users: {1: {...admin, locale: message.data?.['value']}},
      };
    case '[CDR] Get':
    case 'GetCDR':
      return {
        ...common,
        cdr: [{total: 1, uuid: 'e2e-cdr', caller_id_number: '1004', destination_number: '1000'}],
      };
    case 'GetLogs':
      return {...common, logs: [{total: 1, log_level: 6, body: 'E2E log record', user_data: ''}]};
    case 'GetHEP':
      return {
        ...common,
        heps: [{total: 1, id: 1, protocol_header: 'SIP', correlation_id: 'e2e-call-id'}],
      };
    case 'GetWebSettings':
    case 'get_settings':
      return {...common, web_settings: {}};
    case 'SubscriptionList':
    case '[UnSubscribe]':
      return common;
    default:
      return {...common, data: {}};
  }
}

export interface MockSocketController {
  pushDirectoryUser(patch: Record<string, unknown>): void;
  received: SentMessage[];
}

export async function installMockWebSocket(page: Page): Promise<MockSocketController> {
  let socket: WebSocketRoute | undefined;
  const received: SentMessage[] = [];

  await page.routeWebSocket(/\/ws(?:\?.*)?$/, ws => {
    socket = ws;
    ws.onMessage(raw => {
      const message = JSON.parse(String(raw)) as SentMessage;
      received.push(message);
      ws.send(JSON.stringify(responseFor(message)));
    });
  });

  return {
    received,
    pushDirectoryUser(patch) {
      if (!socket) {
        throw new Error('WebSocket has not connected');
      }
      socket.send(JSON.stringify({
        MessageType: 'GetDirectoryUsers',
        data: {directory_users: {...baseUser, ...patch}},
      }));
    },
  };
}

export async function login(page: Page): Promise<void> {
  await page.goto('login');
  await page.getByRole('textbox', {name: /^login$/i}).fill('admin');
  await page.getByRole('textbox', {name: /^password$/i}).fill('test-only');
  await page.getByRole('button', {name: /sign in|login/i}).click();
  await expect(page).toHaveURL(/\/cweb\/dashboard$/);
}

export function collectBrowserErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(`pageerror: ${error.message}`));
  page.on('console', message => {
    if (message.type() === 'error') {
      errors.push(`console: ${message.text()}`);
    }
  });
  return errors;
}

export async function expectHealthyPage(page: Page, errors: string[]): Promise<void> {
  await expect(page.locator('[role="progressbar"], .cpbx-progress, .cpbx-loading-bar')).toHaveCount(0, {timeout: 10_000});
  const overflow = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    body: document.body.scrollWidth - document.body.clientWidth,
  }));
  expect(overflow.document, `document horizontal overflow: ${overflow.document}px`).toBeLessThanOrEqual(1);
  expect(overflow.body, `body horizontal overflow: ${overflow.body}px`).toBeLessThanOrEqual(1);
  expect(errors, errors.join('\n')).toEqual([]);
}
