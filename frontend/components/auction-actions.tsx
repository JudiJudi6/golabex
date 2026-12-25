'use client';

import { useState } from 'react';
import { Button, Dialog, FailureNotice } from '@/components/ui';
import { api, ApiFailure } from '@/lib/api-client';
import type { AuctionDetail } from '@/lib/auctions';

type ActionProps = {
  auction: Pick<AuctionDetail, 'id' | 'durationHours' | 'status'>;
  onDone: (auction: AuctionDetail) => void;
  onConflict: (failure: ApiFailure) => void;
  disabled?: boolean;
};

function useAction(run: () => Promise<AuctionDetail>, onDone: (auction: AuctionDetail) => void, onConflict: (failure: ApiFailure) => void) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<ApiFailure | null>(null);

  async function confirm() {
    setPending(true);
    setFailure(null);
    try {
      const result = await run();
      setOpen(false);
      onDone(result);
    } catch (error) {
      const apiFailure = error instanceof ApiFailure ? error : new ApiFailure(0, 'INTERNAL_ERROR', null);
      if (apiFailure.status === 409 || apiFailure.status === 404) {
        setOpen(false);
        onConflict(apiFailure);
      } else {
        setFailure(apiFailure);
      }
    } finally {
      setPending(false);
    }
  }

  return { open, setOpen, pending, failure, confirm, close: () => setFailure(null) };
}

export function PublishAction({ auction, onDone, onConflict, disabled = false }: ActionProps) {
  const action = useAction(() => api.post<AuctionDetail>(`/auctions/${encodeURIComponent(auction.id)}/publish`), onDone, onConflict);
  return (
    <>
      <Button type="button" disabled={disabled} onClick={() => action.setOpen(true)}>
        Publish auction
      </Button>
      <Dialog
        open={action.open}
        title="Publish this auction?"
        onClose={() => {
          action.setOpen(false);
          action.close();
        }}
      >
        <p>
          It goes live now and ends {auction.durationHours} hours later. You can edit the title, description and photos until the
          first bid. Pigeon data and the starting price can&apos;t change.
        </p>
        <FailureNotice failure={action.failure} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => action.setOpen(false)}>
            Not yet
          </Button>
          <Button type="button" disabled={action.pending} onClick={() => void action.confirm()}>
            {action.pending ? 'Publishing…' : 'Publish auction'}
          </Button>
        </div>
      </Dialog>
    </>
  );
}

export function CancelAction({ auction, onDone, onConflict }: Omit<ActionProps, 'disabled'>) {
  const action = useAction(() => api.post<AuctionDetail>(`/auctions/${encodeURIComponent(auction.id)}/cancel`), onDone, onConflict);
  const draft = auction.status === 'DRAFT';
  return (
    <>
      <Button type="button" variant="secondary-danger" onClick={() => action.setOpen(true)}>
        {draft ? 'Cancel draft' : 'Cancel auction'}
      </Button>
      <Dialog
        open={action.open}
        title={draft ? 'Cancel this draft?' : 'Cancel this auction?'}
        onClose={() => {
          action.setOpen(false);
          action.close();
        }}
      >
        <p>{draft ? "It won't be published. This can't be undone." : "It's removed from the catalog. This can't be undone."}</p>
        <FailureNotice failure={action.failure} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => action.setOpen(false)}>
            {draft ? 'Keep draft' : 'Keep auction'}
          </Button>
          <Button type="button" variant="danger" disabled={action.pending} onClick={() => void action.confirm()}>
            {action.pending ? 'Cancelling…' : draft ? 'Cancel draft' : 'Cancel auction'}
          </Button>
        </div>
      </Dialog>
    </>
  );
}
