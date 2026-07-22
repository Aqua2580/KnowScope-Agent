import { MiddlewareConsumer, Module, type NestModule } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";

import { RequestSecurityMiddleware } from "./request-security.middleware.js";
import { SafeExceptionFilter } from "./safe-exception.filter.js";

@Module({
  providers: [
    RequestSecurityMiddleware,
    SafeExceptionFilter,
    { provide: APP_FILTER, useExisting: SafeExceptionFilter },
  ],
})
export class OperationalModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestSecurityMiddleware).forRoutes("*");
  }
}
