import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { type AppConfig, parseConfig } from './config/app-config.js';
import { SchedulerService } from './scheduler/scheduler.service.js';

const PORT = 4000;

async function bootstrap(config: AppConfig): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.register(config), {
    bodyParser: false,
    rawBody: true,
    bufferLogs: true,
  });
  const logger = app.get(Logger);
  app.useLogger(logger);
  process.on('unhandledRejection', (reason) => {
    logger.error({ err: reason }, 'Unhandled promise rejection');
    process.exit(1);
  });
  configureApp(app, config);
  app.enableShutdownHooks();
  await app.listen(PORT, '0.0.0.0');
  app.get(SchedulerService).start();
}

const parsed = parseConfig(process.env);
if (!parsed.ok) {
  for (const line of parsed.errors) {
    console.error(line);
  }
  process.exit(1);
}
void bootstrap(parsed.config);
