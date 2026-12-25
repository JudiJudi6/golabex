import type { ApiFailure } from './api-client';
import { PHOTO_LIMIT, PHOTO_MAX_BYTES, PHOTO_TYPES } from './auctions';

export type ChosenFile = { name: string; size: number; type: string };

const NOTHING = 'Nothing was uploaded.';
const PHOTO_FIELD = /^photos\[(\d+)\]$/;

function plural(count: number, word: string): string {
  return count === 1 ? `1 ${word}` : `${count} ${word}s`;
}

export function photoCountText(count: number): string {
  return `${count} of ${PHOTO_LIMIT} photos`;
}

export function formatFileSize(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function uploadLabel(count: number): string {
  return `Upload ${plural(count, 'photo')}`;
}

export function uploadingLabel(count: number): string {
  return `Uploading ${plural(count, 'photo')}…`;
}

export function addedText(count: number): string {
  return `${plural(count, 'photo')} added.`;
}

export function choiceProblem(files: readonly ChosenFile[], existing: number): string | null {
  const free = Math.max(PHOTO_LIMIT - existing, 0);
  if (files.length > free) {
    return `You can add ${free} more (limit ${PHOTO_LIMIT}).`;
  }
  const wrongType = files.find((file) => !(PHOTO_TYPES as readonly string[]).includes(file.type));
  if (wrongType !== undefined) {
    return `${wrongType.name} isn't a JPEG, PNG or WebP image.`;
  }
  const tooBig = files.find((file) => file.size > PHOTO_MAX_BYTES);
  if (tooBig !== undefined) {
    return `${tooBig.name} is larger than 5 MB.`;
  }
  return null;
}

function numberDetail(failure: ApiFailure, key: string): number | null {
  const value = failure.details[key];
  return typeof value === 'number' ? value : null;
}

export function uploadFailureText(failure: ApiFailure, files: readonly ChosenFile[]): string {
  if (failure.status === 413) {
    return `Each photo must be 5 MB or smaller. ${NOTHING}`;
  }
  switch (failure.code) {
    case 'INTERNAL_ERROR':
      return "We couldn't confirm the upload. Check the photos above before you try again.";
    case 'PHOTO_LIMIT': {
      const limit = numberDetail(failure, 'limit') ?? PHOTO_LIMIT;
      const existing = numberDetail(failure, 'existing') ?? limit;
      return `You can add ${Math.max(limit - existing, 0)} more (limit ${limit}). ${NOTHING}`;
    }
    case 'UNSUPPORTED_IMAGE': {
      const index = failure.fields.map((field) => PHOTO_FIELD.exec(field.field)).find((match) => match !== null)?.[1];
      const name = index === undefined ? undefined : files[Number(index)]?.name;
      return `${name ?? 'A file'} isn't a JPEG, PNG or WebP image. ${NOTHING}`;
    }
    case 'STORAGE_UNAVAILABLE':
      return `Photo storage is unavailable. ${NOTHING} Try again in a moment.`;
    case 'SERVICE_BUSY':
      return `The server is busy with other uploads. ${NOTHING} Try again in a moment.`;
    case 'TOO_MANY_REQUESTS': {
      const seconds = failure.retryAfterSeconds;
      const wait = seconds === null ? 'later' : `in about ${Math.max(1, Math.ceil(seconds / 60))} min`;
      return `Upload limit reached (20 per hour). Try again ${wait}. ${NOTHING}`;
    }
    default:
      return `${failure.message} ${NOTHING}`;
  }
}
