import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { type AuthUser, CurrentUser } from '../common/auth/auth-user.js';
import { Roles } from '../common/auth/roles.decorator.js';
import { IdParamDto, ReasonDto } from '../common/http/admin.dto.js';
import { type Page, PageQueryDto } from '../common/http/pagination.js';
import { requestContext } from '../common/http/request-context.js';
import { AuctionModerationService, type ModeratedAuctionView } from './auction-moderation.service.js';
import { AdminAuctionsQueryDto } from './auctions.dto.js';
import { AuctionsService } from './auctions.service.js';
import type { AdminAuctionView, RevisionView } from './auctions.view.js';

@Roles('ADMIN')
@Controller('admin/auctions')
export class AdminAuctionsController {
  constructor(
    private readonly auctions: AuctionsService,
    private readonly moderation: AuctionModerationService,
  ) {}

  @Get()
  list(@CurrentUser() admin: AuthUser, @Query() query: AdminAuctionsQueryDto): Promise<Page<AdminAuctionView>> {
    return this.auctions.adminAuctions(admin, query);
  }

  @Get(':id/revisions')
  revisions(@Param() params: IdParamDto, @Query() query: PageQueryDto): Promise<Page<RevisionView>> {
    return this.auctions.revisions(params.id, query.page);
  }

  @Post(':id/block')
  @HttpCode(200)
  block(
    @CurrentUser() admin: AuthUser,
    @Param() params: IdParamDto,
    @Body() dto: ReasonDto,
    @Req() request: Request,
  ): Promise<ModeratedAuctionView> {
    return this.moderation.block(params.id, { admin, reason: dto.reason, context: requestContext(request) });
  }

  @Post(':id/unblock')
  @HttpCode(200)
  unblock(@CurrentUser() admin: AuthUser, @Param() params: IdParamDto, @Req() request: Request): Promise<ModeratedAuctionView> {
    return this.moderation.unblock(admin, params.id, requestContext(request));
  }
}
