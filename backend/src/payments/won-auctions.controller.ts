import { Controller, Get, Query } from '@nestjs/common';
import { type AuthUser, CurrentUser } from '../common/auth/auth-user.js';
import { Roles } from '../common/auth/roles.decorator.js';
import type { Page } from '../common/http/pagination.js';
import { WonAuctionsQueryDto } from './payments.dto.js';
import { WonAuctionsService, type WonAuctionView } from './won-auctions.service.js';

@Roles('BUYER', 'BREEDER')
@Controller('account/won')
export class WonAuctionsController {
  constructor(private readonly won: WonAuctionsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: WonAuctionsQueryDto): Promise<Page<WonAuctionView>> {
    return this.won.list(user, query);
  }
}
