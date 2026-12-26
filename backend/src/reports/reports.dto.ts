import { IsEnum, IsIn, IsOptional, IsString, Length, Matches, ValidateIf } from 'class-validator';
import { PageQueryDto } from '../common/http/pagination.js';
import { Trim } from '../common/http/trim.js';
import { ADMIN_REASON_LENGTH, MULTI_LINE_TEXT_PATTERN } from '../common/security.constants.js';
import { ReportReason, ReportStatus } from '../generated/prisma/client.js';
import { REPORT_ACTIONS, REPORT_DETAILS_LENGTH } from './reports.constants.js';

export class CreateReportDto {
  @IsEnum(ReportReason)
  reason!: ReportReason;

  @ValidateIf((dto: CreateReportDto, value: unknown) => dto.reason === 'OTHER' || value !== undefined)
  @Trim()
  @IsString()
  @Length(REPORT_DETAILS_LENGTH.min, REPORT_DETAILS_LENGTH.max)
  @Matches(MULTI_LINE_TEXT_PATTERN)
  details?: string;
}

export class ReportsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsEnum(ReportStatus)
  status?: ReportStatus;
}

export class ResolveReportDto {
  @IsIn(REPORT_ACTIONS)
  action!: (typeof REPORT_ACTIONS)[number];

  @Trim()
  @IsString()
  @Length(ADMIN_REASON_LENGTH.min, ADMIN_REASON_LENGTH.max)
  @Matches(MULTI_LINE_TEXT_PATTERN)
  note!: string;
}
