import { CitationValidator, InvalidCitationError } from "./citation-validator.js";

const evidence = [
  {
    chunkId: "chunk-1",
    content: "Annual leave is ten days.",
    documentId: "doc-1",
    evidenceId: "E1",
    score: 0.9,
    sourceId: "source-hr",
    sourceUrl: "/documents/doc-1#chunk-1",
    title: "Leave policy",
  },
];

describe("CitationValidator", () => {
  const validator = new CitationValidator();

  it("returns citations that exist in the execution registry", () => {
    expect(validator.validate("员工年假为十天 [E1]。", evidence)).toEqual([
      {
        documentId: "doc-1",
        evidenceId: "E1",
        sourceUrl: "/documents/doc-1#chunk-1",
        title: "Leave policy",
      },
    ]);
  });

  it("rejects citations invented by the model", () => {
    expect(() => validator.validate("员工年假为十天 [E2]。", evidence)).toThrow(InvalidCitationError);
  });

  it("rejects a grounded answer that omits citations", () => {
    expect(() => validator.validate("员工年假为十天。", evidence)).toThrow(InvalidCitationError);
  });
});
