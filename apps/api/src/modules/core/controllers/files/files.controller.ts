/**
 * Controller FILES — media library terpusat (TIPIS).
 *
 * POST   /system/files                  — unggah file (base64 JSON; cap 8 MB;
 *                                         boleh bawa idCoreModules/idKategori)
 * GET    /system/files                  — daftar file HIDUP (filter scope/
 *                                         search/modul/kategori, paginasi)
 * GET    /system/files/kategori         — daftar kategori hidup + jumlahFile
 * POST   /system/files/kategori         — tambah kategori (409 NAMA_DIPAKAI)
 * PATCH  /system/files/kategori/:id     — ubah kategori (lock `version` →
 *                                         409 VERSI_BENTROK)
 * DELETE /system/files/kategori/:id     — soft delete kategori + file terkait
 *                                         jadi "Tanpa kategori" (SET NULL)
 * GET    /system/files/:id/raw          — STREAM isi file same-origin
 *                                         (StreamableFile inline) — preview
 *                                         FE tanpa presign (404 bila
 *                                         soft-deleted)
 * GET    /system/files/:id/url          — presigned URL GET (1 jam) — 404
 *                                         bila file sudah soft-deleted
 *                                         (kompatibilitas — FE kini raw)
 * DELETE /system/files/:id              — SOFT DELETE file (deleted_at +
 *                                         version+1; object MinIO dibersihkan
 *                                         sweep terpisah — deferred)
 *
 * RUTE STATIS ("kategori") DIDEKLARASIKAN SEBELUM RUTE BER-PARAMETER agar
 * Nest tidak menelan "kategori" sebagai :id (ddl/44).
 * Fisik di MinIO (bucket `nexierp`); metadata di `core_files` +
 * `core_media_categories` (ddl/01c + ddl/44).
 * Penegakan permission = route-centric (PermissionsGuard v2 via core_routes).
 */
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  StreamableFile,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiProduces, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import { JwtAuthGuard } from "@/core/auth";
import type { RequestLike } from "@/core/auth";
import {
  CurrentUser,
  PermissionsGuard,
  type AuthenticatedUser,
} from "@/core/rbac";
import {
  ApiAuthProblems,
  ApiFileResponse,
  ApiProblem400,
  ApiProblem404,
  ApiProblem409,
  ApiZodBody,
  ApiZodOk,
  parseWith,
} from "@/core/common";

import {
  fileViewSchema,
  filesListQuerySchema,
  mediaKategoriCreateSchema,
  mediaKategoriListQuerySchema,
  mediaKategoriUpdateSchema,
  mediaKategoriViewSchema,
  okDataSchema,
  signedUrlSchema,
  uploadFileSchema,
} from "@nexierp/schemas";

import { auditActor } from "@/modules/core/shared/audit-actor";
import { FilesService } from "@/modules/core/services/files/files.service";

@ApiTags("system/files")
@ApiBearerAuth()
@Controller("system/files")
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class FilesController {
  constructor(private readonly filesService: FilesService) {}

  /** Unggah file baru → registry + MinIO (boleh bawa modul/kategori — ddl/44). */
  @Post()
  @ApiZodBody(
    uploadFileSchema,
    "File dikirim base64; cap 8 MB ditegakkan server. idCoreModules/idKategori opsional — wajib valid bila diisi (404 SYS-404).",
  )
  @ApiZodOk({
    data: fileViewSchema,
    status: 201,
    description: "File tersimpan & terdaftar.",
  })
  @ApiProblem400()
  @ApiProblem404("Modul / kategori tidak ditemukan (SYS-404).")
  @ApiAuthProblems()
  async upload(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<unknown> {
    const input = await parseWith(uploadFileSchema, body);
    return {
      data: await this.filesService.upload(input, auditActor(user!, req)),
    };
  }

  /** Daftar file HIDUP terdaftar (soft-deleted tak pernah tampil — ddl/44). */
  @Get()
  @ApiZodOk({
    data: z.array(fileViewSchema),
    meta: true,
    description: "Page file hidup (terbaru dulu).",
  })
  @ApiAuthProblems()
  async list(@Query() query: Record<string, unknown>): Promise<unknown> {
    const q = await parseWith(filesListQuerySchema, query);
    const { data, total, page, limit } = await this.filesService.list(q);
    return {
      data,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  // --- Kategori (rute statis — SEBELUM rute ber-parameter) --------------------

  /** Daftar kategori HIDUP + jumlah file hidup per kategori (ddl/44). */
  @Get("kategori")
  @ApiZodOk({
    data: z.array(mediaKategoriViewSchema),
    description: "Kategori hidup (deleted_at IS NULL) — jumlahFile dihitung server.",
  })
  @ApiAuthProblems()
  async listKategori(@Query() query: Record<string, unknown>): Promise<unknown> {
    const q = await parseWith(mediaKategoriListQuerySchema, query);
    return { data: await this.filesService.listKategori(q) };
  }

  /** Tambah kategori — NULL modul = kategori bersama (409 bila nama dipakai). */
  @Post("kategori")
  @ApiZodBody(mediaKategoriCreateSchema, "Nama 1..100; keterangan ≤200; modul opsional.")
  @ApiZodOk({
    data: mediaKategoriViewSchema,
    status: 201,
    description: "Kategori dibuat (version awal 1).",
  })
  @ApiProblem400()
  @ApiProblem404("Modul tidak ditemukan (SYS-404).")
  @ApiProblem409("Nama kategori sudah dipakai dalam lingkup modul sama (NAMA_DIPAKAI).")
  @ApiAuthProblems()
  async createKategori(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<unknown> {
    const input = await parseWith(mediaKategoriCreateSchema, body);
    return {
      data: await this.filesService.createKategori(input, auditActor(user!, req)),
    };
  }

  /** Ubah kategori — optimistic lock `version` (409 VERSI_BENTROK bila stale). */
  @Patch("kategori/:id")
  @ApiZodBody(
    mediaKategoriUpdateSchema,
    "Sertakan `version` hasil GET terakhir; minimal satu field lain ikut dikirim.",
  )
  @ApiZodOk({
    data: mediaKategoriViewSchema,
    description: "Kategori terubah — version naik +1.",
  })
  @ApiProblem400()
  @ApiProblem404("Kategori tidak ditemukan / sudah terhapus (SYS-404).")
  @ApiProblem409(
    "Version bentrok (VERSI_BENTROK) atau nama duplikat (NAMA_DIPAKAI).",
  )
  @ApiAuthProblems()
  async updateKategori(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<unknown> {
    const input = await parseWith(mediaKategoriUpdateSchema, body);
    return {
      data: await this.filesService.updateKategori(id, input, auditActor(user!, req)),
    };
  }

  /** Hapus kategori (soft) — file terkait jadi "Tanpa kategori" (SET NULL). */
  @Delete("kategori/:id")
  @ApiZodOk({ data: okDataSchema, description: "Kategori soft-deleted; aset aman." })
  @ApiProblem404("Kategori tidak ditemukan / sudah terhapus (SYS-404).")
  @ApiAuthProblems()
  async removeKategori(
    @Param("id") id: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<unknown> {
    return {
      data: await this.filesService.removeKategori(id, auditActor(user!, req)),
    };
  }

  // --- Rute ber-parameter (file) ----------------------------------------------

  /**
   * STREAM same-origin (ddl-era presign dihapus untuk preview ERP) —
   * `GET /system/files/:id/raw` mengalirkan object MinIO (GetObject INTERNAL)
   * sebagai StreamableFile dengan `Content-Type` asli + `Content-Disposition:
   * inline`. Preview `<img>/<video>/<iframe>` FE memuat URL ini langsung
   * (`mediaRawUrl(fileId)` — lib/media.ts) TANPA presigned URL, jadi valid
   * di dev maupun server tanpa MINIO_PUBLIC_ENDPOINT/vhost.
   *
   * OTORISASI COOKIE untuk `<img src>`: klien fetch media via cookie sesi
   * httpOnly (Bukan header Authorization). Cookie SameSite=Lax TERKIRIM bila
   * FE & API same-site (dev localhost:3000 ↔ localhost:3001; server satu
   * domain) — JANGAN ubah mode cookie sesi untuk endpoint ini.
   *
   * 404 bila file tidak ada / sudah soft-deleted (ddl/44).
   */
  @Get(":id/raw")
  @ApiProduces("application/octet-stream")
  @ApiFileResponse(
    "application/octet-stream",
    "Stream isi file (inline; Content-Type dari object MinIO).",
  )
  @ApiProblem404("File tidak ditemukan / sudah terhapus (SYS-404).")
  @ApiAuthProblems()
  streamRaw(@Param("id") id: string): Promise<StreamableFile> {
    return this.filesService.streamRaw(id).then((raw) =>
      // Kutip/backslash/newline dibuang dari nama file — header injection-safe
      // (pola StorageService.signedGetUrl). Content-Length hanya bila S3
      // mengirim ukuran (stream chunked tanpa itu).
      new StreamableFile(raw.stream, {
        type: raw.contentType,
        ...(raw.contentLength != null ? { length: raw.contentLength } : {}),
        disposition: `inline; filename="${raw.fileName.replace(/["\\\r\n]/g, "")}"`,
      }),
    );
  }

  /**
   * Presigned URL GET (1 jam) — `?inline=1` untuk preview (PDF render di
   * iframe, image di <img>); default attachment (unduh). 404 bila file
   * tidak ada atau sudah soft-deleted (ddl/44).
   *
   * KOMPATIBILITAS: FE apps/web sudah memakai `:id/raw` (stream same-origin);
   * endpoint presign dipertahankan untuk pemakai lama luar apps/web.
   */
  @Get(":id/url")
  @ApiZodOk({
    data: signedUrlSchema,
    description: "URL bertanda tangan 1 jam.",
  })
  @ApiProblem404("File tidak ditemukan / sudah terhapus (SYS-404).")
  @ApiAuthProblems()
  async signedUrl(
    @Param("id") id: string,
    @Query("inline") inline: string | undefined,
  ): Promise<unknown> {
    return {
      data: await this.filesService.signedUrl(id, {
        inline: inline === "1" || inline === "true",
      }),
    };
  }

  /**
   * Hapus file — SOFT DELETE (ddl/44): deleted_at=now(), version+1 DALAM
   * tx + audit. Object MinIO tidak disentuh (sweep terpisah — deferred).
   */
  @Delete(":id")
  @ApiZodOk({ data: okDataSchema, description: "File soft-deleted." })
  @ApiProblem404("File tidak ditemukan / sudah terhapus (SYS-404).")
  @ApiAuthProblems()
  async remove(
    @Param("id") id: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<unknown> {
    return {
      data: await this.filesService.remove(id, auditActor(user!, req)),
    };
  }
}
