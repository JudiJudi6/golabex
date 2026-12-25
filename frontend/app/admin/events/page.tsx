'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { EmptyRow, ListFailure, TD, TH } from '@/components/admin-list';
import { type BadgeTone, Button, Pagination, SelectField, StatusBadge, TableScroll, TableSkeleton, TextField } from '@/components/ui';
import { formatTimestamp } from '@/lib/format';
import { listQuery, PAGE_SIZE, pageCount, pickAllowed } from '@/lib/list-query';
import {
  type EventFilters,
  NO_EVENT_FILTERS,
  readEventFilters,
  SECURITY_EVENT_TYPES,
  type SecurityEvent,
  SEVERITIES,
  type Severity,
  toInstant,
  toLocalInput,
} from '@/lib/security-events';
import { useExistingPage } from '@/lib/use-existing-page';
import { usePagedList } from '@/lib/use-paged-list';
import { formValues } from '@/lib/use-submit';

const BASE = '/admin/events';
const API_PATH = '/admin/security-events';
const COLUMNS = 5;
const SEVERITY_TONES: Readonly<Record<Severity, BadgeTone>> = { INFO: 'neutral', WARN: 'warning', HIGH: 'danger' };
const TYPE_OPTIONS = [{ value: '', label: 'Any type' }, ...SECURITY_EVENT_TYPES.map((type) => ({ value: type, label: type }))];
const SEVERITY_OPTIONS = [{ value: '', label: 'Any severity' }, ...SEVERITIES.map((severity) => ({ value: severity, label: severity }))];
const TIME_LIMITS = { min: '2000-01-01T00:00', max: '2099-12-31T23:59' } as const;

function FilterBar({ filters, onApply }: { filters: EventFilters; onApply: (next: EventFilters) => void }) {
  const [rangeError, setRangeError] = useState(false);
  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        const values = formValues(new FormData(event.currentTarget));
        const from = toInstant(values['from'] ?? null);
        const to = toInstant(values['to'] ?? null);
        const reversed = from !== null && to !== null && from >= to;
        setRangeError(reversed);
        if (!reversed) {
          onApply({
            type: pickAllowed(values['type'] ?? null, SECURITY_EVENT_TYPES),
            severity: pickAllowed(values['severity'] ?? null, SEVERITIES),
            userId: filters.userId,
            from,
            to,
            page: 1,
          });
        }
      }}
      className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-[1fr_10rem_14rem_14rem_auto] lg:items-start"
    >
      <SelectField label="Type" name="type" defaultValue={filters.type ?? ''} options={TYPE_OPTIONS} />
      <SelectField label="Severity" name="severity" defaultValue={filters.severity ?? ''} options={SEVERITY_OPTIONS} />
      <TextField label="From" name="from" type="datetime-local" defaultValue={toLocalInput(filters.from)} {...TIME_LIMITS} />
      <TextField
        label="To"
        name="to"
        type="datetime-local"
        defaultValue={toLocalInput(filters.to)}
        error={rangeError ? 'Choose a time after From.' : undefined}
        {...TIME_LIMITS}
      />
      <Button type="submit" className="lg:mt-6">
        Apply
      </Button>
    </form>
  );
}

function EventDetails({ event }: { event: SecurityEvent }) {
  if (event.details === null && event.requestId === null) {
    return <span className="text-muted">-</span>;
  }
  return (
    <details>
      <summary className="min-h-11 cursor-pointer text-primary underline underline-offset-4 hover:text-primary-hover">Show details</summary>
      {event.requestId === null ? null : (
        <p className="break-all text-sm">
          <span className="text-muted">Request</span> <span className="font-mono">{event.requestId}</span>
        </p>
      )}
      {event.details === null ? null : (
        <pre className="mt-1 whitespace-pre-wrap break-all font-mono text-sm">{JSON.stringify(event.details, null, 2)}</pre>
      )}
    </details>
  );
}

function EventRow({ event, onUser }: { event: SecurityEvent; onUser: (userId: string) => void }) {
  const { user } = event;
  return (
    <tr className="border-t border-border">
      <td className={`${TD} whitespace-nowrap text-sm/6 tabular-nums`}>{formatTimestamp(event.createdAt)}</td>
      <td className={TD}>
        <span className="block break-words font-mono text-sm/6">{event.type}</span>
        <StatusBadge tone={SEVERITY_TONES[event.severity]}>{event.severity}</StatusBadge>
      </td>
      <td className={TD}>
        {user === null ? (
          <span className="text-muted">-</span>
        ) : (
          <button
            type="button"
            aria-label={`Show only events of ${user.displayName}`}
            onClick={() => onUser(user.id)}
            className="-my-2.5 break-words py-2.5 text-left text-primary underline underline-offset-4 hover:text-primary-hover"
          >
            {user.displayName}
          </button>
        )}
      </td>
      <td className={`${TD} break-all font-mono text-sm/6`}>{event.ip ?? '-'}</td>
      <td className={TD}>
        <EventDetails event={event} />
      </td>
    </tr>
  );
}

function EventsContent() {
  const params = useSearchParams();
  const router = useRouter();
  const filters = readEventFilters((name) => params.get(name));
  const list = usePagedList<SecurityEvent>(`${API_PATH}${listQuery(filters)}`);
  const data = list.data;
  const filtered = listQuery({ ...filters, page: 1 }) !== '';
  const userName = data?.items.find((event) => event.user?.id === filters.userId)?.user?.displayName ?? 'the selected user';

  const go = (next: EventFilters) => router.replace(`${BASE}${listQuery(next)}`);

  useExistingPage(data, filters.page, (page) => `${BASE}${listQuery({ ...filters, page })}`);

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Security events</h1>
      <FilterBar key={listQuery({ ...filters, page: 1 })} filters={filters} onApply={go} />
      {filters.userId === null ? null : (
        <div className="flex flex-wrap items-center gap-3">
          <p className="break-words">Only events of {userName}.</p>
          <Button type="button" variant="secondary" onClick={() => go({ ...filters, userId: null, page: 1 })}>
            Show all users
          </Button>
        </div>
      )}
      <p role="status" className="text-sm text-muted">
        {data === null ? '' : data.total === 1 ? '1 event' : `${data.total} events`}
      </p>
      {list.failure !== null ? (
        <ListFailure failure={list.failure} onRetry={list.refresh} />
      ) : (
        <TableScroll label="Security events">
          <table className="w-full min-w-[960px] border-collapse">
            <caption className="sr-only">Security events, newest first</caption>
            <thead>
              <tr>
                <th scope="col" className={TH}>When</th>
                <th scope="col" className={TH}>Event</th>
                <th scope="col" className={`${TH} min-w-36`}>User</th>
                <th scope="col" className={`${TH} min-w-36`}>IP</th>
                <th scope="col" className={`${TH} w-2/5`}>Details</th>
              </tr>
            </thead>
            {data === null ? (
              <TableSkeleton columns={COLUMNS} />
            ) : data.items.length === 0 ? (
              <EmptyRow columns={COLUMNS}>
                {filtered ? (
                  <span className="flex flex-col items-center gap-3">
                    No events match.
                    <Button type="button" variant="secondary" onClick={() => go(NO_EVENT_FILTERS)}>
                      Clear filters
                    </Button>
                  </span>
                ) : (
                  'No events yet.'
                )}
              </EmptyRow>
            ) : (
              <tbody>
                {data.items.map((event) => (
                  <EventRow key={event.id} event={event} onUser={(userId) => go({ ...filters, userId, page: 1 })} />
                ))}
              </tbody>
            )}
          </table>
        </TableScroll>
      )}
      {data === null ? null : (
        <Pagination page={filters.page} pageCount={pageCount(data.total, PAGE_SIZE)} onPage={(page) => go({ ...filters, page })} />
      )}
    </section>
  );
}

export default function AdminEventsPage() {
  return (
    <Suspense>
      <EventsContent />
    </Suspense>
  );
}
