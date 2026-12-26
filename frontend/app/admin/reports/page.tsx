'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useRef, useState } from 'react';
import { EmptyRow, ListFailure, TD, TH } from '@/components/admin-list';
import { AuctionStatusBadge } from '@/components/auction-photo';
import {
  type BadgeTone,
  Button,
  Dialog,
  FailureNotice,
  Notice,
  Pagination,
  StatusBadge,
  TableScroll,
  TableSkeleton,
  TextArea,
} from '@/components/ui';
import { api } from '@/lib/api-client';
import { AUCTION_STATUS_LABELS } from '@/lib/auctions';
import { formatDateTime } from '@/lib/format';
import { listQuery, PAGE_SIZE, pageCount, parsePage, pickAllowed } from '@/lib/list-query';
import { blockEffects, isBlockable } from '@/lib/moderation';
import { checkedReason, REASON_LENGTH, REASON_MESSAGES } from '@/lib/reason';
import { type AdminReport, REPORT_REASON_LABELS, REPORT_STATUS_LABELS, REPORT_STATUSES, type ReportStatus } from '@/lib/reports';
import { useExistingPage } from '@/lib/use-existing-page';
import { usePagedList } from '@/lib/use-paged-list';
import { useSubmit } from '@/lib/use-submit';

const DECISION_TONES: Readonly<Record<ReportStatus, BadgeTone>> = { OPEN: 'warning', DISMISSED: 'neutral', ACTION_TAKEN: 'danger' };
const EMPTY_TEXT: Readonly<Record<ReportStatus, string>> = {
  OPEN: 'No open reports.',
  DISMISSED: 'No dismissed reports.',
  ACTION_TAKEN: 'No auctions blocked after a report.',
};
const DONE_TEXT: Readonly<Record<Decision, string>> = {
  DISMISS: 'Report dismissed.',
  BLOCK_AUCTION: 'Auction blocked. The seller was emailed your reason.',
};
const COLUMNS = 6;
const BASE = '/admin/reports';

type Decision = 'DISMISS' | 'BLOCK_AUCTION';

function viewPath(status: ReportStatus, page: number): string {
  return `${BASE}${listQuery({ status: status === 'OPEN' ? null : status, page })}`;
}

function auctionPath(report: AdminReport): string {
  return `/auctions/${encodeURIComponent(report.auction.id)}`;
}

function ReportFields({ report }: { report: AdminReport }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-[max-content_1fr] sm:gap-y-2">
      <dt className="text-muted">Auction</dt>
      <dd className="break-words">
        <span className="block">
          {report.auction.title} ({AUCTION_STATUS_LABELS[report.auction.status]})
        </span>
        <a
          href={auctionPath(report)}
          target="_blank"
          rel="noopener"
          className="inline-flex min-h-11 items-center text-primary underline underline-offset-4 hover:text-primary-hover"
        >
          Open auction (new tab)
        </a>
      </dd>
      <dt className="text-muted">Reporter</dt>
      <dd className="break-words">{report.reporter.displayName}</dd>
      <dt className="text-muted">Reported</dt>
      <dd>{formatDateTime(report.createdAt)}</dd>
      <dt className="text-muted">Details</dt>
      <dd className="whitespace-pre-wrap break-words">{report.details ?? 'None given.'}</dd>
    </dl>
  );
}

type DecisionFormProps = { report: AdminReport; decision: Decision; onBack: () => void; onDecided: () => void };

function DecisionForm({ report, decision, onBack, onDecided }: DecisionFormProps) {
  const blocking = decision === 'BLOCK_AUCTION';
  const { pending, failure, errors, submit } = useSubmit(
    ({ note }) =>
      api.post(`${BASE}/${encodeURIComponent(report.id)}/resolve`, { action: decision, note: checkedReason(note, 'note') }),
    onDecided,
    REASON_MESSAGES,
  );
  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4" noValidate>
      {blocking ? <p>{blockEffects(report.auction.status)}</p> : null}
      <TextArea
        label={blocking ? 'Reason (sent to the seller)' : 'Note (visible to administrators only)'}
        hint={blocking ? "Don't mention the report or who sent it." : undefined}
        name="note"
        minLength={REASON_LENGTH.min}
        maxLength={REASON_LENGTH.max}
        required
        autoFocus
        error={errors['note']}
      />
      <FailureNotice failure={failure} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onBack}>
          Back
        </Button>
        <Button type="submit" variant={blocking ? 'danger' : 'primary'} disabled={pending}>
          {blocking ? (pending ? 'Blocking…' : 'Block auction') : pending ? 'Dismissing…' : 'Dismiss report'}
        </Button>
      </div>
    </form>
  );
}

function ReviewPanel({ report, onClose, onDecided }: { report: AdminReport; onClose: () => void; onDecided: (decision: Decision) => void }) {
  const [decision, setDecision] = useState<Decision | null>(null);
  const [backFrom, setBackFrom] = useState<Decision | null>(null);

  if (decision !== null) {
    return (
      <>
        <ReportFields report={report} />
        <DecisionForm
          key={decision}
          report={report}
          decision={decision}
          onBack={() => {
            setBackFrom(decision);
            setDecision(null);
          }}
          onDecided={() => onDecided(decision)}
        />
      </>
    );
  }
  return (
    <>
      <ReportFields report={report} />
      {report.auction.status === 'CANCELLED' ? <p>The auction is cancelled, so there&apos;s nothing to block.</p> : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        {isBlockable(report.auction.status) ? (
          <Button type="button" variant="secondary-danger" autoFocus={backFrom === 'BLOCK_AUCTION'} onClick={() => setDecision('BLOCK_AUCTION')}>
            Block auction
          </Button>
        ) : null}
        <Button type="button" autoFocus={backFrom === 'DISMISS'} onClick={() => setDecision('DISMISS')}>
          Dismiss
        </Button>
      </div>
    </>
  );
}

function ReportRow({ report, onReview }: { report: AdminReport; onReview: () => void }) {
  return (
    <tr className="border-t border-border">
      <td className={`${TD} max-w-64`}>
        <Link
          href={auctionPath(report)}
          className="line-clamp-2 break-words font-medium text-primary underline underline-offset-4 hover:text-primary-hover"
        >
          {report.auction.title}
        </Link>
        <span className="mt-1 block">
          <AuctionStatusBadge auction={{ status: report.auction.status, endsAt: null }} nowMs={0} />
        </span>
      </td>
      <td className={TD}>{REPORT_REASON_LABELS[report.reason]}</td>
      <td className={`${TD} max-w-64`}>
        {report.details === null ? <span className="text-muted">-</span> : <span className="line-clamp-2 break-words">{report.details}</span>}
      </td>
      <td className={`${TD} break-words`}>{report.reporter.displayName}</td>
      <td className={`${TD} whitespace-nowrap text-sm/6 tabular-nums`}>{formatDateTime(report.createdAt)}</td>
      <td className={TD}>
        {report.status === 'OPEN' ? (
          <Button type="button" variant="secondary" aria-label={`Review report about ${report.auction.title}`} onClick={onReview}>
            Review
          </Button>
        ) : (
          <span className="flex max-w-56 flex-col items-start gap-1">
            <StatusBadge tone={DECISION_TONES[report.status]}>{REPORT_STATUS_LABELS[report.status]}</StatusBadge>
            {report.resolvedBy === null ? null : <span className="text-sm text-muted">by {report.resolvedBy.displayName}</span>}
            {report.resolutionNote === null ? null : (
              <span title={report.resolutionNote} className="w-full truncate text-sm text-muted">
                {report.resolutionNote}
              </span>
            )}
          </span>
        )}
      </td>
    </tr>
  );
}

function ReportsContent() {
  const params = useSearchParams();
  const router = useRouter();
  const status = pickAllowed(params.get('status'), REPORT_STATUSES) ?? 'OPEN';
  const page = parsePage(params.get('page'));
  const list = usePagedList<AdminReport>(`${BASE}${listQuery({ status, page })}`);
  const [reviewing, setReviewing] = useState<AdminReport | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const data = list.data;

  useExistingPage(data, page, (next) => viewPath(status, next));

  return (
    <section className="flex flex-col gap-4">
      <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold">Reports</h1>
      <nav aria-label="Report status" className="flex gap-1 overflow-x-auto whitespace-nowrap border-b border-border">
        {REPORT_STATUSES.map((tab) => (
          <Link
            key={tab}
            href={viewPath(tab, 1)}
            replace
            aria-current={tab === status ? 'page' : undefined}
            onClick={() => setNotice(null)}
            className={`-mb-px flex min-h-11 items-center border-b-2 px-3 hover:text-primary ${
              tab === status ? 'border-primary text-primary' : 'border-transparent text-text'
            }`}
          >
            {REPORT_STATUS_LABELS[tab]}
          </Link>
        ))}
      </nav>
      <p role="status" className="text-sm text-muted">
        {data === null ? '' : data.total === 1 ? '1 report' : `${data.total} reports`}
      </p>
      {notice === null ? null : <Notice tone="success">{notice}</Notice>}
      {list.failure !== null ? (
        <ListFailure failure={list.failure} onRetry={list.refresh} />
      ) : (
        <TableScroll label="Reports">
          <table className="w-full min-w-[960px] border-collapse">
            <caption className="sr-only">{REPORT_STATUS_LABELS[status]} reports</caption>
            <thead>
              <tr>
                <th scope="col" className={`${TH} min-w-56`}>Auction</th>
                <th scope="col" className={TH}>Reason</th>
                <th scope="col" className={`${TH} min-w-56`}>Details</th>
                <th scope="col" className={TH}>Reporter</th>
                <th scope="col" className={TH}>Reported</th>
                <th scope="col" className={TH}>{status === 'OPEN' ? 'Action' : 'Decision'}</th>
              </tr>
            </thead>
            {data === null ? (
              <TableSkeleton columns={COLUMNS} />
            ) : data.items.length === 0 ? (
              <EmptyRow columns={COLUMNS}>{EMPTY_TEXT[status]}</EmptyRow>
            ) : (
              <tbody>
                {data.items.map((report) => (
                  <ReportRow
                    key={report.id}
                    report={report}
                    onReview={() => {
                      setNotice(null);
                      setReviewing(report);
                    }}
                  />
                ))}
              </tbody>
            )}
          </table>
        </TableScroll>
      )}
      {data === null ? null : (
        <Pagination page={page} pageCount={pageCount(data.total, PAGE_SIZE)} onPage={(next) => router.replace(viewPath(status, next))} />
      )}
      <Dialog
        open={reviewing !== null}
        title={reviewing === null ? '' : `Report: ${REPORT_REASON_LABELS[reviewing.reason]}`}
        returnFocus={notice === null ? undefined : heading}
        onClose={() => {
          setReviewing(null);
          list.refresh();
        }}
      >
        {reviewing === null ? null : (
          <ReviewPanel
            report={reviewing}
            onClose={() => setReviewing(null)}
            onDecided={(decision) => {
              setNotice(DONE_TEXT[decision]);
              setReviewing(null);
            }}
          />
        )}
      </Dialog>
    </section>
  );
}

export default function AdminReportsPage() {
  return (
    <Suspense>
      <ReportsContent />
    </Suspense>
  );
}
