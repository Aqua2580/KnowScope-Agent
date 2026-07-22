import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const files = execFileSync(
  "git",
  ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
  { cwd: root, encoding: "utf8" },
)
  .split("\0")
  .filter(Boolean)
  .map((file) => file.replaceAll("\\", "/"));

const forbiddenNames = new Set([
  ".env",
  "credentials.json",
  "id_dsa",
  "id_ed25519",
  "id_rsa",
  "secrets.json",
]);
const textExtensions = new Set([
  ".css", ".env", ".example", ".html", ".js", ".json", ".jsx", ".md",
  ".mjs", ".sh", ".sql", ".ts", ".tsx", ".txt", ".yaml", ".yml",
]);
const secretPatterns = [
  ["PEM private key", /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  ["AWS access key", /\bAKIA[0-9A-Z]{16}\b/],
  ["GitHub personal access token", /\bgh[pousr]_[A-Za-z0-9]{30,}\b/],
  ["model API key", /\bsk-[A-Za-z0-9_-]{24,}\b/],
  ["JWT", /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/],
];
const findings = [];

for (const file of files) {
  const basename = path.posix.basename(file);
  if (forbiddenNames.has(basename) || (/^\.env\./.test(basename) && basename !== ".env.example")) {
    findings.push(`${file}: forbidden secret-bearing filename`);
    continue;
  }
  if (!textExtensions.has(path.posix.extname(file)) && basename !== ".env.example") continue;

  let content;
  try {
    content = readFileSync(path.join(root, file), "utf8");
  } catch {
    continue;
  }
  const scanContent = content.replaceAll("sk-this-should-never-be-logged", "[TEST_REDACTION_VALUE]");
  for (const [label, pattern] of secretPatterns) {
    if (pattern.test(scanContent)) findings.push(`${file}: possible ${label}`);
  }
  if (file.startsWith("evals/knowledge/") && file.endsWith(".md") && !content.includes("完全合成")) {
    findings.push(`${file}: synthetic evaluation document is missing the 完全合成 label`);
  }
}

const smokeReportPath = path.join(root, "evals", "reports", "smoke-report.md");
try {
  const report = readFileSync(smokeReportPath, "utf8");
  if (!report.includes("SMOKE") || !report.includes("不能作为简历性能数据")) {
    findings.push("evals/reports/smoke-report.md: missing non-performance disclaimer");
  }
} catch {
  findings.push("evals/reports/smoke-report.md: required smoke report is missing");
}

if (findings.length > 0) {
  console.error("Security scan failed:\n" + findings.map((item) => `- ${item}`).join("\n"));
  process.exitCode = 1;
} else {
  console.log(`Security scan passed (${files.length} repository files checked).`);
}
