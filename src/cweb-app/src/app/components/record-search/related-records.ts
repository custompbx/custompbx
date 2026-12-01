export type RecordMode = 'cdr' | 'hep' | 'logs';

export interface RelatedRecordSearch {
  source: RecordMode;
  start?: string;
  end?: string;
  callId?: string;
  caller?: string;
  destination?: string;
  uuid?: string;
}

function recordText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

export function toRecordDate(value: unknown): Date | undefined {
  const text = recordText(value);
  if (!text) return undefined;
  const iso = text.replace(' ', 'T');
  const date = new Date(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso) ? iso : iso + 'Z');
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export function relatedSearch(source: RecordMode, row: Record<string, unknown>): RelatedRecordSearch {
  const start = toRecordDate(row['record_timestamp'] ?? row['start_stamp'] ?? row['hep_timestamp'] ?? row['created']);
  const end = toRecordDate(row['end_stamp']);
  const caller = recordText(row['caller_id_number'] ?? row['sip_from_user']);
  const destination = recordText(row['destination_number'] ?? row['sip_uri_user']);
  const callId = recordText(row['sip_call_id'] ?? row['sip_invite_call_id']) ??
    (source === 'logs' ? recordText(row['body'])?.match(/(?:^|\s)call-id\s*:\s*([^\s;,]+)/i)?.[1] : undefined);
  const channelId = recordText(source === 'logs' ? row['user_data'] : row['uuid']);
  const uuid = channelId && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(channelId) ? channelId : undefined;
  return {source, start: start?.toISOString(), end: end?.toISOString(), callId, caller, destination, uuid};
}
