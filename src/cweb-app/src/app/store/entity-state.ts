export type EntityRecord<T extends object> = Record<number, T>;
type EntityPatch<T extends object> = Partial<T> & {id?: number};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Reuses references for structurally equal JSON-like values. NgRx selectors can
 * then distinguish a real websocket update from a repeated authoritative event.
 */
export function reconcileValue<T>(previous: T, next: T): T {
  if (Object.is(previous, next)) {
    return previous;
  }

  if (Array.isArray(previous) && Array.isArray(next)) {
    if (previous.length !== next.length) {
      return next;
    }

    let changed = false;
    const reconciled = next.map((value, index) => {
      const item = reconcileValue(previous[index], value);
      changed ||= item !== previous[index];
      return item;
    });
    return (changed ? reconciled : previous) as T;
  }

  if (isPlainObject(previous) && isPlainObject(next)) {
    const previousKeys = Object.keys(previous);
    const nextKeys = Object.keys(next);
    if (previousKeys.length !== nextKeys.length) {
      return next;
    }

    let changed = false;
    const reconciled: Record<string, unknown> = {};
    for (const key of nextKeys) {
      if (!Object.prototype.hasOwnProperty.call(previous, key)) {
        return next;
      }
      reconciled[key] = reconcileValue(previous[key], next[key]);
      changed ||= reconciled[key] !== previous[key];
    }
    return (changed ? reconciled : previous) as T;
  }

  return next;
}

function normalizeEntities<T extends {id?: number}>(
  incoming: EntityRecord<EntityPatch<T>> | EntityPatch<T> | null | undefined,
): EntityRecord<EntityPatch<T>> {
  if (!incoming) {
    return {};
  }
  const entity = incoming as EntityPatch<T>;
  if (entity.id !== undefined && entity.id !== null) {
    return {[entity.id]: entity};
  }
  return incoming as EntityRecord<EntityPatch<T>>;
}

/**
 * Merges full collections and incremental websocket entities without dropping
 * details previously loaded for an entity. Unchanged entities and collections
 * retain their references, preventing unnecessary zoneless UI redraws.
 */
export function mergeEntityRecord<T extends {id?: number}>(
  current: EntityRecord<T> | null | undefined,
  incoming: EntityRecord<EntityPatch<T>> | EntityPatch<T> | null | undefined,
): EntityRecord<T> {
  const existing = current || {};
  const updates = normalizeEntities(incoming);
  let result = existing;

  for (const [key, patch] of Object.entries(updates)) {
    if (!patch || typeof patch !== 'object') {
      continue;
    }

    const entityId = Number(key);
    const previous = existing[entityId];
    const candidate = previous ? ({...previous, ...patch} as T) : (patch as T);
    const reconciled = previous ? reconcileValue(previous, candidate) : candidate;
    if (reconciled !== previous) {
      if (result === existing) {
        result = {...existing};
      }
      result[entityId] = reconciled;
    }
  }

  return result;
}

/**
 * Reconciles an authoritative entity map. Incoming keys define membership,
 * while fields omitted by summary payloads are retained from loaded entities.
 */
export function reconcileEntityRecord<T extends {id?: number}>(
  current: EntityRecord<T> | null | undefined,
  incoming: EntityRecord<EntityPatch<T>> | null | undefined,
): EntityRecord<T> {
  const existing = current || {};
  const result: EntityRecord<T> = {};

  for (const [key, patch] of Object.entries(incoming || {})) {
    if (!patch || typeof patch !== 'object') continue;
    const id = Number(key);
    const previous = existing[id];
    result[id] = previous
      ? reconcileValue(previous, {...previous, ...patch} as T)
      : patch as T;
  }

  return reconcileValue(existing, result);
}

/**
 * Combines paged or pushed entity events while de-duplicating by id. Existing
 * entities are patched rather than replaced, so a partial event cannot erase
 * fields already loaded by a detail request.
 */
export function mergeEntityList<T extends {id?: number}>(
  current: ReadonlyArray<T> | null | undefined,
  incoming: ReadonlyArray<EntityPatch<T>> | null | undefined,
  placement: 'prepend' | 'append' = 'append',
): Array<T> {
  const existing = current || [];
  const updates = incoming || [];
  const combined = placement === 'prepend'
    ? [...updates, ...existing]
    : [...existing, ...updates];
  const result: Array<T> = [];
  const positions = new Map<number, number>();

  for (const value of combined) {
    const id = value?.id;
    if (id === undefined || id === null) {
      result.push(value as T);
      continue;
    }

    const position = positions.get(id);
    if (position === undefined) {
      positions.set(id, result.length);
      result.push(value as T);
      continue;
    }

    const previous = result[position];
    result[position] = reconcileValue(previous, {...previous, ...value} as T);
  }

  return reconcileValue(existing as Array<T>, result);
}

/**
 * Reconciles an authoritative ordered list while retaining details omitted by
 * summary responses. Entities absent from the incoming list are removed.
 */
export function reconcileEntityList<T extends {id?: number}>(
  current: ReadonlyArray<T> | null | undefined,
  incoming: ReadonlyArray<EntityPatch<T>> | null | undefined,
): Array<T> {
  const existing = current || [];
  const previousById = new Map<number, T>();
  for (const entity of existing) {
    if (entity.id !== undefined && entity.id !== null) {
      previousById.set(entity.id, entity);
    }
  }

  const result = (incoming || []).map(patch => {
    const previous = patch.id === undefined || patch.id === null
      ? undefined
      : previousById.get(patch.id);
    return previous
      ? reconcileValue(previous, {...previous, ...patch} as T)
      : patch as T;
  });

  return reconcileValue(existing as Array<T>, result);
}
