import { Transform, Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, IsString, Length, Matches, Max, Min, ValidateIf } from 'class-validator';
import { MAX_BID_AMOUNT } from '../bids/bid-rules.js';
import { PageQueryDto } from '../common/http/pagination.js';
import { Trim } from '../common/http/trim.js';
import { MULTI_LINE_TEXT_PATTERN, SINGLE_LINE_TEXT_PATTERN } from '../common/security.constants.js';
import { AuctionStatus, PigeonBreed, PigeonSex } from '../generated/prisma/client.js';
import {
  AUCTION_FIELD_LENGTHS as LENGTHS,
  CATALOG_PAGE_SIZE,
  CATALOG_SORTS,
  CATALOG_STATUSES,
  DURATION_HOURS,
  HATCH_YEAR_FILTER,
  MIN_HATCH_YEAR,
  RING_NUMBER_PATTERN,
  SEARCH_LENGTH,
  STARTING_PRICE,
} from './auctions.constants.js';

const NormalizeRingNumber = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value));

const IfPresent = () => ValidateIf((_dto: object, value: unknown) => value !== undefined);

export class CreateAuctionDto {
  @NormalizeRingNumber()
  @IsString()
  @Matches(RING_NUMBER_PATTERN)
  ringNumber!: string;

  @IsEnum(PigeonBreed)
  breed!: PigeonBreed;

  @IsEnum(PigeonSex)
  sex!: PigeonSex;

  @IsInt()
  @Min(MIN_HATCH_YEAR)
  hatchYear!: number;

  @Trim()
  @IsString()
  @Length(LENGTHS.title.min, LENGTHS.title.max)
  @Matches(SINGLE_LINE_TEXT_PATTERN)
  title!: string;

  @Trim()
  @IsString()
  @Length(LENGTHS.description.min, LENGTHS.description.max)
  @Matches(MULTI_LINE_TEXT_PATTERN)
  description!: string;

  @IsInt()
  @Min(STARTING_PRICE.min)
  @Max(STARTING_PRICE.max)
  startingPrice!: number;

  @IsInt()
  @Min(DURATION_HOURS.min)
  @Max(DURATION_HOURS.max)
  durationHours!: number;
}

export class UpdateAuctionDto {
  @IfPresent()
  @Trim()
  @IsString()
  @Length(LENGTHS.title.min, LENGTHS.title.max)
  @Matches(SINGLE_LINE_TEXT_PATTERN)
  title?: string;

  @IfPresent()
  @Trim()
  @IsString()
  @Length(LENGTHS.description.min, LENGTHS.description.max)
  @Matches(MULTI_LINE_TEXT_PATTERN)
  description?: string;
}

export class CatalogQueryDto extends PageQueryDto {
  @IsOptional()
  @Trim()
  @IsString()
  @Length(SEARCH_LENGTH.min, SEARCH_LENGTH.max)
  @Matches(SINGLE_LINE_TEXT_PATTERN)
  q?: string;

  @IsOptional()
  @IsEnum(PigeonBreed)
  breed?: PigeonBreed;

  @IsOptional()
  @IsEnum(PigeonSex)
  sex?: PigeonSex;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(HATCH_YEAR_FILTER.min)
  @Max(HATCH_YEAR_FILTER.max)
  minHatchYear?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(HATCH_YEAR_FILTER.min)
  @Max(HATCH_YEAR_FILTER.max)
  maxHatchYear?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_BID_AMOUNT)
  minPrice?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_BID_AMOUNT)
  maxPrice?: number;

  @IsOptional()
  @IsIn(CATALOG_STATUSES)
  status: (typeof CATALOG_STATUSES)[number] = 'ACTIVE';

  @IsOptional()
  @IsIn(CATALOG_SORTS)
  sort: (typeof CATALOG_SORTS)[number] = 'ENDING_SOON';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(CATALOG_PAGE_SIZE.max)
  pageSize: number = CATALOG_PAGE_SIZE.default;
}

export class OwnAuctionsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsEnum(AuctionStatus)
  status?: AuctionStatus;
}

export class AdminAuctionsQueryDto extends OwnAuctionsQueryDto {
  @IsOptional()
  @Trim()
  @IsString()
  @Length(SEARCH_LENGTH.min, SEARCH_LENGTH.max)
  @Matches(SINGLE_LINE_TEXT_PATTERN)
  q?: string;
}
