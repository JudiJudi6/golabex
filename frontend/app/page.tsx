'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useId, useRef, useState } from 'react';
import { AuctionCard, AuctionCardSkeleton } from '@/components/auction-card';
import { Button, ButtonLink, Dialog, FailureNotice, Pagination, SelectField, TextField } from '@/components/ui';
import { api, ApiFailure } from '@/lib/api-client';
import {
  type AuctionSummary,
  BREED_LABELS,
  CATALOG_SORTS,
  type CatalogSort,
  MIN_HATCH_YEAR,
  PIGEON_BREEDS,
  PIGEON_SEXES,
  SEX_LABELS,
  SORT_LABELS,
} from '@/lib/auctions';
import { useAuth } from '@/lib/auth-context';
import { activeFilterCount, type CatalogFilters, catalogParams, parseCatalogFilters, withoutFilters } from '@/lib/catalog-query';
import { listQuery, type Page, PAGE_SIZE, pageCount, pickAllowed, SEARCH_MAX_LENGTH, searchTerm } from '@/lib/list-query';
import { formatPln, parsePln } from '@/lib/money';
import { useExistingPage } from '@/lib/use-existing-page';
import { useNow } from '@/lib/use-now';
import { formValues } from '@/lib/use-submit';

const REFRESH_MS = 60_000;
const YEAR_PATTERN = /^[0-9]{4}$/;

type CatalogState = { data: Page<AuctionSummary> | null; failure: ApiFailure | null };

function useCatalog(path: string) {
  const [state, setState] = useState<CatalogState>({ data: null, failure: null });
  const [version, setVersion] = useState(0);
  const shownPath = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    const pathChanged = shownPath.current !== path;
    if (pathChanged) {
      setState({ data: null, failure: null });
    }
    api
      .getWithOptionalSession<Page<AuctionSummary>>(`/auctions${path}`)
      .then((data) => {
        if (active) {
          shownPath.current = path;
          setState({ data, failure: null });
        }
      })
      .catch((error: unknown) => {
        if (active && (pathChanged || shownPath.current === null)) {
          setState({ data: null, failure: error instanceof ApiFailure ? error : new ApiFailure(0, 'INTERNAL_ERROR', null) });
        }
      });
    return () => {
      active = false;
    };
  }, [path, version]);

  const refresh = useCallback(() => setVersion((value) => value + 1), []);

  useEffect(() => {
    const timer = setInterval(refresh, REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        refresh();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  return { ...state, refresh };
}

function zloty(grosze: number | null): string {
  return grosze === null ? '' : formatPln(grosze).replace(' PLN', '').replaceAll(',', '');
}

type FilterErrors = Partial<Record<'minHatchYear' | 'maxHatchYear' | 'minPrice' | 'maxPrice', string>>;

function readYear(value: string | undefined, errors: FilterErrors, field: 'minHatchYear' | 'maxHatchYear'): number | null {
  const text = (value ?? '').trim();
  if (text === '') {
    return null;
  }
  if (!YEAR_PATTERN.test(text) || Number(text) < MIN_HATCH_YEAR) {
    errors[field] = `Enter a year from ${MIN_HATCH_YEAR}.`;
    return null;
  }
  return Number(text);
}

function readPrice(value: string | undefined, errors: FilterErrors, field: 'minPrice' | 'maxPrice'): number | null {
  const text = (value ?? '').trim();
  if (text === '') {
    return null;
  }
  const grosze = parsePln(text);
  if (grosze === null) {
    errors[field] = 'Enter an amount like 250 or 99.50.';
  }
  return grosze;
}

type FilterFormProps = { filters: CatalogFilters; onApply: (next: CatalogFilters) => void; onClose?: () => void };

function FilterForm({ filters, onApply, onClose }: FilterFormProps) {
  const [errors, setErrors] = useState<FilterErrors>({});

  return (
    <form
      role="search"
      aria-label="Filter auctions"
      noValidate
      key={JSON.stringify(catalogParams(filters))}
      onSubmit={(event) => {
        event.preventDefault();
        const values = formValues(new FormData(event.currentTarget));
        const found: FilterErrors = {};
        const next: CatalogFilters = {
          ...filters,
          q: searchTerm(values['q'] ?? null),
          breed: pickAllowed(values['breed'] ?? null, PIGEON_BREEDS),
          sex: pickAllowed(values['sex'] ?? null, PIGEON_SEXES),
          minHatchYear: readYear(values['minHatchYear'], found, 'minHatchYear'),
          maxHatchYear: readYear(values['maxHatchYear'], found, 'maxHatchYear'),
          minPrice: readPrice(values['minPrice'], found, 'minPrice'),
          maxPrice: readPrice(values['maxPrice'], found, 'maxPrice'),
          page: 1,
        };
        setErrors(found);
        if (Object.keys(found).length === 0) {
          onApply(next);
        }
      }}
      className="flex flex-col gap-4"
    >
      <TextField label="Search" name="q" type="search" defaultValue={filters.q} maxLength={SEARCH_MAX_LENGTH} hint="Title or ring number" />
      <SelectField
        label="Breed"
        name="breed"
        defaultValue={filters.breed ?? ''}
        options={[{ value: '', label: 'Any breed' }, ...PIGEON_BREEDS.map((breed) => ({ value: breed, label: BREED_LABELS[breed] }))]}
      />
      <SelectField
        label="Sex"
        name="sex"
        defaultValue={filters.sex ?? ''}
        options={[{ value: '', label: 'Any' }, ...PIGEON_SEXES.map((sex) => ({ value: sex, label: SEX_LABELS[sex] }))]}
      />
      <fieldset className="grid grid-cols-2 gap-2">
        <legend className="mb-1 text-sm font-medium">Hatch year</legend>
        <TextField label="From" name="minHatchYear" inputMode="numeric" maxLength={4} defaultValue={filters.minHatchYear ?? ''} error={errors.minHatchYear} />
        <TextField label="To" name="maxHatchYear" inputMode="numeric" maxLength={4} defaultValue={filters.maxHatchYear ?? ''} error={errors.maxHatchYear} />
      </fieldset>
      <fieldset className="grid grid-cols-2 gap-2">
        <legend className="mb-1 text-sm font-medium">Price (PLN)</legend>
        <TextField label="From" name="minPrice" inputMode="decimal" defaultValue={zloty(filters.minPrice)} error={errors.minPrice} />
        <TextField label="To" name="maxPrice" inputMode="decimal" defaultValue={zloty(filters.maxPrice)} error={errors.maxPrice} />
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <Button type="submit">Apply</Button>
        <Button type="button" variant="secondary" onClick={() => onApply(withoutFilters(filters))}>
          Clear filters
        </Button>
        {onClose === undefined ? null : (
          <Button type="button" variant="secondary" onClick={onClose}>
            Close
          </Button>
        )}
      </div>
    </form>
  );
}

function SortSelect({ value, onChange }: { value: CatalogSort; onChange: (sort: CatalogSort) => void }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        Sort
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(pickAllowed(event.target.value, CATALOG_SORTS) ?? 'ENDING_SOON')}
        className="min-h-11 rounded-[var(--radius-field)] border border-border bg-surface px-3"
      >
        {CATALOG_SORTS.map((sort) => (
          <option key={sort} value={sort}>
            {SORT_LABELS[sort]}
          </option>
        ))}
      </select>
    </div>
  );
}

function StatusTabs({ filters }: { filters: CatalogFilters }) {
  const tabs = [
    { status: 'ACTIVE', label: 'Live' },
    { status: 'ENDED', label: 'Ended' },
  ] as const;
  return (
    <nav aria-label="Auction status" className="flex gap-1 border-b border-border">
      {tabs.map((tab) => {
        const current = filters.status === tab.status;
        return (
          <Link
            key={tab.status}
            href={`/${listQuery(catalogParams({ ...filters, status: tab.status, page: 1 }))}`}
            replace
            aria-current={current ? 'page' : undefined}
            className={`-mb-px flex min-h-11 items-center border-b-2 px-3 hover:text-primary ${
              current ? 'border-primary text-primary' : 'border-transparent text-text'
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}

function countText(total: number, live: boolean): string {
  const noun = live ? 'live auction' : 'ended auction';
  return total === 1 ? `1 ${noun}` : `${total} ${noun}s`;
}

function EmptyCatalog({ filters, onClear }: { filters: CatalogFilters; onClear: () => void }) {
  const { me } = useAuth();
  if (activeFilterCount(filters) > 0) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-[var(--radius-card)] border border-border bg-surface p-6">
        <p className="font-medium">No auctions match</p>
        <Button type="button" variant="secondary" onClick={onClear}>
          Clear filters
        </Button>
      </div>
    );
  }
  if (filters.status === 'ENDED') {
    return <p className="rounded-[var(--radius-card)] border border-border bg-surface p-6 font-medium">No ended auctions yet</p>;
  }
  return (
    <div className="flex flex-col items-start gap-3 rounded-[var(--radius-card)] border border-border bg-surface p-6">
      <p className="font-medium">No live auctions yet</p>
      {me?.role === 'BREEDER' ? (
        <ButtonLink href="/breeder/auctions/new">New auction</ButtonLink>
      ) : (
        <p className="text-muted">Check back soon.</p>
      )}
    </div>
  );
}

function Catalog() {
  const params = useSearchParams();
  const filters = parseCatalogFilters(params);
  const router = useRouter();
  const path = listQuery(catalogParams(filters));
  const catalog = useCatalog(path);
  const now = useNow();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const refreshedFor = useRef(new Set<string>());
  const data = catalog.data;
  const live = filters.status === 'ACTIVE';
  const { refresh } = catalog;

  function go(next: CatalogFilters) {
    setFiltersOpen(false);
    router.replace(`/${listQuery(catalogParams(next))}`);
  }

  useEffect(() => {
    if (!live || data === null) {
      return;
    }
    const due = data.items.filter((item) => item.endsAt !== null && Date.parse(item.endsAt) <= now && !refreshedFor.current.has(item.id));
    if (due.length > 0) {
      due.forEach((item) => refreshedFor.current.add(item.id));
      refresh();
    }
  }, [data, live, now, refresh]);

  useExistingPage(data, filters.page, (page) => `/${listQuery(catalogParams({ ...filters, page }))}`);

  const activeCount = activeFilterCount(filters);

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Pigeon auctions</h1>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <StatusTabs filters={filters} />
        <div className="flex items-end gap-2">
          <Button type="button" variant="secondary" className="lg:hidden" onClick={() => setFiltersOpen(true)}>
            {activeCount === 0 ? 'Filters' : `Filters (${activeCount})`}
          </Button>
          <SortSelect value={filters.sort} onChange={(sort) => go({ ...filters, sort, page: 1 })} />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[15rem_1fr]">
        <aside aria-label="Filters" className="hidden lg:block">
          <FilterForm filters={filters} onApply={go} />
        </aside>
        <div className="flex min-w-0 flex-col gap-4">
          <p role="status" className="text-sm text-muted">
            {data === null ? '' : countText(data.total, live)}
          </p>
          {catalog.failure !== null ? (
            <div className="flex flex-col items-start gap-3">
              <p>Couldn&apos;t load auctions.</p>
              <FailureNotice failure={catalog.failure} />
              <Button type="button" variant="secondary" onClick={refresh}>
                Try again
              </Button>
            </div>
          ) : data === null ? (
            <div aria-busy="true" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }, (_, index) => (
                <AuctionCardSkeleton key={index} />
              ))}
            </div>
          ) : data.items.length === 0 ? (
            <EmptyCatalog filters={filters} onClear={() => go(withoutFilters(filters))} />
          ) : (
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {data.items.map((auction) => (
                <li key={auction.id} className="flex">
                  <AuctionCard auction={auction} nowMs={now} />
                </li>
              ))}
            </ul>
          )}
          {data !== null && data.total > PAGE_SIZE ? (
            <Pagination page={filters.page} pageCount={pageCount(data.total, data.pageSize)} onPage={(page) => go({ ...filters, page })} />
          ) : null}
        </div>
      </div>
      <Dialog open={filtersOpen} title="Filters" onClose={() => setFiltersOpen(false)}>
        <FilterForm filters={filters} onApply={go} onClose={() => setFiltersOpen(false)} />
      </Dialog>
    </section>
  );
}

export default function HomePage() {
  return (
    <Suspense>
      <Catalog />
    </Suspense>
  );
}
