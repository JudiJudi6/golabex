import { IsInt, Max, Min } from 'class-validator';
import { MAX_BID_AMOUNT } from './bid-rules.js';

export class PlaceBidDto {
  @IsInt()
  @Min(1)
  @Max(MAX_BID_AMOUNT)
  amount!: number;
}
