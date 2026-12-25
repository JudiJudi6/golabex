import Link from 'next/link';
import { Button, FailureNotice } from '@/components/ui';
import type { ApiFailure } from '@/lib/api-client';

export function AuctionUnavailable() {
  return (
    <section className="mx-auto flex max-w-md flex-col items-start gap-3 rounded-[var(--radius-card)] border border-border bg-surface p-6">
      <h1 className="text-2xl font-semibold">This auction is not available</h1>
      <Link href="/" className="flex min-h-11 items-center text-primary underline underline-offset-4 hover:text-primary-hover">
        Browse auctions
      </Link>
    </section>
  );
}

export function AuctionFailure({ failure, onRetry }: { failure: ApiFailure; onRetry: () => void }) {
  if (failure.status === 404 || failure.status === 400) {
    return <AuctionUnavailable />;
  }
  return (
    <section className="flex max-w-md flex-col items-start gap-3">
      <p>Couldn&apos;t load this auction.</p>
      <FailureNotice failure={failure} />
      <Button type="button" variant="secondary" onClick={onRetry}>
        Try again
      </Button>
    </section>
  );
}
