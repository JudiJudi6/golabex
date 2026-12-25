import { clockOffset, formatTimeLeft } from './auction-time';
import { displayStatus, editLock, lockReason } from './auctions';
import { formatPln, parsePln, plnInput } from './money';
import { describeRevision, titleFromHistory } from './revisions';

const NOW = Date.parse('2026-12-24T12:00:00.000Z');
const inMs = (ms: number) => new Date(NOW + ms).toISOString();

describe('money', () => {
  it('formats grosze as PLN with grouping and two decimals', () => {
    expect(formatPln(125_000)).toBe('1,250.00 PLN');
    expect(formatPln(200)).toBe('2.00 PLN');
    expect(formatPln(5)).toBe('0.05 PLN');
    expect(formatPln(99_999_999)).toBe('999,999.99 PLN');
  });

  it('parses złoty text into grosze without floating point', () => {
    expect(parsePln('6.37')).toBe(637);
    expect(parsePln('6.3')).toBe(630);
    expect(parsePln(' 250 ')).toBe(25_000);
    expect(parsePln('0.29')).toBe(29);
    expect(parsePln('999999.99')).toBe(99_999_999);
  });

  it('fills an amount field with text that parses back to the same amount', () => {
    for (const grosze of [200, 637, 125_000, 99_999_999]) {
      expect(parsePln(plnInput(grosze))).toBe(grosze);
    }
  });

  it('rejects anything that is not a plain amount with at most 2 decimals', () => {
    for (const value of ['', '6.375', '1e3', '-1', '1,250.00', '6,37', '.5', '5.', 'abc', '1000000', 'Infinity', '0x10']) {
      expect(parsePln(value)).toBeNull();
    }
  });
});

describe('auction time', () => {
  it('derives the clock offset from the server time', () => {
    expect(clockOffset('2026-12-24T12:00:05.000Z', NOW)).toBe(5000);
    expect(clockOffset('2026-12-24T11:59:58.000Z', NOW)).toBe(-2000);
  });

  it('shows a date beyond 24 hours, hours and minutes below, mm:ss below an hour', () => {
    expect(formatTimeLeft(inMs(2 * 86_400_000), NOW, 'UTC')).toBe('Ends Sat 26 Dec, 12:00');
    expect(formatTimeLeft(inMs(5 * 3_600_000 + 12 * 60_000), NOW)).toBe('Ends in 5h 12m');
    expect(formatTimeLeft(inMs(3_600_000), NOW)).toBe('Ends in 1h 0m');
    expect(formatTimeLeft(inMs(4 * 60_000 + 9_000), NOW)).toBe('Ends in 04:09');
    expect(formatTimeLeft(inMs(400), NOW)).toBe('Ends in 00:01');
  });

  it('returns null once the end time has passed', () => {
    expect(formatTimeLeft(inMs(0), NOW)).toBeNull();
    expect(formatTimeLeft(inMs(-1000), NOW)).toBeNull();
  });
});

describe('displayStatus', () => {
  it('shows a live auction as Live until its end time, then as Ended', () => {
    expect(displayStatus({ status: 'ACTIVE', endsAt: inMs(1000) }, NOW)).toEqual({ label: 'Live', tone: 'accent' });
    expect(displayStatus({ status: 'ACTIVE', endsAt: inMs(0) }, NOW)).toEqual({ label: 'Ended', tone: 'neutral' });
  });

  it('shows the public status of a sold auction as Ended', () => {
    expect(displayStatus({ status: 'ENDED', endsAt: inMs(-1000) }, NOW)).toEqual({ label: 'Ended', tone: 'neutral' });
  });

  it('names the payment state the server sends to the seller, the winner and administrators', () => {
    const label = (status: 'AWAITING_PAYMENT' | 'PAID' | 'UNPAID') => displayStatus({ status, endsAt: inMs(-1000) }, NOW);
    expect(label('AWAITING_PAYMENT')).toEqual({ label: 'Awaiting payment', tone: 'warning' });
    expect(label('PAID')).toEqual({ label: 'Paid', tone: 'success' });
    expect(label('UNPAID')).toEqual({ label: 'Unpaid', tone: 'danger' });
  });

  it('labels the remaining statuses with text, not only color', () => {
    expect(displayStatus({ status: 'DRAFT', endsAt: null }, NOW).label).toBe('Draft');
    expect(displayStatus({ status: 'ENDED_NO_BIDS', endsAt: inMs(-1) }, NOW).label).toBe('Ended, no bids');
    expect(displayStatus({ status: 'CANCELLED', endsAt: inMs(-1) }, NOW).label).toBe('Cancelled');
    expect(displayStatus({ status: 'BLOCKED', endsAt: inMs(1) }, NOW)).toEqual({ label: 'Blocked', tone: 'danger' });
  });
});

describe('editLock', () => {
  it('allows editing a draft and a live auction without bids before its end', () => {
    expect(editLock({ status: 'DRAFT', endsAt: null, bidCount: 0 }, NOW)).toBeNull();
    expect(editLock({ status: 'ACTIVE', endsAt: inMs(1000), bidCount: 0 }, NOW)).toBeNull();
  });

  it('names the reason editing is locked', () => {
    expect(editLock({ status: 'ACTIVE', endsAt: inMs(1000), bidCount: 1 }, NOW)).toBe('HAS_BIDS');
    expect(editLock({ status: 'ACTIVE', endsAt: inMs(0), bidCount: 0 }, NOW)).toBe('ENDED');
    expect(editLock({ status: 'CANCELLED', endsAt: inMs(-1), bidCount: 0 }, NOW)).toBe('NOT_EDITABLE');
    expect(editLock({ status: 'BLOCKED', endsAt: inMs(1000), bidCount: 0 }, NOW)).toBe('NOT_EDITABLE');
  });
});

describe('describeRevision', () => {
  it('describes each change recorded by the backend', () => {
    expect(
      describeRevision({
        created: { ringNumber: 'PL-0420-24-1', title: 'Blue cock', description: '', startingPrice: 25_000, durationHours: 72 },
      }),
    ).toEqual([
      { summary: 'Created draft', facts: ['Ring number PL-0420-24-1', 'Title: Blue cock', 'Starting price 250.00 PLN', 'Runs 72 hours'], fieldChanges: [] },
    ]);
    expect(describeRevision({ published: { endsAt: '2026-12-27T12:00:00.000Z' } }, 'UTC')[0]?.summary).toBe(
      'Published, ends 27 Dec 2026, 12:00 UTC',
    );
    expect(describeRevision({ updated: { title: { from: 'Old', to: 'New' } } })[0]).toEqual({
      summary: 'Edited 1 field',
      facts: [],
      fieldChanges: [{ field: 'title', before: 'Old', after: 'New' }],
    });
    expect(describeRevision({ photosAdded: ['a', 'b'] })[0]?.summary).toBe('Added 2 photos');
    expect(describeRevision({ photosAdded: ['a'] })[0]?.summary).toBe('Added 1 photo');
    expect(describeRevision({ photoRemoved: 'a' })[0]?.summary).toBe('Removed a photo');
    expect(describeRevision({ cancelled: { previousStatus: 'DRAFT' } })[0]?.summary).toBe('Cancelled (was Draft)');
    expect(describeRevision({ unblocked: { status: 'ACTIVE' } })[0]?.summary).toBe('Unblocked');
    expect(describeRevision({ blocked: { previousStatus: 'ACTIVE', reason: 'Seller account blocked' } })[0]).toEqual({
      summary: 'Blocked (was Live)',
      facts: ['Reason: Seller account blocked'],
      fieldChanges: [],
    });
  });

  it('keeps unknown or malformed changes as plain text summaries', () => {
    expect(describeRevision({ priceChanged: { from: 1, to: 2 } })[0]?.summary).toBe('Changed priceChanged');
    expect(describeRevision('<img src=x onerror=alert(1)>')).toEqual([{ summary: 'Changed', facts: [], fieldChanges: [] }]);
    expect(describeRevision({ cancelled: { previousStatus: '<b>x</b>' } })[0]?.summary).toBe('Cancelled (was unknown)');
    expect(describeRevision({ published: { endsAt: 'soon' } })[0]?.summary).toBe('Published');
  });
});

describe('lockReason', () => {
  it('explains why an auction cannot be edited', () => {
    expect(lockReason('HAS_BIDS', 'ACTIVE')).toBe('It has bids.');
    expect(lockReason('ENDED', 'ACTIVE')).toBe('It has ended.');
    expect(lockReason('NOT_EDITABLE', 'ENDED_NO_BIDS')).toBe('It has ended.');
    expect(lockReason('NOT_EDITABLE', 'BLOCKED')).toBe("It's blocked.");
    expect(lockReason('NOT_EDITABLE', 'CANCELLED')).toBe("It's cancelled.");
  });
});

describe('titleFromHistory', () => {
  const created = { changes: { created: { title: 'First' } } };

  it('takes the newest title, or the one the draft was created with', () => {
    expect(titleFromHistory([{ changes: { photoRemoved: 'a' } }, { changes: { updated: { title: { from: 'First', to: 'Second' } } } }, created])).toBe('Second');
    expect(titleFromHistory([{ changes: { updated: { description: { from: '', to: 'x' } } } }, created])).toBe('First');
  });

  it('returns null when no title is known or the data is malformed', () => {
    expect(titleFromHistory([{ changes: null }, { changes: { created: { title: 5 } } }])).toBeNull();
  });
});
