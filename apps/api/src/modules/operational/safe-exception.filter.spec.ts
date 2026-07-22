import { BadRequestException } from "@nestjs/common";

import { SafeExceptionFilter } from "./safe-exception.filter.js";

function hostStub() {
  const response = { json: vi.fn(), status: vi.fn() };
  response.status.mockReturnValue(response);
  const request = { method: "GET", originalUrl: "/secret", requestId: "request-1" };
  return {
    host: { switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }) },
    response,
  };
}

describe("SafeExceptionFilter", () => {
  it("keeps safe validation messages and includes the request ID", () => {
    const { host, response } = hostStub();

    new SafeExceptionFilter().catch(new BadRequestException("invalid input"), host as never);

    expect(response.status).toHaveBeenCalledWith(400);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: "invalid input", requestId: "request-1" }),
    );
  });

  it("does not expose unexpected server exception details", () => {
    const { host, response } = hostStub();

    new SafeExceptionFilter().catch(new Error("database password leaked"), host as never);

    expect(response.status).toHaveBeenCalledWith(500);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: "服务暂时不可用，请稍后重试" }),
    );
    expect(JSON.stringify(response.json.mock.calls)).not.toContain("database password leaked");
  });
});
