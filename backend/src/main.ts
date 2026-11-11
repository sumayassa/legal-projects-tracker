import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { APP_CONFIG, AppConfig } from './config';
import { configureApp } from './setup';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true });
  const cfg = app.get<AppConfig>(APP_CONFIG);
  configureApp(app, cfg);
  await app.listen(cfg.port);
  console.log(`Legal tracker API on :${cfg.port} (auth: ${cfg.authMode})`);
}
bootstrap();
