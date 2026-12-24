import { Transform } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Length, Matches, Max, Min } from 'class-validator';
import { Trim } from '../common/http/trim.js';
import { MULTI_LINE_TEXT_PATTERN, SINGLE_LINE_TEXT_PATTERN } from '../common/security.constants.js';
import { PigeonBreed, PigeonSex } from '../generated/prisma/client.js';
import {
  AUCTION_FIELD_LENGTHS as LENGTHS,
  DURATION_HOURS,
  MIN_HATCH_YEAR,
  RING_NUMBER_PATTERN,
  STARTING_PRICE,
} from './auctions.constants.js';

const NormalizeRingNumber = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value));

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
  @IsOptional()
  @Trim()
  @IsString()
  @Length(LENGTHS.title.min, LENGTHS.title.max)
  @Matches(SINGLE_LINE_TEXT_PATTERN)
  title?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @Length(LENGTHS.description.min, LENGTHS.description.max)
  @Matches(MULTI_LINE_TEXT_PATTERN)
  description?: string;
}
