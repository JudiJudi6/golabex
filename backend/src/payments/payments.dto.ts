import { IsEnum, IsOptional } from 'class-validator';
import { PageQueryDto } from '../common/http/pagination.js';
import { PaymentStatus } from '../generated/prisma/client.js';

export class WonAuctionsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsEnum(PaymentStatus)
  status?: PaymentStatus;
}
