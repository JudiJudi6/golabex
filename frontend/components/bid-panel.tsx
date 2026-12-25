'use client';

import type { ReactNode, Ref, RefObject } from 'react';
import { BidForm } from '@/components/bid-form';
import { ButtonLink, Notice } from '@/components/ui';
import type { AuctionDetail } from '@/lib/auctions';
import type { AuctionPhase, BidAccess, PlacedBid } from '@/lib/bidding';
import { formatPln } from '@/lib/money';
import { loginPathFor } from '@/lib/next-path';

type BidPanelProps = {
  auction: AuctionDetail;
  access: BidAccess;
  phase: AuctionPhase;
  formRef: Ref<HTMLFormElement>;
  inputRef: RefObject<HTMLInputElement | null>;
  onPlaced: (placed: PlacedBid) => void;
  reload: () => Promise<AuctionDetail | null>;
};

export function BidPanel({ auction, access, phase, formRef, inputRef, onPlaced, reload }: BidPanelProps) {
  const outbid = auction.myAlias !== null && auction.isLeading === false;

  function content(): ReactNode {
    switch (access) {
      case 'guest':
        return <ButtonLink href={loginPathFor(`/auctions/${encodeURIComponent(auction.id)}`)}>Log in to bid</ButtonLink>;
      case 'admin':
        return <p className="text-sm text-muted">Administrators don&apos;t bid.</p>;
      case 'leading':
        return <Notice tone="success">You&apos;re the highest bidder.</Notice>;
      case 'maximum':
        return <p>This auction reached the maximum price. No more bids are possible.</p>;
      case 'open':
        return auction.minNextBid === null ? null : (
          <>
            {outbid ? <Notice tone="error">You&apos;ve been outbid. The price is now {formatPln(auction.currentPrice)}.</Notice> : null}
            <BidForm
              auctionId={auction.id}
              currentPrice={auction.currentPrice}
              minNextBid={auction.minNextBid}
              formRef={formRef}
              inputRef={inputRef}
              onPlaced={onPlaced}
              reload={reload}
            />
          </>
        );
      default:
        return null;
    }
  }

  const block = phase === 'closing' && auction.isOwner !== true ? <p className="font-medium">Auction is closing…</p> : content();
  if (block === null) {
    return null;
  }
  return (
    <div className="flex flex-col gap-3 border-t border-border pt-3">
      {block}
      {phase === 'closing' ? null : (
        <p className={`text-sm ${phase === 'ending' ? 'font-medium text-danger' : 'text-muted'}`}>
          Bids in the last 2 minutes extend the auction by 2 minutes.
        </p>
      )}
    </div>
  );
}
