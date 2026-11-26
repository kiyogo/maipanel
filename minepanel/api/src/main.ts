import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { json, urlencoded } from 'express';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.use(json({ limit: '50mb' }));
  app.use(urlencoded({ extended: true, limit: '50mb' }));

  const allowedOriginEnv = process.env.FRONTEND_URL;

  // Cho phép frontend gọi API (CORS)
  app.enableCors({
    origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
      if (
        !origin ||
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) ||
        (allowedOriginEnv && origin === allowedOriginEnv)
      ) {
        callback(null, true);
      } else {
        callback(null, true);
      }
    },
    credentials: true,
  });

  // Tự động validate DTO
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));

  // Prefix tất cả routes: /api/v1/...
  app.setGlobalPrefix('api/v1');

  const port = process.env.PORT ?? 3001;
  await app.listen(port);
  console.log(`🚀 Minepanel Backend đang chạy tại http://localhost:${port}/api/v1`);
}
bootstrap();
