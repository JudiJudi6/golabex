import type { AuthUser } from '../common/auth/auth-user.js';
import type { AuctionStatus } from '../generated/prisma/client.js';

export type AuctionViewer = Pick<AuthUser, 'id' | 'role' | 'mfa'> | undefined;

type PaymentStatus = Extract<AuctionStatus, 'AWAITING_PAYMENT' | 'PAID' | 'UNPAID'>;

export type PublicStatus = Exclude<AuctionStatus, PaymentStatus> | 'ENDED';

export type VisibleStatus = AuctionStatus | PublicStatus;

function isAdminWithMfa(viewer: AuctionViewer): boolean {
  return viewer?.role === 'ADMIN' && viewer.mfa;
}

export function canViewAuction(auction: { status: AuctionStatus; sellerId: string }, viewer: AuctionViewer): boolean {
  const isOwner = viewer !== undefined && viewer.id === auction.sellerId;
  switch (auction.status) {
    case 'DRAFT':
      return isOwner;
    case 'BLOCKED':
    case 'CANCELLED':
      return isOwner || isAdminWithMfa(viewer);
    default:
      return true;
  }
}

export function publicStatus(status: AuctionStatus): PublicStatus {
  switch (status) {
    case 'AWAITING_PAYMENT':
    case 'PAID':
    case 'UNPAID':
      return 'ENDED';
    default:
      return status;
  }
}

export function visibleStatus(
  auction: { status: AuctionStatus; sellerId: string; highestBidderId: string | null },
  viewer: AuctionViewer,
): VisibleStatus {
  const isParticipant = viewer !== undefined && (viewer.id === auction.sellerId || viewer.id === auction.highestBidderId);
  return isParticipant || isAdminWithMfa(viewer) ? auction.status : publicStatus(auction.status);
}
