import { IsString, IsUUID, Length, Matches } from 'class-validator';
import { ADMIN_REASON_LENGTH, MULTI_LINE_TEXT_PATTERN } from '../security.constants.js';
import { Trim } from './trim.js';

export class IdParamDto {
  @IsUUID()
  id!: string;
}

export class ReasonDto {
  @Trim()
  @IsString()
  @Length(ADMIN_REASON_LENGTH.min, ADMIN_REASON_LENGTH.max)
  @Matches(MULTI_LINE_TEXT_PATTERN)
  reason!: string;
}
