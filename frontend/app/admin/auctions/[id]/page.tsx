'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { EmptyRow, ListFailure, TD, TH } from '@/components/admin-list';
import { Pagination, TableScroll, TableSkeleton } from '@/components/ui';
import { api } from '@/lib/api-client';
import type { AuctionDetail, Revision } from '@/lib/auctions';
import { formatDateTime } from '@/lib/format';
import { listQuery, PAGE_SIZE, pageCount, parsePage } from '@/lib/list-query';
import { ROLE_LABELS } from '@/lib/models';
import { describeRevision, titleFromHistory } from '@/lib/revisions';
import { usePagedList } from '@/lib/use-paged-list';

const COLUMNS = 3;
const LONG_TEXT = 160;
const LINK = 'flex min-h-11 items-center self-start text-primary underline underline-offset-4 hover:text-primary-hover';

function LongText({ value }: { value: string }) {
  const [open, setOpen] = useState(false);
  if (value === '') {
    return <span className="text-muted">(empty)</span>;
  }
  const long = value.length > LONG_TEXT || value.split('\n').length > 3;
  return (
    <>
      <span className={`whitespace-pre-wrap break-words ${long && !open ? 'line-clamp-3' : 'block'}`}>{value}</span>
      {long ? (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="min-h-11 text-primary underline underline-offset-4 hover:text-primary-hover"
        >
          {open ? 'Show less' : 'Show more'}
        </button>
      ) : null}
    </>
  );
}

function RevisionChanges({ changes }: { changes: unknown }) {
  return (
    <ul className="flex flex-col gap-3">
      {describeRevision(changes).map((entry, index) => (
        <li key={index} className="flex flex-col gap-1">
          <span className="break-words font-medium">{entry.summary}</span>
          {entry.facts.map((fact) => (
            <span key={fact} className="break-words text-sm">
              {fact}
            </span>
          ))}
          {entry.fieldChanges.map((change) => (
            <dl key={change.field} className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1 text-sm">
              <dt className="text-muted">Field</dt>
              <dd className="break-words">{change.field}</dd>
              <dt className="text-muted">Before</dt>
              <dd className="min-w-0">
                <LongText value={change.before} />
              </dd>
              <dt className="text-muted">After</dt>
              <dd className="min-w-0">
                <LongText value={change.after} />
              </dd>
            </dl>
          ))}
        </li>
      ))}
    </ul>
  );
}

function useAuctionTitle(id: string): string | null {
  const [title, setTitle] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .get<AuctionDetail>(`/auctions/${encodeURIComponent(id)}`)
      .then((detail) => {
        if (active) {
          setTitle(detail.title);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [id]);

  return title;
}

function HistoryContent() {
  const { id } = useParams<{ id: string }>();
  const base = `/admin/auctions/${encodeURIComponent(id)}`;
  const page = parsePage(useSearchParams().get('page'));
  const router = useRouter();
  const list = usePagedList<Revision>(`${base}/revisions${listQuery({ page })}`);
  const auctionTitle = useAuctionTitle(id);
  const data = list.data;
  const title = auctionTitle ?? (page === 1 && data !== null ? titleFromHistory(data.items) : null);

  useEffect(() => {
    if (data !== null && data.items.length === 0 && page > 1) {
      router.replace(`${base}${listQuery({ page: Math.min(page - 1, pageCount(data.total, PAGE_SIZE)) })}`);
    }
  }, [base, data, page, router]);

  return (
    <section className="flex flex-col gap-4">
      <Link href="/admin/auctions" className={LINK}>
        ← Auctions
      </Link>
      <h1 className="break-words text-2xl font-semibold">{title === null ? 'Auction history' : `History: ${title}`}</h1>
      {list.failure?.status === 404 ? (
        <p>This auction doesn&apos;t exist.</p>
      ) : list.failure !== null ? (
        <ListFailure failure={list.failure} onRetry={list.refresh} />
      ) : (
        <>
          <p role="status" className="text-sm text-muted">
            {data === null ? '' : data.total === 1 ? '1 change' : `${data.total} changes`}
          </p>
          <TableScroll label="Auction history">
            <table className="w-full min-w-[760px] border-collapse">
              <caption className="sr-only">Auction history, newest first</caption>
              <thead>
                <tr>
                  <th scope="col" className={TH}>When</th>
                  <th scope="col" className={TH}>Who</th>
                  <th scope="col" className={`${TH} w-3/5`}>Change</th>
                </tr>
              </thead>
              {data === null ? (
                <TableSkeleton columns={COLUMNS} />
              ) : data.items.length === 0 ? (
                <EmptyRow columns={COLUMNS}>No changes recorded.</EmptyRow>
              ) : (
                <tbody>
                  {data.items.map((revision) => (
                    <tr key={revision.id} className="border-t border-border">
                      <td className={`${TD} whitespace-nowrap text-sm tabular-nums`}>{formatDateTime(revision.createdAt)}</td>
                      <td className={`${TD} break-words`}>
                        {revision.actor.displayName} ({ROLE_LABELS[revision.actor.role]})
                      </td>
                      <td className={TD}>
                        <RevisionChanges changes={revision.changes} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              )}
            </table>
          </TableScroll>
          {data === null ? null : (
            <Pagination
              page={page}
              pageCount={pageCount(data.total, PAGE_SIZE)}
              onPage={(next) => router.replace(`${base}${listQuery({ page: next })}`)}
            />
          )}
        </>
      )}
    </section>
  );
}

export default function AuctionHistoryPage() {
  return (
    <Suspense>
      <HistoryContent />
    </Suspense>
  );
}
