import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { IsUUID } from 'class-validator';
import { type AuthUser, CurrentUser, OptionalUser } from '../common/auth/auth-user.js';
import { OptionalSession } from '../common/auth/public.decorator.js';
import { UserThrottlerGuard } from '../common/auth/user-throttler.guard.js';
import { Roles } from '../common/auth/roles.decorator.js';
import { IdParamDto } from '../common/http/admin.dto.js';
import type { Page } from '../common/http/pagination.js';
import { USER_THROTTLER } from '../common/security.constants.js';
import { PHOTO_FIELD, PHOTO_LIMIT, PHOTO_MAX_BYTES, UPLOAD_LIMIT } from './auctions.constants.js';
import { CatalogQueryDto, CreateAuctionDto, UpdateAuctionDto } from './auctions.dto.js';
import { AuctionsService } from './auctions.service.js';
import type { AuctionDetailView, AuctionSummaryView } from './auctions.view.js';
import { type PhotoView, PhotosService, type UploadedFile } from './photos.service.js';
import { UploadSlotInterceptor } from './upload-slot.interceptor.js';

class PhotoParamDto extends IdParamDto {
  @IsUUID()
  photoId!: string;
}

const photosInterceptor = FilesInterceptor(PHOTO_FIELD, PHOTO_LIMIT, {
  limits: { fileSize: PHOTO_MAX_BYTES, files: PHOTO_LIMIT, fields: 0, parts: PHOTO_LIMIT + 1 },
});

@Controller('auctions')
export class AuctionsController {
  constructor(
    private readonly auctions: AuctionsService,
    private readonly photos: PhotosService,
  ) {}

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

  @Roles('BREEDER')
  @Throttle({ [USER_THROTTLER]: { limit: UPLOAD_LIMIT.limit, ttl: UPLOAD_LIMIT.ttlMs } })
  @UseGuards(UserThrottlerGuard)
  @UseInterceptors(UploadSlotInterceptor, photosInterceptor)
  @Post(':id/photos')
  async addPhotos(
    @CurrentUser() user: AuthUser,
    @Param() params: IdParamDto,
    @UploadedFiles() files: UploadedFile[] | undefined,
  ): Promise<{ photos: PhotoView[] }> {
    return { photos: await this.photos.add(user, params.id, files ?? []) };
  }

  @Roles('BREEDER')
  @Delete(':id/photos/:photoId')
  @HttpCode(204)
  removePhoto(@CurrentUser() user: AuthUser, @Param() params: PhotoParamDto): Promise<void> {
    return this.photos.remove(user, params.id, params.photoId);
  }
}
