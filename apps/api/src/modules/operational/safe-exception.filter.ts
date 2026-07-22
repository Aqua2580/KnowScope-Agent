import {
  ArgumentsHost,
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ExceptionFilter,
} from "@nestjs/common";

interface ErrorRequest {
  method?: string;
  originalUrl?: string;
  requestId?: string;
  url?: string;
}

interface ErrorResponse {
  status(code: number): ErrorResponse;
  json(body: unknown): void;
}

function publicMessage(exception: unknown, status: number): string | string[] {
  if (status >= 500) return "服务暂时不可用，请稍后重试";
  if (!(exception instanceof HttpException)) return "请求处理失败";
  const response = exception.getResponse();
  if (typeof response === "string") return response;
  if (response && typeof response === "object" && "message" in response) {
    const message = (response as { message?: unknown }).message;
    if (typeof message === "string") return message;
    if (Array.isArray(message) && message.every((item) => typeof item === "string")) return message;
  }
  return exception.message || "请求处理失败";
}

@Catch()
export class SafeExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(SafeExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<ErrorRequest>();
    const response = http.getResponse<ErrorResponse>();
    const status = exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const requestId = request.requestId ?? "unknown";
    if (status >= 500) {
      this.logger.error(
        JSON.stringify({
          errorType: exception instanceof Error ? exception.name : "UnknownError",
          method: request.method ?? "UNKNOWN",
          path: request.originalUrl ?? request.url ?? "unknown",
          requestId,
          status,
        }),
      );
    }
    response.status(status).json({
      code: `HTTP_${status}`,
      message: publicMessage(exception, status),
      path: request.originalUrl ?? request.url ?? null,
      requestId,
      statusCode: status,
      timestamp: new Date().toISOString(),
    });
  }
}
