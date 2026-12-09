import { INestApplication } from '@nestjs/common';
import { HttpExceptionFilter } from './http-exception.filter';
import { createValidationPipe } from './validation-pipe';

export function configureHttp(app: INestApplication): void {
  app.setGlobalPrefix('api');
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new HttpExceptionFilter());
  app.enableShutdownHooks();
}
