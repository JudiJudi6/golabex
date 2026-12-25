import { Controller, Get, Query } from '@nestjs/common';
import { type AuthUser, CurrentUser } from '../common/auth/auth-user.js';
import { Roles } from '../common/auth/roles.decorator.js';
import { type Page, PageQueryDto } from '../common/http/pagination.js';
import { BidsService } from './bids.service.js';
import type { OwnBidView } from './bids.view.js';

@Roles('BUYER', 'BREEDER')
@Controller('account/bids')
export class AccountBidsController {
  constructor(private readonly bids: BidsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: PageQueryDto): Promise<Page<OwnBidView>> {
    return this.bids.ownBids(user, query.page);
  }
}
