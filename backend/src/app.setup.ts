import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { assignRequestId } from './common/http/request-id.js';
import { securityHeaders } from './common/http/security-headers.js';
import { JSON_BODY_LIMIT } from './common/security.constants.js';
import type { AppConfig } from './config/app-config.js';

const TRUSTED_PROXY_HOPS = 1;

export function configureApp(app: NestExpressApplication, config: AppConfig): void {
  app.set('trust proxy', TRUSTED_PROXY_HOPS);
  app.disable('x-powered-by');
  app.use(assignRequestId);
  app.use(securityHeaders);
  app.use(cookieParser());
  app.useBodyParser('json', { limit: JSON_BODY_LIMIT });
  app.setGlobalPrefix('api/v1');
  if (config.nodeEnv !== 'production') {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('GolabEx API').build());
    SwaggerModule.setup('api/docs', app, document);
  }
}
