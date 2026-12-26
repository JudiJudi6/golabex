import { AUCTION_STATUS_LABELS, AUCTION_STATUSES, type AuctionStatus } from './auctions';
import { formatDateTime } from './format';
import { formatPln } from './money';

export type FieldChange = { field: string; before: string; after: string };
export type RevisionDescription = { summary: string; facts: string[]; fieldChanges: FieldChange[] };

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function statusLabel(value: unknown): string {
  return AUCTION_STATUSES.includes(value as AuctionStatus) ? AUCTION_STATUS_LABELS[value as AuctionStatus] : 'unknown';
}

function describeCreated(value: Json): RevisionDescription {
  const facts = [
    typeof value['ringNumber'] === 'string' ? `Ring number ${value['ringNumber']}` : null,
    typeof value['title'] === 'string' ? `Title: ${value['title']}` : null,
    typeof value['startingPrice'] === 'number' ? `Starting price ${formatPln(value['startingPrice'])}` : null,
    typeof value['durationHours'] === 'number' ? `Runs ${value['durationHours']} hours` : null,
  ].filter((fact) => fact !== null);
  return { summary: 'Created draft', facts, fieldChanges: [] };
}

function describeUpdated(value: Json): RevisionDescription {
  const fieldChanges = Object.entries(value)
    .filter((entry): entry is [string, Json] => isObject(entry[1]))
    .map(([field, change]) => ({ field, before: text(change['from']), after: text(change['to']) }));
  return { summary: fieldChanges.length === 1 ? 'Edited 1 field' : `Edited ${fieldChanges.length} fields`, facts: [], fieldChanges };
}

function describeOne(key: string, value: unknown, timeZone?: string): RevisionDescription {
  const plain = (summary: string): RevisionDescription => ({ summary, facts: [], fieldChanges: [] });
  switch (key) {
    case 'created':
      return isObject(value) ? describeCreated(value) : plain('Created draft');
    case 'published':
      return isObject(value) && typeof value['endsAt'] === 'string' && !Number.isNaN(Date.parse(value['endsAt']))
        ? plain(`Published, ends ${formatDateTime(value['endsAt'], timeZone)}`)
        : plain('Published');
    case 'updated':
      return isObject(value) ? describeUpdated(value) : plain('Edited');
    case 'photosAdded': {
      const count = Array.isArray(value) ? value.length : 0;
      return plain(count === 1 ? 'Added 1 photo' : `Added ${count} photos`);
    }
    case 'photoRemoved':
      return plain('Removed a photo');
    case 'cancelled':
      return plain(`Cancelled (was ${statusLabel(isObject(value) ? value['previousStatus'] : null)})`);
    case 'unblocked':
      return plain('Unblocked');
    case 'blocked': {
      const details = isObject(value) ? value : {};
      const reason = text(details['reason']);
      return {
        summary: `Blocked (was ${statusLabel(details['previousStatus'])})`,
        facts: reason === '' ? [] : [`Reason: ${reason}`],
        fieldChanges: [],
      };
    }
    default:
      return plain(`Changed ${key}`);
  }
}

export function titleFromHistory(newestFirst: readonly { changes: unknown }[]): string | null {
  for (const { changes } of newestFirst) {
    const updated = isObject(changes) && isObject(changes['updated']) ? changes['updated']['title'] : null;
    const created = isObject(changes) && isObject(changes['created']) ? changes['created']['title'] : null;
    const title = isObject(updated) ? text(updated['to']) : text(created);
    if (title !== '') {
      return title;
    }
  }
  return null;
}

export function describeRevision(changes: unknown, timeZone?: string): RevisionDescription[] {
  if (!isObject(changes)) {
    return [{ summary: 'Changed', facts: [], fieldChanges: [] }];
  }
  return Object.entries(changes).map(([key, value]) => describeOne(key, value, timeZone));
}
