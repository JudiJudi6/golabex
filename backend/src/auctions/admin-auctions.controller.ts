import { Controller, Get, Param, Query } from '@nestjs/common';
import { type AuthUser, CurrentUser } from '../common/auth/auth-user.js';
import { Roles } from '../common/auth/roles.decorator.js';
import { IdParamDto } from '../common/http/admin.dto.js';
import { type Page, PageQueryDto } from '../common/http/pagination.js';
import { AdminAuctionsQueryDto } from './auctions.dto.js';
import { AuctionsService } from './auctions.service.js';
import type { AdminAuctionView, RevisionView } from './auctions.view.js';

@Roles('ADMIN')
@Controller('admin/auctions')
export class AdminAuctionsController {
  constructor(private readonly auctions: AuctionsService) {}

  @Get()
  list(@CurrentUser() admin: AuthUser, @Query() query: AdminAuctionsQueryDto): Promise<Page<AdminAuctionView>> {
    return this.auctions.adminAuctions(admin, query);
  }

  @Get(':id/revisions')
  revisions(@Param() params: IdParamDto, @Query() query: PageQueryDto): Promise<Page<RevisionView>> {
    return this.auctions.revisions(params.id, query.page);
  }
}
