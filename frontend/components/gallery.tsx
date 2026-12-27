'use client';

import { useState } from 'react';
import { AuctionImage, PhotoPlaceholder } from '@/components/auction-photo';
import { Button, Dialog } from '@/components/ui';
import type { Photo } from '@/lib/auctions';

type GalleryProps = { title: string; photos: Photo[]; onBroken: () => void };

function StepButton({ label, glyph, onClick }: { label: string; glyph: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-field)] border border-border bg-surface text-lg hover:bg-primary-soft"
    >
      <span aria-hidden="true">{glyph}</span>
    </button>
  );
}

export function Gallery({ title, photos, onBroken }: GalleryProps) {
  const [chosen, setChosen] = useState(0);
  const [enlarged, setEnlarged] = useState(false);
  const count = photos.length;
  const index = Math.min(chosen, Math.max(count - 1, 0));
  const current = photos[index];

  if (current === undefined) {
    return <PhotoPlaceholder className="rounded-[var(--radius-card)]" />;
  }

  const alt = `${title}, photo ${index + 1} of ${count}`;
  const show = (next: number) => setChosen((next + count) % count);

  return (
    <div
      role="group"
      aria-label={`Photos of ${title}`}
      className="flex flex-col gap-2"
      onKeyDown={(event) => {
        if (count > 1 && event.key === 'ArrowLeft') {
          event.preventDefault();
          show(index - 1);
        } else if (count > 1 && event.key === 'ArrowRight') {
          event.preventDefault();
          show(index + 1);
        }
      }}
    >
      <button
        type="button"
        aria-label={`Open full photo ${index + 1} of ${count}`}
        aria-haspopup="dialog"
        onClick={() => setEnlarged(true)}
        className="block w-full cursor-zoom-in overflow-hidden rounded-[var(--radius-card)] border border-border"
      >
        <AuctionImage key={current.id} src={current.url} alt={alt} onBroken={onBroken} />
      </button>
      {count > 1 ? (
        <div className="flex items-center gap-2">
          <StepButton label="Previous photo" glyph="‹" onClick={() => show(index - 1)} />
          <ul className="flex min-w-0 flex-1 gap-2 overflow-x-auto">
            {photos.map((photo, position) => (
              <li key={photo.id} className="w-20 shrink-0">
                <button
                  type="button"
                  aria-label={`Show photo ${position + 1} of ${count}`}
                  aria-current={position === index ? 'true' : undefined}
                  onClick={() => setChosen(position)}
                  className={`block w-full overflow-hidden rounded-[var(--radius-field)] border-2 ${
                    position === index ? 'border-primary' : 'border-transparent'
                  }`}
                >
                  <AuctionImage src={photo.url} alt="" />
                </button>
              </li>
            ))}
          </ul>
          <StepButton label="Next photo" glyph="›" onClick={() => show(index + 1)} />
        </div>
      ) : null}
      <Dialog open={enlarged} title={title} lightbox onClose={() => setEnlarged(false)}>
        <AuctionImage key={current.id} src={current.url} alt={alt} uncropped onBroken={onBroken} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          {count > 1 ? (
            <div className="flex items-center gap-2">
              <StepButton label="Previous photo" glyph="‹" onClick={() => show(index - 1)} />
              <p role="status" className="text-sm text-muted tabular-nums">
                {index + 1} of {count}
              </p>
              <StepButton label="Next photo" glyph="›" onClick={() => show(index + 1)} />
            </div>
          ) : null}
          <Button type="button" variant="secondary" className="ml-auto" onClick={() => setEnlarged(false)}>
            Close
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
