import { Controller, Get, Query } from '@nestjs/common';
import { type AuthUser, CurrentUser } from '../common/auth/auth-user.js';
import { Roles } from '../common/auth/roles.decorator.js';
import type { Page } from '../common/http/pagination.js';
import { OwnAuctionsQueryDto } from './auctions.dto.js';
import { AuctionsService } from './auctions.service.js';
import type { OwnAuctionView } from './auctions.view.js';

@Roles('BREEDER')
@Controller('account/auctions')
export class AccountAuctionsController {
  constructor(private readonly auctions: AuctionsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: OwnAuctionsQueryDto): Promise<Page<OwnAuctionView>> {
    return this.auctions.ownAuctions(user, query);
  }
}
