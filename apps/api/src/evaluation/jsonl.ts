import { readFile } from "node:fs/promises";
import type { ZodType } from "zod";

export async function readJsonLines<T>(filePath: string, schema: ZodType<T>): Promise<T[]> {
  const content = await readFile(filePath, "utf8");
  const values: T[] = [];
  for (const [index, rawLine] of content.split(/\r?\n/).entries()) {
    const line = rawLine.trim();
    if (!line) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch (error) {
      throw new Error(`${filePath}:${index + 1} 不是有效JSON`, { cause: error });
    }
    const result = schema.safeParse(parsed);
    if (!result.success) {
      throw new Error(`${filePath}:${index + 1} 不符合评测数据契约：${result.error.message}`);
    }
    values.push(result.data);
  }
  return values;
}
