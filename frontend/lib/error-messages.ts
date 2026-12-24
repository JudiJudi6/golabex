export const codeToMessage = {
  VALIDATION_FAILED: 'Some fields need your attention.',
  INVALID_TOKEN: 'This link is invalid or has expired.',
  UNAUTHENTICATED: 'Please sign in to continue.',
  INVALID_CREDENTIALS: 'Invalid email or password.',
  FORBIDDEN: 'You are not allowed to do this.',
  MFA_REQUIRED: 'Set up two-factor authentication to continue.',
  ORIGIN_REJECTED: 'The request was blocked by a security check.',
  EMAIL_NOT_VERIFIED: 'Confirm your email address before signing in.',
  NOT_FOUND: 'This page or item is not available.',
  CONFLICT: 'This already exists.',
  BID_TOO_LOW: 'Your bid is below the minimum.',
  BID_TOO_HIGH: 'Your bid is above the maximum.',
  ALREADY_LEADING: "You're already the highest bidder.",
  OWN_AUCTION: 'You cannot do this on your own auction.',
  AUCTION_ENDED: 'The auction has ended.',
  AUCTION_NOT_ACTIVE: 'The auction is not active.',
  AUCTION_HAS_BIDS: 'Locked: the auction has bids.',
  AUCTION_NOT_DRAFT: 'The auction is no longer a draft.',
  PHOTO_LIMIT: 'You can add up to 5 photos.',
  RING_NUMBER_TAKEN: 'This ring number is already in use.',
  APPLICATION_OPEN: 'Your breeder application is pending.',
  REPORT_OPEN: 'You already reported this auction.',
  MFA_ALREADY_ENABLED: 'Two-factor authentication is already on.',
  MFA_NOT_ENABLED: 'Two-factor authentication is already off.',
  MFA_SETUP_REQUIRED: 'Start the setup again.',
  PAYMENT_NOT_PENDING: 'The payment window is closed.',
  PAYMENT_WINDOW_CLOSING: 'The payment window is about to close.',
  UNBLOCK_AFTER_END: 'The auction cannot be unblocked after its end time.',
  PAYLOAD_TOO_LARGE: 'The upload is too large.',
  UNSUPPORTED_MEDIA_TYPE: 'This content type is not supported.',
  UNSUPPORTED_IMAGE: 'Use a JPEG, PNG or WebP image.',
  TOO_MANY_REQUESTS: 'Too many attempts. Wait a moment and try again.',
  INTERNAL_ERROR: 'Something went wrong.',
  SERVICE_BUSY: 'The service is busy. Try again in a few seconds.',
  PAYMENT_PROVIDER_UNAVAILABLE: 'The payment provider is unavailable. Try again.',
  STORAGE_UNAVAILABLE: 'Photo storage is unavailable. Try again.',
} as const;

export type ErrorCodeName = keyof typeof codeToMessage;

export function isErrorCode(value: unknown): value is ErrorCodeName {
  return typeof value === 'string' && Object.hasOwn(codeToMessage, value);
}
