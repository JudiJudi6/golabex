import Link from 'next/link';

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
