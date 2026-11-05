import { INestApplication, ValidationPipe } from '@nestjs/common';
import { AppConfig } from './config';

/** Shared by main.ts and the tests so both run the same pipeline. */
export function configureApp(app: INestApplication, cfg: AppConfig) {
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  if (cfg.corsOrigin) app.enableCors({ origin: cfg.corsOrigin.split(',').map((s) => s.trim()), credentials: true });
  app.enableShutdownHooks();
}
