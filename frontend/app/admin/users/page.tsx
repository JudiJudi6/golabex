'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { EmptyRow, ListFailure, TD, TH } from '@/components/admin-list';
import {
  type BadgeTone,
  Button,
  Dialog,
  FailureNotice,
  Notice,
  Pagination,
  SelectField,
  StatusBadge,
  TableScroll,
  TableSkeleton,
  TextArea,
  TextField,
} from '@/components/ui';
import { api, ApiFailure } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { listQuery, PAGE_SIZE, pageCount, parsePage, pickAllowed, SEARCH_MAX_LENGTH, searchTerm } from '@/lib/list-query';
import { type AdminUser, ROLE_LABELS, type Role, USER_STATUS_LABELS, type UserStatus } from '@/lib/models';
import { checkedReason, REASON_LENGTH, REASON_MESSAGES } from '@/lib/reason';
import { usePagedList } from '@/lib/use-paged-list';
import { formValues, useSubmit } from '@/lib/use-submit';

const ROLES: readonly Role[] = ['BUYER', 'BREEDER', 'ADMIN'];
const STATUSES: readonly UserStatus[] = ['ACTIVE', 'PENDING_VERIFICATION', 'BLOCKED'];
const STATUS_TONES: Readonly<Record<UserStatus, BadgeTone>> = {
  ACTIVE: 'success',
  PENDING_VERIFICATION: 'warning',
  BLOCKED: 'danger',
};
const COLUMNS = 6;
const BASE = '/admin/users';

type Filters = { q: string; role: Role | null; status: UserStatus | null; page: number };

function useFilters(): Filters {
  const params = useSearchParams();
  return {
    q: searchTerm(params.get('q')),
    role: pickAllowed(params.get('role'), ROLES),
    status: pickAllowed(params.get('status'), STATUSES),
    page: parsePage(params.get('page')),
  };
}

function FilterBar({ filters, onApply }: { filters: Filters; onApply: (next: Filters) => void }) {
  return (
    <form
      role="search"
      key={`${filters.q}|${filters.role}|${filters.status}`}
      onSubmit={(event) => {
        event.preventDefault();
        const values = formValues(new FormData(event.currentTarget));
        onApply({
          q: searchTerm(values['q'] ?? null),
          role: pickAllowed(values['role'] ?? null, ROLES),
          status: pickAllowed(values['status'] ?? null, STATUSES),
          page: 1,
        });
      }}
      className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_12rem_14rem_auto] md:items-end"
    >
      <TextField label="Search" name="q" type="search" defaultValue={filters.q} maxLength={SEARCH_MAX_LENGTH} placeholder="Email or name" />
      <SelectField
        label="Role"
        name="role"
        defaultValue={filters.role ?? ''}
        options={[{ value: '', label: 'Any role' }, ...ROLES.map((role) => ({ value: role, label: ROLE_LABELS[role] }))]}
      />
      <SelectField
        label="Status"
        name="status"
        defaultValue={filters.status ?? ''}
        options={[{ value: '', label: 'Any status' }, ...STATUSES.map((status) => ({ value: status, label: USER_STATUS_LABELS[status] }))]}
      />
      <Button type="submit">Search</Button>
    </form>
  );
}

function BlockForm({ user, onClose, onBlocked }: { user: AdminUser; onClose: () => void; onBlocked: (user: AdminUser) => void }) {
  const { pending, failure, errors, submit } = useSubmit(
    ({ reason }) => api.post<AdminUser>(`/admin/users/${encodeURIComponent(user.id)}/block`, { reason: checkedReason(reason) }),
    onBlocked,
    REASON_MESSAGES,
  );

  return (
    <>
      <p>
        This signs the user out of every device, stops them from signing in and blocks their live auctions. They get an email without
        your reason.
      </p>
      <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4" noValidate>
        <TextArea
          label="Reason (visible to administrators only)"
          name="reason"
          minLength={REASON_LENGTH.min}
          maxLength={REASON_LENGTH.max}
          required
          error={errors['reason']}
        />
        <FailureNotice failure={failure} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" disabled={pending}>
            {pending ? 'Blocking…' : 'Block user'}
          </Button>
        </div>
      </form>
    </>
  );
}

function UsersContent() {
  const filters = useFilters();
  const router = useRouter();
  const path = `${BASE}${listQuery(filters)}`;
  const list = usePagedList<AdminUser>(path);
  const [blocking, setBlocking] = useState<AdminUser | null>(null);
  const [unblockingId, setUnblockingId] = useState<string | null>(null);
  const [actionFailure, setActionFailure] = useState<ApiFailure | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const data = list.data;

  function go(next: Filters) {
    setNotice(null);
    setActionFailure(null);
    router.replace(`${BASE}${listQuery(next)}`);
  }

  useEffect(() => {
    if (data !== null && data.items.length === 0 && filters.page > 1) {
      router.replace(`${BASE}${listQuery({ ...filters, page: filters.page - 1 })}`);
    }
  }, [data, filters, router]);

  async function unblock(user: AdminUser) {
    setUnblockingId(user.id);
    setActionFailure(null);
    setNotice(null);
    try {
      const updated = await api.post<AdminUser>(`/admin/users/${encodeURIComponent(user.id)}/unblock`);
      list.replaceItem((item) => item.id === updated.id, updated);
      setNotice(
        updated.status === 'PENDING_VERIFICATION'
          ? `Unblocked. ${updated.email} still has to verify their email.`
          : `Unblocked ${updated.email}.`,
      );
    } catch (error) {
      setActionFailure(error instanceof ApiFailure ? error : new ApiFailure(0, 'INTERNAL_ERROR', null));
    } finally {
      setUnblockingId(null);
    }
  }

  const filtered = filters.q !== '' || filters.role !== null || filters.status !== null;

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Users</h1>
      <FilterBar filters={filters} onApply={go} />
      <p role="status" className="text-sm text-muted">
        {data === null ? '' : data.total === 1 ? '1 user' : `${data.total} users`}
      </p>
      {notice === null ? null : <Notice tone="success">{notice}</Notice>}
      <FailureNotice failure={actionFailure} />
      {list.failure !== null ? (
        <ListFailure failure={list.failure} onRetry={list.refresh} />
      ) : (
        <TableScroll label="Users">
          <table className="w-full min-w-[760px] border-collapse">
            <caption className="sr-only">Users</caption>
            <thead>
              <tr>
                <th scope="col" className={`${TH} min-w-56`}>User</th>
                <th scope="col" className={TH}>Role</th>
                <th scope="col" className={TH}>Status</th>
                <th scope="col" className={TH}>MFA</th>
                <th scope="col" className={TH}>Joined</th>
                <th scope="col" className={TH}>Action</th>
              </tr>
            </thead>
            {data === null ? (
              <TableSkeleton columns={COLUMNS} />
            ) : data.items.length === 0 ? (
              <EmptyRow columns={COLUMNS}>
                {filtered ? (
                  <span className="flex flex-col items-center gap-3">
                    No users match.
                    <Button type="button" variant="secondary" onClick={() => go({ q: '', role: null, status: null, page: 1 })}>
                      Clear filters
                    </Button>
                  </span>
                ) : (
                  'No users yet.'
                )}
              </EmptyRow>
            ) : (
              <tbody>
                {data.items.map((user) => (
                  <tr key={user.id} className="border-t border-border">
                    <td className={TD}>
                      <span className="block break-words font-medium">{user.displayName}</span>
                      <span className="block break-all text-sm text-muted">{user.email}</span>
                    </td>
                    <td className={TD}>{ROLE_LABELS[user.role]}</td>
                    <td className={TD}>
                      <StatusBadge tone={STATUS_TONES[user.status]}>{USER_STATUS_LABELS[user.status]}</StatusBadge>
                    </td>
                    <td className={TD}>{user.mfaEnabled ? 'On' : 'Off'}</td>
                    <td className={`${TD} whitespace-nowrap text-sm tabular-nums`}>{formatDateTime(user.createdAt)}</td>
                    <td className={TD}>
                      {user.role === 'ADMIN' ? (
                        <span>
                          <span aria-hidden="true">-</span>
                          <span className="sr-only">No actions for administrators</span>
                        </span>
                      ) : (
                        <Button
                          type="button"
                          variant={user.status === 'BLOCKED' ? 'secondary' : 'secondary-danger'}
                          aria-disabled={unblockingId === user.id}
                          aria-label={`${user.status === 'BLOCKED' ? 'Unblock' : 'Block'} ${user.email}`}
                          className="aria-disabled:opacity-60"
                          onClick={() => {
                            if (unblockingId !== null) {
                              return;
                            }
                            setNotice(null);
                            setActionFailure(null);
                            if (user.status === 'BLOCKED') {
                              void unblock(user);
                            } else {
                              setBlocking(user);
                            }
                          }}
                        >
                          {user.status === 'BLOCKED' ? (unblockingId === user.id ? 'Unblocking…' : 'Unblock') : 'Block'}
                        </Button>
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
        <Pagination page={filters.page} pageCount={pageCount(data.total, PAGE_SIZE)} onPage={(page) => go({ ...filters, page })} />
      )}
      <Dialog open={blocking !== null} title={`Block ${blocking?.email ?? ''}`} onClose={() => setBlocking(null)}>
        {blocking === null ? null : (
          <BlockForm
            user={blocking}
            onClose={() => setBlocking(null)}
            onBlocked={(updated) => {
              list.replaceItem((item) => item.id === updated.id, updated);
              setBlocking(null);
              setNotice(`Blocked ${updated.email}. Their sessions were signed out and live auctions blocked.`);
            }}
          />
        )}
      </Dialog>
    </section>
  );
}

export default function AdminUsersPage() {
  return (
    <Suspense>
      <UsersContent />
    </Suspense>
  );
}
