import {expect, Page, WebSocketRoute} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';

type SentMessage = {event: string; data?: Record<string, unknown>};
type JsonObject = Record<string, unknown>;
type ContractEntry = {name: string; event: string; response: JsonObject};
type ContractFixture = {
  version: number;
  contracts: ContractEntry[];
  mutations: Array<{domain: string; operation: string; event: string; request: JsonObject}>;
  incrementalDirectoryUser: JsonObject;
  correlatedError: JsonObject;
};

const fixture = loadContracts();
const contractByEvent = new Map(fixture.contracts.map(contract => [contract.event, contract.response]));

function loadContracts(): ContractFixture {
  const candidates = [
    resolve(process.cwd(), 'e2e/contracts/websocket-contracts.json'),
    resolve(process.cwd(), '../custompbx/web/testdata/websocket-contracts.json'),
  ];
  let raw: string | undefined;
  for (const candidate of candidates) {
    try {
      raw = readFileSync(candidate, 'utf8');
      break;
    } catch {
      // Try the next supported repository/container layout.
    }
  }
  if (!raw) throw new Error(`WebSocket contract fixture not found: ${candidates.join(', ')}`);
  const parsed = JSON.parse(raw) as ContractFixture;
  if (![2, 3].includes(parsed.version) || !Array.isArray(parsed.contracts) || !Array.isArray(parsed.mutations)) {
    throw new Error('Unsupported WebSocket contract fixture');
  }
  for (const contract of parsed.contracts) {
    if (!contract.name || !contract.event || contract.response?.['MessageType'] !== contract.event) {
      throw new Error(`Invalid WebSocket contract: ${contract.name || '<unnamed>'}`);
    }
  }
  return parsed;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function responseFor(message: SentMessage): Record<string, unknown> {
  const event = message.event;
  const common = {MessageType: event, exists: true};
  const contracted = contractByEvent.get(event);
  if (contracted) return clone(contracted);

  switch (event) {
    case 'relogin':
      return {...clone(contractByEvent.get('login')!), MessageType: event};
    case 'logout':
    case '[Auth] Logout':
      return common;
    case 'GetWebUsersByDirectory':
      return {...common, additional_data: {}};
    case '[Config][Get] Modules':
      return {...common, modules: {}};
    case 'GetDashboard':
      return {...common, data: {}};
    case '[Config] Get_sofia_global_settings':
    case '[Config] Get_sofia_profiles_params':
    case '[Config] Get_sofia_profile_gateways':
    case '[Config] Get_sofia_profile_domains':
    case '[Config] Get_sofia_profile_aliases':
      return {...common, data: {}};
    case '[Settings][Users][Update] Locale':
      return {
        ...common,
        web_users: {1: {...(contractByEvent.get('login')?.['user'] as JsonObject), locale: message.data?.['value']}},
      };
    case 'GetCDR':
      return {...clone(contractByEvent.get('[CDR] Get')!), MessageType: event};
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
  pushDashboard(data: JsonObject): void;
  pushDirectoryUser(patch: Record<string, unknown>): void;
  pushWorkspace(data: JsonObject): void;
  failNext(event: string, error?: string): void;
  replyNext(event: string, response: JsonObject): void;
  holdNext(event: string): () => void;
  received: SentMessage[];
  readonly connectionCount: number;
}

export async function installMockWebSocket(page: Page, replies: Record<string, JsonObject> = {}): Promise<MockSocketController> {
  let socket: WebSocketRoute | undefined;
  let connectionCount = 0;
  const received: SentMessage[] = [];
  const failures = new Map<string, string>();
  const nextReplies = new Map<string, JsonObject>();
  const heldReplies = new Map<string, Promise<void>>();

  await page.routeWebSocket(/\/ws(?:\?.*)?$/, ws => {
    socket = ws;
    connectionCount++;
    ws.onMessage(raw => {
      const message = JSON.parse(String(raw)) as SentMessage;
      received.push(message);
      const held = heldReplies.get(message.event);
      heldReplies.delete(message.event);
      const send = (response: JsonObject) => {
        const serialized = JSON.stringify(response);
        if (held) void held.then(() => ws.send(serialized));
        else ws.send(serialized);
      };
      const failure = failures.get(message.event);
      const requestId = message.data?.['request_id'];
      if (failure) {
        failures.delete(message.event);
        send({
          ...fixture.correlatedError,
          MessageType: message.event,
          error: failure,
          ...(requestId ? {request_id: requestId} : {}),
        });
        return;
      }
      const reply = nextReplies.get(message.event);
      nextReplies.delete(message.event);
      send({
        ...responseFor(message),
        ...(message.data?.['instance_id'] ? {instance_id: message.data['instance_id']} : {}),
        ...(message.data?.['subscription_id'] ? {subscription_id: message.data['subscription_id']} : {}),
        ...replies[message.event],
        ...reply,
        ...(requestId ? {request_id: requestId} : {}),
      });
    });
  });

  return {
    received,
    get connectionCount() {return connectionCount;},
    pushWorkspace(data) {
      if (!socket) throw new Error('WebSocket has not connected');
      socket.send(JSON.stringify(data));
    },
    pushDashboard(data) {
      if (!socket) throw new Error('WebSocket has not connected');
      socket.send(JSON.stringify({MessageType: '[Dashboard]', dashboard_data: data}));
    },
    replyNext(event, response) {
      nextReplies.set(event, response);
    },
    holdNext(event) {
      let release!: () => void;
      heldReplies.set(event, new Promise<void>(resolve => { release = resolve; }));
      return release;
    },
    failNext(event, error = 'contract failure') {
      failures.set(event, error);
    },
    pushDirectoryUser(patch) {
      if (!socket) {
        throw new Error('WebSocket has not connected');
      }
      const update = clone(fixture.incrementalDirectoryUser);
      const data = update['data'] as JsonObject;
      data['directory_users'] = {...(data['directory_users'] as JsonObject), ...patch};
      socket.send(JSON.stringify(update));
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
