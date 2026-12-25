import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { type AuthUser, CurrentUser, OptionalUser } from '../common/auth/auth-user.js';
import { OptionalSession } from '../common/auth/public.decorator.js';
import { Roles } from '../common/auth/roles.decorator.js';
import { UserThrottlerGuard } from '../common/auth/user-throttler.guard.js';
import { IdParamDto } from '../common/http/admin.dto.js';
import { type Page, PageQueryDto } from '../common/http/pagination.js';
import { requestContext } from '../common/http/request-context.js';
import { USER_THROTTLER } from '../common/security.constants.js';
import { BID_THROTTLE } from './bids.constants.js';
import { PlaceBidDto } from './bids.dto.js';
import { BidsService } from './bids.service.js';
import type { BidView, PlacedBidView } from './bids.view.js';

@Controller('auctions/:id/bids')
export class BidsController {
  constructor(private readonly bids: BidsService) {}

  @OptionalSession()
  @Get()
  history(@OptionalUser() viewer: AuthUser | undefined, @Param() params: IdParamDto, @Query() query: PageQueryDto): Promise<Page<BidView>> {
    return this.bids.history(params.id, viewer, query.page);
  }

  @Roles('BUYER', 'BREEDER')
  @Throttle({ [USER_THROTTLER]: { limit: BID_THROTTLE.limit, ttl: BID_THROTTLE.ttlMs } })
  @UseGuards(UserThrottlerGuard)
  @Post()
  place(@CurrentUser() user: AuthUser, @Param() params: IdParamDto, @Body() dto: PlaceBidDto, @Req() request: Request): Promise<PlacedBidView> {
    return this.bids.place(user, { auctionId: params.id, amount: dto.amount }, requestContext(request));
  }
}
