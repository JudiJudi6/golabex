import { IsEnum, IsOptional, IsString, Length, Matches } from 'class-validator';
import { PageQueryDto } from '../common/http/pagination.js';
import { Trim } from '../common/http/trim.js';
import { MULTI_LINE_TEXT_PATTERN, SINGLE_LINE_TEXT_PATTERN } from '../common/security.constants.js';
import { ApplicationStatus } from '../generated/prisma/client.js';
import { APPLICATION_FIELD_LENGTHS as LENGTHS } from './breeder-applications.constants.js';

export class BreederApplicationDto {
  @Trim()
  @IsString()
  @Length(LENGTHS.farmName.min, LENGTHS.farmName.max)
  @Matches(SINGLE_LINE_TEXT_PATTERN)
  farmName!: string;

  @Trim()
  @IsString()
  @Length(LENGTHS.registryNumber.min, LENGTHS.registryNumber.max)
  @Matches(SINGLE_LINE_TEXT_PATTERN)
  registryNumber!: string;

  @Trim()
  @IsString()
  @Length(LENGTHS.region.min, LENGTHS.region.max)
  @Matches(SINGLE_LINE_TEXT_PATTERN)
  region!: string;

  @Trim()
  @IsString()
  @Length(LENGTHS.motivation.min, LENGTHS.motivation.max)
  @Matches(MULTI_LINE_TEXT_PATTERN)
  motivation!: string;
}

export class ApplicationsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsEnum(ApplicationStatus)
  status?: ApplicationStatus;
}
