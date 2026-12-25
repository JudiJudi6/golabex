'use client';

import { useState } from 'react';
import { AuctionImage, PhotoPlaceholder } from '@/components/auction-photo';
import type { Photo } from '@/lib/auctions';

type GalleryProps = { title: string; photos: Photo[]; onBroken: () => void };

const STEP_BUTTON =
  'flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-field)] border border-border bg-surface text-lg hover:bg-primary-soft';

export function Gallery({ title, photos, onBroken }: GalleryProps) {
  const [chosen, setChosen] = useState(0);
  const count = photos.length;
  const index = Math.min(chosen, Math.max(count - 1, 0));
  const current = photos[index];

  if (current === undefined) {
    return <PhotoPlaceholder className="rounded-[var(--radius-card)]" />;
  }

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
      <div className="overflow-hidden rounded-[var(--radius-card)] border border-border">
        <AuctionImage key={current.id} src={current.url} alt={`${title}, photo ${index + 1} of ${count}`} onBroken={onBroken} />
      </div>
      {count > 1 ? (
        <div className="flex items-center gap-2">
          <button type="button" aria-label="Previous photo" className={STEP_BUTTON} onClick={() => show(index - 1)}>
            <span aria-hidden="true">‹</span>
          </button>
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
          <button type="button" aria-label="Next photo" className={STEP_BUTTON} onClick={() => show(index + 1)}>
            <span aria-hidden="true">›</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
