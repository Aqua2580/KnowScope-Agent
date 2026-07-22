import { HttpStatus } from "@nestjs/common";

import { ReadinessProbe } from "./dependency-readiness.probe.js";
import { HealthController } from "./health.controller.js";

class StubReadinessProbe extends ReadinessProbe {
  constructor(private readonly ready: boolean) {
    super();
  }

  async check() {
    return { checks: { database: this.ready ? "ok" as const : "unavailable" as const }, ready: this.ready };
  }
}

function responseStub() {
  const response = {
    json: vi.fn(),
    status: vi.fn(),
  };
  response.status.mockReturnValue(response);
  return response;
}

describe("HealthController", () => {
  it("reports process liveness without probing dependencies", () => {
    expect(new HealthController(new StubReadinessProbe(false)).live()).toEqual({
      service: "knowscope-agent-api",
      status: "ok",
    });
  });

  it.each([
    [true, HttpStatus.OK, "ready"],
    [false, HttpStatus.SERVICE_UNAVAILABLE, "not-ready"],
  ])("maps readiness %s to HTTP status", async (ready, status, label) => {
    const response = responseStub();

    await new HealthController(new StubReadinessProbe(ready)).ready(response);

    expect(response.status).toHaveBeenCalledWith(status);
    expect(response.json).toHaveBeenCalledWith(expect.objectContaining({ status: label }));
  });
});
