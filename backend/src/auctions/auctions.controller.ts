import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { type AuthUser, CurrentUser, OptionalUser } from '../common/auth/auth-user.js';
import { OptionalSession } from '../common/auth/public.decorator.js';
import { Roles } from '../common/auth/roles.decorator.js';
import { IdParamDto } from '../common/http/admin.dto.js';
import type { Page } from '../common/http/pagination.js';
import { CatalogQueryDto, CreateAuctionDto, UpdateAuctionDto } from './auctions.dto.js';
import { AuctionsService } from './auctions.service.js';
import type { AuctionDetailView, AuctionSummaryView } from './auctions.view.js';

@Controller('auctions')
export class AuctionsController {
  constructor(private readonly auctions: AuctionsService) {}

  @OptionalSession()
  @Get()
  catalog(@Query() query: CatalogQueryDto): Promise<Page<AuctionSummaryView>> {
    return this.auctions.catalog(query);
  }

  @OptionalSession()
  @Get(':id')
  detail(@OptionalUser() viewer: AuthUser | undefined, @Param() params: IdParamDto): Promise<AuctionDetailView> {
    return this.auctions.detail(params.id, viewer);
  }

  @Roles('BREEDER')
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateAuctionDto): Promise<AuctionDetailView> {
    return this.auctions.create(user, dto);
  }

  @Roles('BREEDER')
  @Post(':id/publish')
  @HttpCode(200)
  publish(@CurrentUser() user: AuthUser, @Param() params: IdParamDto): Promise<AuctionDetailView> {
    return this.auctions.publish(user, params.id);
  }

  @Roles('BREEDER')
  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param() params: IdParamDto, @Body() dto: UpdateAuctionDto): Promise<AuctionDetailView> {
    return this.auctions.update(user, params.id, dto);
  }

  @Roles('BREEDER')
  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: AuthUser, @Param() params: IdParamDto): Promise<AuctionDetailView> {
    return this.auctions.cancel(user, params.id);
  }
}
