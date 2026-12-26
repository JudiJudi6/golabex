'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useRef, useState } from 'react';
import { EmptyRow, ListFailure, TD, TH } from '@/components/admin-list';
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
import { api, ApiFailure } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { listQuery, PAGE_SIZE, pageCount, parsePage, pickAllowed } from '@/lib/list-query';
import { type AdminApplication, APPLICATION_STATUS_LABELS, type ApplicationStatus } from '@/lib/models';
import { checkedReason, REASON_LENGTH, REASON_MESSAGES } from '@/lib/reason';
import { useExistingPage } from '@/lib/use-existing-page';
import { usePagedList } from '@/lib/use-paged-list';
import { useSubmit } from '@/lib/use-submit';

const STATUSES: readonly ApplicationStatus[] = ['PENDING', 'APPROVED', 'REJECTED'];
const STATUS_TONES: Readonly<Record<ApplicationStatus, BadgeTone>> = {
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'danger',
};
const EMPTY_TEXT: Readonly<Record<ApplicationStatus, string>> = {
  PENDING: 'No pending applications.',
  APPROVED: 'No approved applications.',
  REJECTED: 'No rejected applications.',
};
const COLUMNS = 6;
const BASE = '/admin/applications';

function viewPath(status: ApplicationStatus, page: number): string {
  return `${BASE}${listQuery({ status: status === 'PENDING' ? null : status, page })}`;
}

type Decided = { application: AdminApplication; approved: boolean };

function ApplicationFields({ application }: { application: AdminApplication }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-[max-content_1fr] sm:gap-y-2">
      <dt className="text-muted">Applicant</dt>
      <dd>
        <span className="block break-words">{application.applicant.displayName}</span>
        <span className="block break-all text-sm text-muted">{application.applicant.email}</span>
      </dd>
      <dt className="text-muted">Farm name</dt>
      <dd className="break-words">{application.farmName}</dd>
      <dt className="text-muted">Registry number</dt>
      <dd className="break-all font-mono">{application.registryNumber}</dd>
      <dt className="text-muted">Region</dt>
      <dd className="break-words">{application.region}</dd>
      <dt className="text-muted">Submitted</dt>
      <dd>{formatDateTime(application.createdAt)}</dd>
      <dt className="text-muted">Why they want to sell</dt>
      <dd className="whitespace-pre-wrap break-words">{application.motivation}</dd>
    </dl>
  );
}

function RejectForm({ application, onBack, onDecided }: { application: AdminApplication; onBack: () => void; onDecided: (decided: Decided) => void }) {
  const { pending, failure, errors, submit } = useSubmit(
    ({ reason }) =>
      api.post<AdminApplication>(`/admin/breeder-applications/${encodeURIComponent(application.id)}/reject`, {
        reason: checkedReason(reason),
      }),
    (result) => onDecided({ application: result, approved: false }),
    REASON_MESSAGES,
  );
  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4" noValidate>
      <TextArea
        label="Reason (sent to the applicant)"
        name="reason"
        minLength={REASON_LENGTH.min}
        maxLength={REASON_LENGTH.max}
        required
        autoFocus
        error={errors['reason']}
      />
      <FailureNotice failure={failure} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onBack}>
          Back
        </Button>
        <Button type="submit" variant="danger" disabled={pending}>
          {pending ? 'Rejecting…' : 'Reject application'}
        </Button>
      </div>
    </form>
  );
}

function ReviewPanel({ application, onClose, onDecided }: { application: AdminApplication; onClose: () => void; onDecided: (decided: Decided) => void }) {
  const [rejecting, setRejecting] = useState(false);
  const [backFromReject, setBackFromReject] = useState(false);
  const [approving, setApproving] = useState(false);
  const [failure, setFailure] = useState<ApiFailure | null>(null);

  async function approve() {
    setApproving(true);
    setFailure(null);
    try {
      const result = await api.post<AdminApplication>(`/admin/breeder-applications/${encodeURIComponent(application.id)}/approve`);
      onDecided({ application: result, approved: true });
    } catch (error) {
      setFailure(error instanceof ApiFailure ? error : new ApiFailure(0, 'INTERNAL_ERROR', null));
    } finally {
      setApproving(false);
    }
  }

  return (
    <>
      <ApplicationFields application={application} />
      {rejecting ? (
        <RejectForm application={application} onBack={() => {
            setRejecting(false);
            setBackFromReject(true);
          }} onDecided={onDecided} />
      ) : (
        <>
          <FailureNotice failure={failure} />
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="button" variant="secondary-danger" autoFocus={backFromReject} onClick={() => setRejecting(true)}>
              Reject
            </Button>
            <Button type="button" disabled={approving} onClick={() => void approve()}>
              {approving ? 'Approving…' : 'Approve'}
            </Button>
          </div>
        </>
      )}
    </>
  );
}

function ApplicationsContent() {
  const params = useSearchParams();
  const router = useRouter();
  const status = pickAllowed(params.get('status'), STATUSES) ?? 'PENDING';
  const page = parsePage(params.get('page'));
  const list = usePagedList<AdminApplication>(`/admin/breeder-applications${listQuery({ status, page })}`);
  const [reviewing, setReviewing] = useState<AdminApplication | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const data = list.data;

  useExistingPage(data, page, (next) => viewPath(status, next));

  return (
    <section className="flex flex-col gap-4">
      <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold">Breeder applications</h1>
      <nav aria-label="Application status" className="flex gap-1 overflow-x-auto whitespace-nowrap border-b border-border">
        {STATUSES.map((tab) => (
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
            {APPLICATION_STATUS_LABELS[tab]}
          </Link>
        ))}
      </nav>
      <p role="status" className="text-sm text-muted">
        {data === null ? '' : data.total === 1 ? '1 application' : `${data.total} applications`}
      </p>
      {notice === null ? null : <Notice tone="success">{notice}</Notice>}
      {list.failure !== null ? (
        <ListFailure failure={list.failure} onRetry={list.refresh} />
      ) : (
        <TableScroll label="Breeder applications">
          <table className="w-full min-w-[760px] border-collapse">
            <caption className="sr-only">{APPLICATION_STATUS_LABELS[status]} breeder applications</caption>
            <thead>
              <tr>
                <th scope="col" className={`${TH} min-w-56`}>Applicant</th>
                <th scope="col" className={`${TH} min-w-40`}>Farm</th>
                <th scope="col" className={`${TH} min-w-36`}>Registry no.</th>
                <th scope="col" className={`${TH} min-w-32`}>Region</th>
                <th scope="col" className={TH}>Submitted</th>
                <th scope="col" className={TH}>{status === 'PENDING' ? 'Action' : 'Decision'}</th>
              </tr>
            </thead>
            {data === null ? (
              <TableSkeleton columns={COLUMNS} />
            ) : data.items.length === 0 ? (
              <EmptyRow columns={COLUMNS}>{EMPTY_TEXT[status]}</EmptyRow>
            ) : (
              <tbody>
                {data.items.map((application) => (
                  <tr key={application.id} className="border-t border-border">
                    <td className={TD}>
                      <span className="block break-words font-medium">{application.applicant.displayName}</span>
                      <span className="block break-all text-sm text-muted">{application.applicant.email}</span>
                    </td>
                    <td className={`${TD} max-w-48 break-words`}>{application.farmName}</td>
                    <td className={`${TD} break-all font-mono text-sm/6`}>{application.registryNumber}</td>
                    <td className={`${TD} break-words`}>{application.region}</td>
                    <td className={`${TD} whitespace-nowrap text-sm/6 tabular-nums`}>{formatDateTime(application.createdAt)}</td>
                    <td className={TD}>
                      {application.status === 'PENDING' ? (
                        <Button
                          type="button"
                          variant="secondary"
                          aria-label={`Review application from ${application.applicant.email}`}
                          onClick={() => {
                            setNotice(null);
                            setReviewing(application);
                          }}
                        >
                          Review
                        </Button>
                      ) : (
                        <span className="flex max-w-56 flex-col items-start gap-1">
                          <StatusBadge tone={STATUS_TONES[application.status]}>{APPLICATION_STATUS_LABELS[application.status]}</StatusBadge>
                          {application.decisionReason === null ? null : (
                            <span title={application.decisionReason} className="line-clamp-3 break-words text-sm text-muted">
                              {application.decisionReason}
                            </span>
                          )}
                        </span>
                      )}
                    </td>
                  </tr>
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
        title={`Application from ${reviewing?.applicant.displayName ?? ''}`}
        returnFocus={notice === null ? undefined : heading}
        onClose={() => {
          setReviewing(null);
          list.refresh();
        }}
      >
        {reviewing === null ? null : (
          <ReviewPanel
            application={reviewing}
            onClose={() => setReviewing(null)}
            onDecided={({ application, approved }) => {
              setNotice(
                approved
                  ? `Approved. ${application.applicant.displayName} is now a breeder.`
                  : `Rejected. ${application.applicant.displayName} was emailed the reason.`,
              );
              setReviewing(null);
            }}
          />
        )}
      </Dialog>
    </section>
  );
}

export default function AdminApplicationsPage() {
  return (
    <Suspense>
      <ApplicationsContent />
    </Suspense>
  );
}
