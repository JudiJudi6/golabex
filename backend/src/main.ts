import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { parseConfig } from './config/app-config.js';

const PORT = 4000;
const TRUSTED_PROXY_HOPS = 1;

async function bootstrap(): Promise<void> {
  const parsed = parseConfig(process.env);
  if (!parsed.ok) {
    for (const line of parsed.errors) {
      console.error(line);
    }
    process.exit(1);
  }
  const app = await NestFactory.create<NestExpressApplication>(AppModule.register(parsed.config));
  app.set('trust proxy', TRUSTED_PROXY_HOPS);
  app.disable('x-powered-by');
  app.setGlobalPrefix('api/v1');
  app.enableShutdownHooks();
  await app.listen(PORT, '0.0.0.0');
}

void bootstrap();
