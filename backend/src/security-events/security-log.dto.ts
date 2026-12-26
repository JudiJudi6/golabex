import { IsEnum, IsIn, IsISO8601, IsOptional, IsUUID, Matches } from 'class-validator';
import { PageQueryDto } from '../common/http/pagination.js';
import { Severity } from '../generated/prisma/client.js';
import { SECURITY_EVENT_TYPES, type SecurityEventType } from './security-events.service.js';

const INSTANT_PATTERN = /^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;

export class SecurityEventsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsIn(SECURITY_EVENT_TYPES)
  type?: SecurityEventType;

  @IsOptional()
  @IsEnum(Severity)
  severity?: Severity;

  @IsOptional()
  @IsUUID()
  userId?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(INSTANT_PATTERN)
  from?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(INSTANT_PATTERN)
  to?: string;
}
