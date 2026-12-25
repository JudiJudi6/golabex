import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { DATABASE_POOL, TRANSACTION_OPTIONS } from '../common/database.constants.js';
import { AppConfig } from '../config/app-config.js';
import { PrismaClient } from '../generated/prisma/client.js';

@Injectable()
export class PrismaService extends PrismaClient implements OnApplicationShutdown {
  constructor(config: AppConfig) {
    super({ adapter: new PrismaPg({ connectionString: config.databaseUrl, ...DATABASE_POOL }), transactionOptions: TRANSACTION_OPTIONS });
  }

  async onApplicationShutdown(): Promise<void> {
    await this.$disconnect();
  }
}
