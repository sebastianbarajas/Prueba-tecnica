import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureHttp } from './common/configure-http';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule.register());
  configureHttp(app);
  const port = Number(process.env.PORT ?? 3001);
  await app.listen(port);
}

void bootstrap();
