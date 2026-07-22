import { Controller, Get, HttpStatus, Res } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";

import { ReadinessProbe } from "./dependency-readiness.probe.js";

interface HealthResponse {
  status(code: number): HealthResponse;
  json(body: unknown): void;
}

@ApiTags("health")
@Controller("health")
export class HealthController {
  constructor(private readonly readiness: ReadinessProbe) {}

  @Get("live")
  @ApiOperation({ summary: "Process liveness" })
  live(): { status: "ok"; service: string } {
    return { service: "knowscope-agent-api", status: "ok" };
  }

  @Get("ready")
  @ApiOperation({ summary: "Required dependency readiness" })
  async ready(@Res() response: HealthResponse): Promise<void> {
    const result = await this.readiness.check();
    response
      .status(result.ready ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE)
      .json({
        checks: result.checks,
        service: "knowscope-agent-api",
        status: result.ready ? "ready" : "not-ready",
      });
  }
}
