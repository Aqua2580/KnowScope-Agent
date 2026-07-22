import { Controller, Get } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";

@ApiTags("health")
@Controller("health")
export class HealthController {
  @Get("live")
  @ApiOperation({ summary: "Process liveness" })
  live(): { status: "ok"; service: string } {
    return { service: "enterprise-qa-api", status: "ok" };
  }

  @Get("ready")
  @ApiOperation({ summary: "Dependency readiness placeholder" })
  ready(): { status: "initializing"; checks: Record<string, string> } {
    return {
      checks: {
        database: "not-checked",
        redis: "not-checked",
        sag: "not-checked",
      },
      status: "initializing",
    };
  }
}
