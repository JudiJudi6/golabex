'use client';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section className="rounded-[var(--radius-card)] border border-border bg-surface p-6">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="mt-2 text-muted">Please try again.</p>
      <button
        type="button"
        onClick={reset}
        className="mt-4 rounded-[var(--radius-field)] bg-primary px-4 py-2 font-medium text-white hover:bg-primary-hover"
      >
        Try again
      </button>
    </section>
  );
}
