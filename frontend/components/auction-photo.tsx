'use client';

import { useState } from 'react';
import { StatusBadge } from '@/components/ui';
import { type AuctionSummary, displayStatus } from '@/lib/auctions';

export function PhotoPlaceholder({ className = '' }: { className?: string }) {
  return (
    <div role="img" aria-label="No photo" className={`flex aspect-[4/3] items-center justify-center bg-primary-soft ${className}`}>
      <svg viewBox="0 0 64 48" aria-hidden="true" className="w-1/4 max-w-24 fill-primary/40">
        <path d="M46 10a6 6 0 0 1 5.6 3.9L58 16l-6.2 1.6A16 16 0 0 1 38 34l10 8H33l-4-4c-9.5 0-17-4.8-19-11l-6-4 7-.5C14 16 22 13 30 15a13 13 0 0 1 10-4.5c2 0 4 .5 6-.5z" />
      </svg>
    </div>
  );
}

type AuctionImageProps = {
  src: string | null;
  alt: string;
  className?: string;
  uncropped?: boolean;
  onBroken?: () => void;
};

const CROPPED = 'aspect-[4/3] w-full object-cover object-[50%_10%]';
const UNCROPPED = 'mx-auto max-h-[65vh] max-w-full';

export function AuctionImage({ src, alt, className = '', uncropped = false, onBroken }: AuctionImageProps) {
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null);

  if (src === null || src === brokenSrc) {
    return <PhotoPlaceholder className={className} />;
  }
  return (
    <img
      src={src}
      alt={alt}
      className={`bg-primary-soft ${uncropped ? UNCROPPED : CROPPED} ${className}`}
      onError={() => {
        setBrokenSrc(src);
        onBroken?.();
      }}
    />
  );
}

export function AuctionStatusBadge({ auction, nowMs }: { auction: Pick<AuctionSummary, 'status' | 'endsAt'>; nowMs: number }) {
  const status = displayStatus(auction, nowMs);
  return <StatusBadge tone={status.tone}>{status.label}</StatusBadge>;
}
