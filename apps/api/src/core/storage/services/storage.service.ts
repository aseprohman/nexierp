/**
 * StorageService — kernel object storage S3/MinIO (ARSITEKTUR-BACKEND-
 * NESTJS.md §4 `core/storage`: "lampiran → MinIO; tabel lampiran core").
 *
 * - Fisik file di bucket `MINIO_BUCKET` (default `nexierp`) pada MinIO
 *   (container `nexierp-minio`, network `nexierp-net`).
 * - Registry metadata di tabel `core_files` (ddl/01c-patch-core-media.sql) —
 *   service ini MURNI object storage; penulisan registry dilakukan service
 *   pemanggil dalam transaksinya sendiri.
 * - `forcePathStyle: true` wajib untuk MinIO (bukan virtual-host style).
 * - Presigned URL GET untuk render `<img>`/unduh tanpa header Authorization
 *   (browser memuat langsung ke MinIO).
 */
import { Readable } from "node:stream";

import { Injectable, OnModuleInit } from "@nestjs/common";
import {
  CreateBucketCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl as s3GetSignedUrl } from "@aws-sdk/s3-request-presigner";

/** Info object mentah untuk STREAMING same-origin (endpoint /system/files/:id/raw). */
export interface ObjectInfo {
  /** Body S3 sebagai Readable Node (di-stream controller, tanpa buffer penuh). */
  stream: Readable;
  contentType: string;
  contentLength?: number;
}

import { EnvService } from "@/core/config";

/** Detik default masa berlaku presigned GET (1 jam). */
export const SIGNED_URL_EXPIRES_SECONDS = 3600;

@Injectable()
export class StorageService implements OnModuleInit {
  /** Klien API object storage (endpoint internal jaringan backend). */
  private readonly s3: S3Client;
  /** Klien SIGNING — endpoint yang terjangkau browser (presigned URL). */
  private readonly signer: S3Client;
  private readonly bucket: string;

  constructor(env: EnvService) {
    // Fallback process.env: pada beberapa urutan init Nest, ConfigService
    // internal config belum terisi saat provider @Global diinstansiasi.
    const endpoint = env.minioEndpoint ?? process.env.MINIO_ENDPOINT;
    this.bucket = env.minioBucket ?? process.env.MINIO_BUCKET ?? "nexierp";
    const credentials = {
      accessKeyId: env.minioAccessKey ?? process.env.MINIO_ACCESS_KEY ?? "",
      secretAccessKey: env.minioSecretKey ?? process.env.MINIO_SECRET_KEY ?? "",
    };
    this.s3 = new S3Client({
      endpoint: StorageService.normalizeEndpoint(endpoint),
      region: "us-east-1",
      credentials,
      forcePathStyle: true,
    });
    // Presigned URL dibuka BROWSER — host harus terjangkau dari luar
    // (MINIO_PUBLIC_ENDPOINT, mis. http://localhost:19000); signature
    // mengikat host, jadi klien signing terpisah, bukan string-replace.
    this.signer = new S3Client({
      endpoint: StorageService.normalizeEndpoint(
        env.minioPublicEndpoint ?? process.env.MINIO_PUBLIC_ENDPOINT ?? endpoint,
      ),
      region: "us-east-1",
      credentials,
      forcePathStyle: true,
    });
  }

  /**
   * Normalisasi endpoint MinIO:
   *  - `nexierp-minio` (dalam jaringan podman) → `http://nexierp-minio:9000`;
   *  - `localhost:19000` (dari host/test) → `http://localhost:19000`.
   * Tanpa skema → `http://` (MinIO dev tanpa TLS).
   *
   * JEBAK (terbukti nyata di deploy): WHATWG URL men-normalisasi port
   * DEFAULT (443 → "") SAAT PARSE — memaksa port 9000 ke endpoint https
   * "tanpa port" membuat presigned URL meminta :9000 (signature ikut
   * host :9000). Port 9000 kini HANYA untuk endpoint `http://` (internal
   * plaintext MinIO); `https://` selalu dibiarkan tanpa port — presigned
   * URL memakai port web biasa (443 implisit) agar SigV4 cocok dengan
   * `Host $host` di vhost deploy (routing bucket-path /nexierp/).
   */
  static normalizeEndpoint(raw: string | undefined): string {
    let ep = (raw ?? "").trim();
    if (ep === "") ep = "http://nexierp-minio:9000";
    if (!/^https?:\/\//.test(ep)) ep = `http://${ep}`;
    const withScheme = new URL(ep);
    if (withScheme.port === "" && withScheme.protocol === "http:") {
      withScheme.port = "9000";
    }
    return withScheme.toString().replace(/\/$/, "");
  }

  /** Pastikan bucket ada — buat bila belum (idempoten; 409 = sudah ada). */
  async onModuleInit(): Promise<void> {
    try {
      await this.s3.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch {
      try {
        await this.s3.send(new CreateBucketCommand({ Bucket: this.bucket }));
      } catch (err) {
        // Race antar instance — bucket dibuat proses lain dianggap sukses.
        if (!(err instanceof Error && /BucketAlreadyOwnedByYou|409/i.test(err.message))) {
          throw err;
        }
      }
    }
  }

  /** Simpan objek; kembalikan object key yang dipakai. */
  async put(
    objectKey: string,
    body: Buffer,
    contentType: string,
  ): Promise<string> {
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: objectKey,
        Body: body,
        ContentType: contentType,
      }),
    );
    return objectKey;
  }

  /**
   * Presigned URL GET — untuk `<img src>`/preview (`inline: true`,
   * response-content-disposition inline agar PDF/video render di browser)
   * atau unduh (default: attachment dengan nama file aslinya).
   */
  async signedGetUrl(
    objectKey: string,
    opts: {
      expiresInSeconds?: number;
      inline?: boolean;
      fileName?: string;
    } = {},
  ): Promise<string> {
    const expiresInSeconds = opts.expiresInSeconds ?? SIGNED_URL_EXPIRES_SECONDS;
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: objectKey,
      ...(opts.inline
        ? {
            ResponseContentDisposition: `inline${
              opts.fileName ? `; filename="${opts.fileName.replace(/"/g, "")}"` : ""
            }`,
          }
        : opts.fileName
          ? { ResponseContentDisposition: `attachment; filename="${opts.fileName.replace(/"/g, "")}"` }
          : {}),
    });
    return s3GetSignedUrl(this.signer, command, { expiresIn: expiresInSeconds });
  }

  /** Hapus objek (idempoten — object tak ada dianggap sukses). */
  async remove(objectKey: string): Promise<void> {
    await this.s3.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: objectKey }),
    );
  }

  /**
   * Info object untuk STREAMING — GetObject pada klien `s3` INTERNAL (jaringan
   * backend → MinIO): stream dibungkus StreamableFile endpoint
   * `/system/files/:id/raw` (preview same-origin) atau dikumpulkan ke Buffer
   * pengirim vendor (WA kirim status) — TANPA presigned URL/domain publik.
   */
  async getObjectInfo(objectKey: string): Promise<ObjectInfo> {
    const res = await this.s3.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: objectKey }),
    );
    return {
      stream: res.Body as Readable,
      contentType: res.ContentType ?? "application/octet-stream",
      contentLength: res.ContentLength,
    };
  }

  get bucketName(): string {
    return this.bucket;
  }
}
