import { UnsupportedMediaTypeException } from "@nestjs/common";

import { KnowledgeTextExtractionService } from "./text-extraction.service.js";

describe("KnowledgeTextExtractionService", () => {
  const service = new KnowledgeTextExtractionService();

  it("normalizes UTF-8 Markdown before indexing", () => {
    const result = service.extract({
      buffer: Buffer.from("# Policy\r\n\r\nTen days.\r\n"),
      mimetype: "text/markdown",
      originalname: "policy.md",
      size: 26,
    });

    expect(result.text).toBe("# Policy\n\nTen days.");
    expect(result.mediaType).toBe("text/markdown");
  });

  it("fails closed for formats without a registered parser", () => {
    expect(() =>
      service.extract({
        buffer: Buffer.from("pdf"),
        mimetype: "application/pdf",
        originalname: "policy.pdf",
        size: 3,
      }),
    ).toThrow(UnsupportedMediaTypeException);
  });
});
