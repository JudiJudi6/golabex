'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button, FailureNotice, RadioGroup, SelectField, TextArea, TextField } from '@/components/ui';
import { api, ApiFailure } from '@/lib/api-client';
import { checkDraft, CUSTOM_DURATION, DESCRIPTION_MAX_LENGTH, draftFieldMessages, TITLE_LENGTH } from '@/lib/auction-form';
import {
  type AuctionDetail,
  BREED_LABELS,
  DURATION_HOURS,
  DURATION_PRESETS,
  MIN_HATCH_YEAR,
  PIGEON_BREEDS,
  PIGEON_SEXES,
  SEX_LABELS,
} from '@/lib/auctions';
import { withDone } from '@/lib/done-notice';
import { type FormValues, useSubmit } from '@/lib/use-submit';

const DEFAULT_DURATION = '72';
const BREED_OPTIONS = [{ value: '', label: 'Choose a breed' }, ...PIGEON_BREEDS.map((breed) => ({ value: breed, label: BREED_LABELS[breed] }))];
const SEX_OPTIONS = PIGEON_SEXES.map((sex) => ({ value: sex, label: SEX_LABELS[sex] }));
const DURATION_OPTIONS = [
  ...DURATION_PRESETS.map((preset) => ({ value: String(preset.hours), label: preset.label })),
  { value: CUSTOM_DURATION, label: 'Custom' },
];

function invalidFields(errors: Readonly<Record<string, string>>): ApiFailure {
  const fields = Object.keys(errors).map((field) => ({ field, code: 'invalid' }));
  return new ApiFailure(400, 'VALIDATION_FAILED', null, fields);
}

export default function NewAuctionPage() {
  const router = useRouter();
  const currentYear = new Date().getFullYear();
  const [duration, setDuration] = useState(DEFAULT_DURATION);
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});

  async function saveDraft(values: FormValues): Promise<AuctionDetail> {
    const { body, errors: found } = checkDraft(values, currentYear);
    setLocalErrors(found);
    if (body === null) {
      throw invalidFields(found);
    }
    try {
      return await api.post<AuctionDetail>('/auctions', body);
    } catch (error) {
      if (error instanceof ApiFailure && error.code === 'RING_NUMBER_TAKEN') {
        const taken = { ringNumber: 'This ring number is already listed.' };
        setLocalErrors(taken);
        throw invalidFields(taken);
      }
      throw error;
    }
  }

  const { pending, failure, errors: serverErrors, submit } = useSubmit(
    saveDraft,
    (auction) => router.replace(withDone(`/breeder/auctions/${encodeURIComponent(auction.id)}/edit`, 'created')),
    draftFieldMessages(currentYear),
  );
  const errors: Record<string, string> = { ...serverErrors, ...localErrors };

  return (
    <div className="mx-auto flex max-w-[640px] flex-col gap-6">
      <h1 className="text-2xl font-semibold">New auction</h1>
      <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-8" noValidate>
        <section aria-labelledby="pigeon-heading" className="flex flex-col gap-4">
          <h2 id="pigeon-heading" className="text-xl font-semibold">
            Pigeon
          </h2>
          <TextField
            label="Ring number"
            name="ringNumber"
            className="font-mono"
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            required
            hint="Like PL-0420-24-1234. Can't be changed later."
            error={errors['ringNumber']}
          />
          <SelectField label="Breed" name="breed" options={BREED_OPTIONS} error={errors['breed']} />
          <RadioGroup legend="Sex" name="sex" options={SEX_OPTIONS} error={errors['sex']} />
          <TextField
            label="Hatch year"
            name="hatchYear"
            inputMode="numeric"
            maxLength={4}
            required
            hint={`Between ${MIN_HATCH_YEAR} and ${currentYear}.`}
            error={errors['hatchYear']}
          />
        </section>
        <section aria-labelledby="listing-heading" className="flex flex-col gap-4">
          <h2 id="listing-heading" className="text-xl font-semibold">
            Listing
          </h2>
          <TextField
            label="Title"
            name="title"
            maxLength={TITLE_LENGTH.max}
            required
            hint={`${TITLE_LENGTH.min}-${TITLE_LENGTH.max} characters.`}
            error={errors['title']}
          />
          <TextArea
            label="Description"
            name="description"
            maxLength={DESCRIPTION_MAX_LENGTH}
            hint="Plain text. Optional."
            error={errors['description']}
          />
          <TextField
            label="Starting price (PLN)"
            name="startingPrice"
            inputMode="decimal"
            autoComplete="off"
            required
            hint="At least 2.00 PLN."
            error={errors['startingPrice']}
          />
          <RadioGroup
            legend="Duration"
            name="duration"
            options={DURATION_OPTIONS}
            defaultValue={DEFAULT_DURATION}
            hint="Counts from publishing, not from now."
            onSelect={setDuration}
          />
          {duration === CUSTOM_DURATION ? (
            <TextField
              label="Hours"
              name="durationHours"
              inputMode="numeric"
              maxLength={3}
              required
              hint={`${DURATION_HOURS.min}-${DURATION_HOURS.max} hours.`}
              error={errors['durationHours']}
            />
          ) : null}
        </section>
        <FailureNotice
          failure={failure}
          messages={{
            PIGEON_DATA_MISMATCH:
              'This ring number was listed before with a different breed, sex or hatch year. Use the same pigeon data.',
          }}
        />
        <div className="flex flex-wrap items-center gap-4">
          <Button type="submit" disabled={pending}>
            {pending ? 'Saving…' : 'Save draft'}
          </Button>
          <Link href="/breeder/auctions" className="flex min-h-11 items-center text-primary underline underline-offset-4 hover:text-primary-hover">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
