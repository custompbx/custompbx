export interface IdentifiedEntity {
  id?: number;
}

type DraftCollection = {
  new?: unknown[];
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
