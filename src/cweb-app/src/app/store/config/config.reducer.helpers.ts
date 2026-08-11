export interface IdentifiedEntity {
  id?: number;
}

type DraftCollection = {
  new?: unknown[];
};

type ParameterizedEntity<TCollection extends DraftCollection> = {
  parameters: TCollection;
};

export function removeEntity<T extends DraftCollection>(collection: T, id: number): T {
  const copy = {...collection} as T & Record<number, unknown>;
  delete copy[id];

  return {...copy, new: collection.new || []} as T;
}

export function upsertEntity<T extends DraftCollection>(
  collection: T,
  entity: IdentifiedEntity,
): T {
  return {...collection, [entity.id as number]: entity} as T;
}

export function appendDraft<T extends DraftCollection>(collection: T): T {
  return {...collection, new: [...collection.new || [], {}]} as T;
}

export function dropDraft<T extends DraftCollection>(collection: T, index: number): T {
  const drafts = collection.new || [];

  return {
    ...collection,
    new: [...drafts.slice(0, index), null, ...drafts.slice(index + 1)],
  } as T;
}

export function commitDraft<T extends DraftCollection>(
  collection: T,
  entity: IdentifiedEntity,
  index?: number,
): T {
  const drafts = index === undefined
    ? [...collection.new || []]
    : [
      ...(collection.new || []).slice(0, index),
      null,
      ...(collection.new || []).slice(index + 1),
    ];

  return {...collection, [entity.id as number]: entity, new: drafts} as T;
}

export function updateEntityParameters<
  TCollection extends DraftCollection,
  TEntity extends ParameterizedEntity<TCollection>,
>(
  entities: Record<number, TEntity>,
  entityId: number,
  update: (parameters: TCollection) => TCollection,
): Record<number, TEntity> {
  const entity = entities[entityId];
  if (!entity) {
    return entities;
  }

  return {
    ...entities,
    [entityId]: {...entity, parameters: update(entity.parameters)},
  };
}

export function appendSavedEntitiesAsDrafts<T extends DraftCollection>(
  target: T,
  source: T,
): T {
  const savedEntities = Object.entries(source)
    .filter(([key]) => key !== 'new')
    .map(([, entity]) => entity);

  return {
    ...target,
    new: [...target.new || [], ...savedEntities],
  } as T;
}
