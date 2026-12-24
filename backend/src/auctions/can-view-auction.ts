import type { AuthUser } from '../common/auth/auth-user.js';
import type { AuctionStatus } from '../generated/prisma/client.js';

export type AuctionViewer = Pick<AuthUser, 'id' | 'role' | 'mfa'> | undefined;

export function canViewAuction(auction: { status: AuctionStatus; sellerId: string }, viewer: AuctionViewer): boolean {
  const isOwner = viewer !== undefined && viewer.id === auction.sellerId;
  switch (auction.status) {
    case 'DRAFT':
      return isOwner;
    case 'BLOCKED':
    case 'CANCELLED':
      return isOwner || (viewer?.role === 'ADMIN' && viewer.mfa);
    default:
      return true;
  }
}
