import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { Injectable, OnModuleDestroy, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

export abstract class KnowledgeObjectStorage {
  abstract putObject(key: string, content: Buffer | string, contentType: string): Promise<void>;
  abstract getTextObject(key: string): Promise<string>;
  abstract deleteObject(key: string): Promise<void>;
}

@Injectable()
export class S3KnowledgeObjectStorage extends KnowledgeObjectStorage implements OnModuleDestroy {
  private readonly bucket: string;
  private readonly client: S3Client;
  private bucketReady: Promise<void> | null = null;

  constructor(config: ConfigService) {
    super();
    this.bucket = config.get<string>("S3_BUCKET", "enterprise-qa-documents");
    this.client = new S3Client({
      credentials: {
        accessKeyId: config.get<string>("S3_ACCESS_KEY", "enterprise_qa"),
        secretAccessKey: config.get<string>("S3_SECRET_KEY", "enterprise_qa_dev"),
      },
      endpoint: config.get<string>("S3_ENDPOINT", "http://localhost:9000"),
      forcePathStyle: true,
      region: config.get<string>("S3_REGION", "us-east-1"),
    });
  }

  onModuleDestroy(): void {
    this.client.destroy();
  }

  async putObject(key: string, content: Buffer | string, contentType: string): Promise<void> {
    await this.ensureBucket();
    try {
      await this.client.send(
        new PutObjectCommand({
          Body: content,
          Bucket: this.bucket,
          ContentType: contentType,
          Key: key,
        }),
      );
    } catch {
      throw new ServiceUnavailableException("文档对象存储暂时不可用");
    }
  }

  async getTextObject(key: string): Promise<string> {
    await this.ensureBucket();
    try {
      const response = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      if (!response.Body) throw new Error("empty object body");
      return response.Body.transformToString("utf-8");
    } catch {
      throw new ServiceUnavailableException("无法读取待索引文档");
    }
  }

  async deleteObject(key: string): Promise<void> {
    await this.ensureBucket();
    try {
      await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
    } catch {
      throw new ServiceUnavailableException("无法删除文档对象");
    }
  }

  private async ensureBucket(): Promise<void> {
    this.bucketReady ??= this.initializeBucket();
    return this.bucketReady;
  }

  private async initializeBucket(): Promise<void> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch {
      try {
        await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
      } catch {
        this.bucketReady = null;
        throw new ServiceUnavailableException("文档对象存储桶不可用");
      }
    }
  }
}
