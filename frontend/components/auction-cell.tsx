import Link from 'next/link';
import { AuctionImage } from '@/components/auction-photo';
import type { AuctionSummary } from '@/lib/auctions';

type AuctionCellProps = { auction: Pick<AuctionSummary, 'id' | 'title' | 'coverPhotoUrl'>; linked: boolean; ringNumber?: string };

export function AuctionCell({ auction, linked, ringNumber }: AuctionCellProps) {
  return (
    <div className="flex items-start gap-3">
      <div className="w-16 shrink-0 overflow-hidden rounded-[var(--radius-field)]">
        <AuctionImage src={auction.coverPhotoUrl} alt="" />
      </div>
      <div className="min-w-0">
        {linked ? (
          <Link
            href={`/auctions/${encodeURIComponent(auction.id)}`}
            className="line-clamp-2 break-words font-medium text-primary underline underline-offset-4 hover:text-primary-hover"
          >
            {auction.title}
          </Link>
        ) : (
          <span className="line-clamp-2 break-words font-medium">{auction.title}</span>
        )}
        {ringNumber === undefined ? null : <span className="block font-mono text-sm text-muted">{ringNumber}</span>}
      </div>
    </div>
  );
}
