import {
  CATALOG_SORTS,
  CATALOG_STATUSES,
  type CatalogSort,
  MIN_HATCH_YEAR,
  type CatalogStatus,
  PIGEON_BREEDS,
  PIGEON_SEXES,
  type PigeonBreed,
  type PigeonSex,
} from './auctions';
import { parsePage, pickAllowed, searchTerm } from './list-query';

export type CatalogFilters = {
  status: CatalogStatus;
  sort: CatalogSort;
  q: string;
  breed: PigeonBreed | null;
  sex: PigeonSex | null;
  minHatchYear: number | null;
  maxHatchYear: number | null;
  minPrice: number | null;
  maxPrice: number | null;
  page: number;
};

type ParamSource = { get(name: string): string | null };

function wholeNumber(value: string | null, maxDigits: number, min = 0): number | null {
  return value !== null && new RegExp(`^[0-9]{1,${maxDigits}}$`).test(value) && Number(value) >= min ? Number(value) : null;
}

export function parseCatalogFilters(params: ParamSource): CatalogFilters {
  return {
    status: pickAllowed(params.get('status'), CATALOG_STATUSES) ?? 'ACTIVE',
    sort: pickAllowed(params.get('sort'), CATALOG_SORTS) ?? 'ENDING_SOON',
    q: searchTerm(params.get('q')),
    breed: pickAllowed(params.get('breed'), PIGEON_BREEDS),
    sex: pickAllowed(params.get('sex'), PIGEON_SEXES),
    minHatchYear: wholeNumber(params.get('minHatchYear'), 4, MIN_HATCH_YEAR),
    maxHatchYear: wholeNumber(params.get('maxHatchYear'), 4, MIN_HATCH_YEAR),
    minPrice: wholeNumber(params.get('minPrice'), 8),
    maxPrice: wholeNumber(params.get('maxPrice'), 8),
    page: parsePage(params.get('page')),
  };
}

export function catalogParams(filters: CatalogFilters): Record<string, string | number | null> {
  return {
    status: filters.status === 'ACTIVE' ? null : filters.status,
    sort: filters.sort === 'ENDING_SOON' ? null : filters.sort,
    q: filters.q,
    breed: filters.breed,
    sex: filters.sex,
    minHatchYear: filters.minHatchYear,
    maxHatchYear: filters.maxHatchYear,
    minPrice: filters.minPrice,
    maxPrice: filters.maxPrice,
    page: filters.page,
  };
}

export function activeFilterCount(filters: CatalogFilters): number {
  return [filters.q !== '', filters.breed, filters.sex, filters.minHatchYear, filters.maxHatchYear, filters.minPrice, filters.maxPrice].filter(
    (value) => value !== null && value !== false,
  ).length;
}

export function withoutFilters(filters: CatalogFilters): CatalogFilters {
  return {
    ...filters,
    q: '',
    breed: null,
    sex: null,
    minHatchYear: null,
    maxHatchYear: null,
    minPrice: null,
    maxPrice: null,
    page: 1,
  };
}
