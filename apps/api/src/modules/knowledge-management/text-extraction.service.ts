import { BadRequestException, Injectable, UnsupportedMediaTypeException } from "@nestjs/common";

export interface UploadedKnowledgeFile {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
  size: number;
}

export interface ExtractedKnowledgeText {
  mediaType: string;
  text: string;
}

const TEXT_MEDIA_TYPES = new Set([
  "application/csv",
  "application/json",
  "application/octet-stream",
  "text/csv",
  "text/markdown",
  "text/plain",
]);

@Injectable()
export class KnowledgeTextExtractionService {
  extract(file: UploadedKnowledgeFile): ExtractedKnowledgeText {
    const extension = file.originalname.toLowerCase().split(".").pop() ?? "";
    const supportedExtension = ["csv", "json", "md", "markdown", "txt"].includes(extension);
    if (!TEXT_MEDIA_TYPES.has(file.mimetype) || !supportedExtension) {
      throw new UnsupportedMediaTypeException(
        "当前阶段支持 TXT、Markdown、CSV 和 JSON；PDF、DOCX 将在后续解析器阶段接入",
      );
    }

    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(file.buffer);
    } catch {
      throw new BadRequestException("文档必须使用 UTF-8 编码");
    }
    text = text.replace(/\r\n?/g, "\n").replace(/\u0000/g, "").trim();
    if (text.length < 2) throw new BadRequestException("文档内容为空");
    return {
      mediaType: file.mimetype === "application/octet-stream" ? "text/plain" : file.mimetype,
      text,
    };
  }
}
