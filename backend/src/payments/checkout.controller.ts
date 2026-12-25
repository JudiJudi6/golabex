import { Controller, HttpCode, Param, Post } from '@nestjs/common';
import { type AuthUser, CurrentUser } from '../common/auth/auth-user.js';
import { Roles } from '../common/auth/roles.decorator.js';
import { IdParamDto } from '../common/http/admin.dto.js';
import { CheckoutService } from './checkout.service.js';

@Controller('auctions/:id/checkout')
export class CheckoutController {
  constructor(private readonly checkout: CheckoutService) {}

  @Roles('BUYER', 'BREEDER')
  @HttpCode(200)
  @Post()
  start(@CurrentUser() user: AuthUser, @Param() params: IdParamDto): Promise<{ url: string }> {
    return this.checkout.start(user, params.id);
  }
}
