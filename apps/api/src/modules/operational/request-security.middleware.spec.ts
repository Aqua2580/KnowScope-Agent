import { RequestSecurityMiddleware } from "./request-security.middleware.js";

function fixtures(requestId?: string) {
  const request = { headers: requestId ? { "x-request-id": requestId } : {} };
  const response = { setHeader: vi.fn() };
  const next = vi.fn();
  return { next, request, response };
}

describe("RequestSecurityMiddleware", () => {
  it("preserves a valid UUID request ID and sets security headers", () => {
    const requestId = "018f82d1-4886-7ff0-808e-185f95ea712e";
    const { next, request, response } = fixtures(requestId);

    new RequestSecurityMiddleware().use(request, response, next);

    expect(request).toHaveProperty("requestId", requestId);
    expect(response.setHeader).toHaveBeenCalledWith("X-Request-ID", requestId);
    expect(response.setHeader).toHaveBeenCalledWith("X-Content-Type-Options", "nosniff");
    expect(next).toHaveBeenCalledOnce();
  });

  it("replaces an invalid request ID", () => {
    const { next, request, response } = fixtures("log-injection\nvalue");

    new RequestSecurityMiddleware().use(request, response, next);

    expect(request).toHaveProperty("requestId", expect.stringMatching(/^[0-9a-f-]{36}$/));
    expect(response.setHeader).not.toHaveBeenCalledWith("X-Request-ID", "log-injection\nvalue");
  });
});
