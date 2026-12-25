'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { AuctionImage } from '@/components/auction-photo';
import { Button, Notice } from '@/components/ui';
import { api, ApiFailure } from '@/lib/api-client';
import { type AuctionDetail, type Photo, PHOTO_LIMIT, PHOTO_TYPES } from '@/lib/auctions';
import {
  addedText,
  choiceProblem,
  formatFileSize,
  photoCountText,
  uploadFailureText,
  uploadingLabel,
  uploadLabel,
} from '@/lib/photo-upload';

type PhotoManagerProps = {
  auction: Pick<AuctionDetail, 'id' | 'title' | 'photos'>;
  onPhotos: (photos: Photo[]) => void;
  onConflict: (failure: ApiFailure) => void;
  onStale: () => void;
  onBroken: () => void;
};

const UPLOADING = 'upload';

function toFailure(error: unknown): ApiFailure {
  return error instanceof ApiFailure ? error : new ApiFailure(0, 'INTERNAL_ERROR', null);
}

function isConflict(failure: ApiFailure): boolean {
  return failure.status === 404 || (failure.status === 409 && failure.code !== 'PHOTO_LIMIT');
}

export function PhotoManager({ auction, onPhotos, onConflict, onStale, onBroken }: PhotoManagerProps) {
  const { photos } = auction;
  const path = `/auctions/${encodeURIComponent(auction.id)}/photos`;
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const grid = useRef<HTMLUListElement>(null);
  const focusAfterRemoval = useRef<number | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const full = photos.length >= PHOTO_LIMIT;
  const problem = choiceProblem(files, photos.length);

  useEffect(() => {
    const index = focusAfterRemoval.current;
    if (index !== null) {
      focusAfterRemoval.current = null;
      (grid.current?.querySelectorAll('button')[index] ?? input.current)?.focus();
    }
  }, [photos]);

  function start(task: string) {
    setBusy(task);
    setError(null);
    setDone(null);
  }

  async function upload() {
    const form = new FormData();
    for (const file of files) {
      form.append('photos', file);
    }
    start(UPLOADING);
    try {
      const result = await api.postForm<{ photos: Photo[] }>(path, form);
      onPhotos(result.photos);
      setDone(addedText(files.length));
      setFiles([]);
      if (input.current !== null) {
        input.current.value = '';
      }
    } catch (caught) {
      const failure = toFailure(caught);
      if (isConflict(failure)) {
        onConflict(failure);
      } else {
        setError(uploadFailureText(failure, files));
        if (failure.code === 'PHOTO_LIMIT' || failure.code === 'INTERNAL_ERROR') {
          onStale();
        }
      }
    } finally {
      setBusy(null);
    }
  }

  async function remove(photo: Photo, index: number) {
    start(photo.id);
    try {
      await api.delete(`${path}/${encodeURIComponent(photo.id)}`);
      focusAfterRemoval.current = index;
      onPhotos(photos.filter((other) => other.id !== photo.id));
      setDone('Photo removed.');
    } catch (caught) {
      const failure = toFailure(caught);
      if (isConflict(failure)) {
        onConflict(failure);
      } else {
        setError(failure.message);
      }
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted tabular-nums">{photoCountText(photos.length)}</p>
      {photos.length === 0 ? (
        <p>No photos yet. Listings with photos get more bids.</p>
      ) : (
        <ul ref={grid} className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {photos.map((photo, index) => (
            <li key={photo.id} className="flex flex-col gap-2">
              <div className="relative overflow-hidden rounded-[var(--radius-field)] border border-border">
                <AuctionImage src={photo.url} alt={`${auction.title}, photo ${index + 1} of ${photos.length}`} onBroken={onBroken} />
                {index === 0 ? (
                  <span className="absolute left-2 top-2 rounded-full border border-border bg-surface px-2 py-0.5 text-sm font-medium">Cover</span>
                ) : null}
              </div>
              <Button
                type="button"
                variant="secondary-danger"
                aria-label={busy === photo.id ? `Removing photo ${index + 1}…` : `Remove photo ${index + 1}`}
                disabled={busy !== null}
                onClick={() => void remove(photo, index)}
              >
                {busy === photo.id ? 'Removing…' : 'Remove'}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-col gap-1">
        <label htmlFor={inputId} className="text-sm font-medium">
          Choose photos
        </label>
        <input
          ref={input}
          id={inputId}
          type="file"
          multiple
          accept={PHOTO_TYPES.join(',')}
          disabled={full || busy !== null}
          aria-describedby={`${inputId}-hint`}
          onChange={(event) => {
            setFiles(Array.from(event.target.files ?? []));
            setError(null);
            setDone(null);
          }}
          className="min-h-11 w-full rounded-[var(--radius-field)] border border-border bg-surface p-2 disabled:opacity-60"
        />
        <p id={`${inputId}-hint`} className="text-sm text-muted">
          {full
            ? 'Photo limit reached. Remove a photo to add another.'
            : 'JPEG, PNG or WebP, up to 5 MB each. The first photo is the cover. Location data is removed.'}
        </p>
      </div>
      {files.length === 0 ? null : (
        <>
          <ul aria-label="Chosen files" className="flex flex-col gap-1 text-sm">
            {files.map((file, index) => (
              <li key={index} className="flex justify-between gap-4">
                <span className="min-w-0 break-all">{file.name}</span>
                <span className="shrink-0 text-muted tabular-nums">{formatFileSize(file.size)}</span>
              </li>
            ))}
          </ul>
          <Button type="button" className="self-start" disabled={busy !== null || problem !== null} onClick={() => void upload()}>
            {busy === UPLOADING ? uploadingLabel(files.length) : uploadLabel(files.length)}
          </Button>
        </>
      )}
      <p role="status" className={done === null ? 'sr-only' : 'text-success'}>
        {busy === UPLOADING ? uploadingLabel(files.length) : done}
      </p>
      {error === null && problem === null ? null : <Notice tone="error">{error ?? problem}</Notice>}
    </div>
  );
}
