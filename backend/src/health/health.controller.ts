import { Controller, Get, Logger } from '@nestjs/common';
import { Public } from '../common/auth/public.decorator.js';
import { ApiError } from '../common/errors/api-error.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  async check(): Promise<{ status: 'ok' }> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch (error) {
      this.logger.warn({ err: error }, 'Database health check failed');
      throw new ApiError('SERVICE_BUSY');
    }
    return { status: 'ok' };
  }
}
