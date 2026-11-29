import {Action} from '@ngrx/store';

export type OperationKind =
  | 'add'
  | 'update'
  | 'delete'
  | 'switch'
  | 'paste'
  | 'import'
  | 'truncate'
  | 'rename'
  | 'save'
  | 'move'
  | 'load'
  | 'unload'
  | 'reload'
  | 'autoload'
  | 'clear'
  | 'from-scratch'
  | 'send';

export interface OperationFeedbackMetadata {
  kind: OperationKind;
  sourceType: string;
}

export interface OperationFeedbackAction extends Action {
  operationFeedback?: OperationFeedbackMetadata | false;
  operationFailed?: boolean;
  operationError?: string;
}

const operationAliases: Readonly<Record<string, OperationKind>> = {
  add: 'add',
  create: 'add',
  update: 'update',
  updated: 'update',
  delete: 'delete',
  remove: 'delete',
  del: 'delete',
  drop: 'delete',
  switch: 'switch',
  paste: 'paste',
  import: 'import',
  truncate: 'truncate',
  rename: 'rename',
  save: 'save',
  set: 'save',
  move: 'move',
  load: 'load',
  unload: 'unload',
  reload: 'reload',
  autoload: 'autoload',
  clear: 'clear',
  'from scratch': 'from-scratch',
  send: 'send',
};

const localOnlyTokens = new Set(['new', 'reset']);

/**
 * Reads the operation from bracket tags or the first word of a legacy action
 * name, including namespaced actions such as [Config] Store_update_sofia_profile_param.
 */
export function operationKindFromType(type: string): OperationKind | null {
  const tokens = Array.from(type.matchAll(/[\[{]([^\]}]+)[\]}]/g), match => match[1].trim().toLowerCase());
  const words = type.replace(/^(?:\s*[\[{][^\]}]+[\]}])+/, '').trim()
    .replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[\s_]+/);
  const [verb, next] = words[0] === 'store' ? words.slice(1) : words;
  if (tokens.some(token => token === 'get' || localOnlyTokens.has(token)) ||
      verb === 'get' || localOnlyTokens.has(verb) || localOnlyTokens.has(next)) return null;

  const opcode = tokens.find(token => Object.hasOwn(operationAliases, token)) ??
    (verb === 'from' && next === 'scratch' ? 'from scratch' : verb);
  return Object.hasOwn(operationAliases, opcode) ? operationAliases[opcode] : null;
}

export function operationMetadata(action: OperationFeedbackAction): OperationFeedbackMetadata | null {
  if (action.operationFeedback === false) return null;
  if (action.operationFeedback) return action.operationFeedback;

  const kind = operationKindFromType(action.type);
  return kind ? {kind, sourceType: action.type} : null;
}

export function withOperationFeedback<T extends Action>(action: T, sourceType: string): T & OperationFeedbackAction {
  const kind = operationKindFromType(sourceType);
  return kind ? {...action, operationFeedback: {kind, sourceType}} : action;
}

export function operationSuccessKey(kind: OperationKind): string {
  switch (kind) {
    case 'add': return 'feedback.itemAdded';
    case 'delete': return 'feedback.itemRemoved';
    case 'switch': return 'feedback.statusUpdated';
    case 'import': return 'feedback.importCompleted';
    case 'paste': return 'feedback.itemsPasted';
    case 'rename': return 'feedback.itemRenamed';
    case 'move': return 'feedback.orderUpdated';
    case 'reload': return 'feedback.reloadCompleted';
    case 'unload': return 'feedback.moduleUnloaded';
    case 'load': return 'feedback.moduleLoaded';
    case 'autoload': return 'feedback.autoloadUpdated';
    case 'clear': return 'feedback.itemCleared';
    case 'truncate': return 'feedback.configurationCleared';
    case 'from-scratch': return 'feedback.configurationCreated';
    case 'send': return 'feedback.commandCompleted';
    default: return 'feedback.changesSaved';
  }
}
