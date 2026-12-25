import { ApiFailure } from './api-client';
import type { AuctionStatus } from './auctions';
import { pickAllowed } from './list-query';

export const REPORT_REASONS = ['FAKE_RING', 'FRAUD', 'INAPPROPRIATE_CONTENT', 'OTHER'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_STATUSES = ['OPEN', 'DISMISSED', 'ACTION_TAKEN'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const REPORT_REASON_LABELS: Readonly<Record<ReportReason, string>> = {
  FAKE_RING: 'Fake ring number',
  FRAUD: 'Fraud',
  INAPPROPRIATE_CONTENT: 'Inappropriate content',
  OTHER: 'Something else',
};

export const REPORT_STATUS_LABELS: Readonly<Record<ReportStatus, string>> = {
  OPEN: 'Open',
  DISMISSED: 'Dismissed',
  ACTION_TAKEN: 'Action taken',
};

export const REPORT_DETAILS_LENGTH = { min: 10, max: 1000 } as const;
export const REPORT_MESSAGES = { reason: 'Choose a reason.', details: 'Use 10-1000 characters.' };

type Person = { id: string; displayName: string };

export type AdminReport = {
  id: string;
  createdAt: string;
  reason: ReportReason;
  details: string | null;
  status: ReportStatus;
  resolutionNote: string | null;
  auction: { id: string; title: string; status: AuctionStatus };
  reporter: Person;
  resolvedBy: Person | null;
};

export type ReportBody = { reason: ReportReason; details?: string };

export function reportBody(values: Readonly<Partial<Record<string, string>>>): ReportBody {
  const reason = pickAllowed(values['reason'] ?? null, REPORT_REASONS);
  if (reason === null) {
    throw new ApiFailure(0, 'VALIDATION_FAILED', null, [{ field: 'reason', code: 'isEnum' }]);
  }
  const details = (values['details'] ?? '').trim();
  if (details === '' && reason !== 'OTHER') {
    return { reason };
  }
  if (details.length < REPORT_DETAILS_LENGTH.min || details.length > REPORT_DETAILS_LENGTH.max) {
    throw new ApiFailure(0, 'VALIDATION_FAILED', null, [{ field: 'details', code: 'isLength' }]);
  }
  return { reason, details };
}
