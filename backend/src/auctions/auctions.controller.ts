import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import { type AuthUser, CurrentUser } from '../common/auth/auth-user.js';
import { Roles } from '../common/auth/roles.decorator.js';
import { IdParamDto } from '../common/http/admin.dto.js';
import { CreateAuctionDto } from './auctions.dto.js';
import { AuctionsService } from './auctions.service.js';
import type { AuctionDetailView } from './auctions.view.js';

@Controller('auctions')
export class AuctionsController {
  constructor(private readonly auctions: AuctionsService) {}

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
}
