export default function NotFound() {
  return (
    <section className="rounded-[var(--radius-card)] border border-border bg-surface p-6">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="mt-2 text-muted">The page you are looking for does not exist.</p>
      <a href="/" className="mt-4 inline-block text-primary underline hover:text-primary-hover">
        Back to auctions
      </a>
    </section>
  );
}
