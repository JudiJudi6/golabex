import type { VisibleStatus } from './auctions';

const NEVER_PUBLIC: readonly VisibleStatus[] = ['DRAFT', 'CANCELLED'];

const EFFECT_ON_SALE: Partial<Record<VisibleStatus, string>> = {
  ACTIVE: 'Bidding stops.',
  AWAITING_PAYMENT: 'The winner can no longer pay and gets an email without your reason.',
  PAID: 'The payment stays as it is. A refund has to be made in Stripe.',
};

export function isBlockable(status: VisibleStatus): boolean {
  return status !== 'BLOCKED' && !NEVER_PUBLIC.includes(status);
}

export function blockEffects(status: VisibleStatus): string {
  const everyone =
    'The auction disappears for everyone except the seller, and its open reports are closed. The seller gets an email with your reason.';
  const undo = status === 'ACTIVE' ? 'You can unblock it only until it ends.' : "This can't be undone.";
  return [everyone, EFFECT_ON_SALE[status], undo].filter((sentence) => sentence !== undefined).join(' ');
}

export type ModerationChoice = 'block' | 'unblock' | 'ended' | 'none';

export function moderationChoice(auction: { status: VisibleStatus; endsAt: string | null }, nowMs: number): ModerationChoice {
  if (isBlockable(auction.status)) {
    return 'block';
  }
  if (auction.status !== 'BLOCKED') {
    return 'none';
  }
  return auction.endsAt !== null && Date.parse(auction.endsAt) > nowMs ? 'unblock' : 'ended';
}
