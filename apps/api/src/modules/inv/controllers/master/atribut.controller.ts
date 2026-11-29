/**
 * Controller Atribut varian + Nilai Atribut (patch 03).
 *
 * GET    /inventory/master/atribut              — Page<AtributView>
 * POST   /inventory/master/atribut              — buat atribut
 * GET    /inventory/master/atribut/:id          — detail
 * PATCH  /inventory/master/atribut/:id          — ubah (409 INV-017)
 * DELETE /inventory/master/atribut/:id          — hapus lunak (409 INV-002)
 * GET    /inventory/master/atribut/:id/nilai    — NilaiAtributView[]
 * POST   /inventory/master/atribut/:id/nilai    — tambah nilai
 * PATCH  /inventory/master/atributnilai/:id     — ubah nilai (409 INV-017)
 * DELETE /inventory/master/atributnilai/:id     — hapus lunak nilai (409 INV-002)
 */
import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import { JwtAuthGuard, type RequestLike } from "@/core/auth";
import { CurrentUser, PermissionsGuard, type AuthenticatedUser } from "@/core/rbac";
import {
  ApiAuthProblems,
  ApiIdParam,
  ApiPageQueries,
  ApiProblem400,
  ApiProblem404,
  ApiProblem409,
  ApiZodBody,
  ApiZodOk,
  parseWith,
} from "@/core/common";
import {
  atributCreateSchema,
  atributUpdateSchema,
  atributViewSchema,
  nilaiAtributCreateSchema,
  nilaiAtributUpdateSchema,
  nilaiAtributViewSchema,
} from "@nexierp/schemas";

import { mutationCtx } from "@/modules/inv/shared/inv.views";
import { AtributService } from "@/modules/inv/services/master/atribut.service";

@ApiTags("inventory")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("inventory/master/atribut")
export class AtributController {
  constructor(private readonly atribut: AtributService) {}

  @Get()
  @ApiPageQueries()
  @ApiZodOk({ data: z.array(atributViewSchema), meta: true, description: "Halaman atribut varian." })
  @ApiAuthProblems()
  @ApiProblem400()
  async list(@Query() query: unknown) {
    return await this.atribut.list(query);
  }

  @Post()
  @ApiZodBody(atributCreateSchema)
  @ApiZodOk({ data: atributViewSchema, status: 201, description: "Atribut dibuat." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem409("Kode atribut duplikat.")
  async create(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(atributCreateSchema, body);
    return { data: await this.atribut.create(dto, mutationCtx(user, req)) };
  }

  @Get(":id")
  @ApiIdParam()
  @ApiZodOk({ data: atributViewSchema, description: "Detail atribut." })
  @ApiAuthProblems()
  @ApiProblem404("Atribut tidak ditemukan (INV-018).")
  async get(@Param("id") id: string) {
    return { data: await this.atribut.get(id) };
  }

  @Patch(":id")
  @ApiIdParam()
  @ApiZodBody(atributUpdateSchema)
  @ApiZodOk({ data: atributViewSchema, description: "Atribut diubah." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Atribut tidak ditemukan (INV-018).")
  @ApiProblem409("Versi bentrok (INV-017).")
  async update(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(atributUpdateSchema, body);
    return { data: await this.atribut.update(id, dto, mutationCtx(user, req)) };
  }

  @Delete(":id")
  @ApiIdParam()
  @ApiZodOk({ data: z.object({ ok: z.literal(true) }), description: "Atribut dihapus lunak." })
  @ApiAuthProblems()
  @ApiProblem404("Atribut tidak ditemukan (INV-018).")
  @ApiProblem409("Masih punya nilai terkurasi (INV-002).")
  async remove(
    @Param("id") id: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    return { data: await this.atribut.remove(id, mutationCtx(user, req)) };
  }

  /* ---------------- Nilai atribut ---------------- */

  @Get(":id/nilai")
  @ApiIdParam()
  @ApiZodOk({
    data: z.array(nilaiAtributViewSchema),
    description: "Nilai terkurasi satu atribut (urut urutan).",
  })
  @ApiAuthProblems()
  @ApiProblem404("Atribut tidak ditemukan (INV-018).")
  async listNilai(@Param("id") id: string) {
    return { data: await this.atribut.listNilai(id) };
  }

  @Post(":id/nilai")
  @ApiIdParam()
  @ApiZodBody(nilaiAtributCreateSchema)
  @ApiZodOk({ data: nilaiAtributViewSchema, status: 201, description: "Nilai atribut dibuat." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Atribut tidak ditemukan (INV-018).")
  @ApiProblem409("Nilai duplikat pada atribut yang sama.")
  async createNilai(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(nilaiAtributCreateSchema, body);
    return { data: await this.atribut.createNilai(id, dto, mutationCtx(user, req)) };
  }
}

/** Endpoint nilai atribut ber-param id nilai (path terpisah `atributnilai`). */
@ApiTags("inventory")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("inventory/master/atributnilai")
export class NilaiAtributController {
  constructor(private readonly atribut: AtributService) {}

  @Patch(":id")
  @ApiIdParam()
  @ApiZodBody(nilaiAtributUpdateSchema)
  @ApiZodOk({ data: nilaiAtributViewSchema, description: "Nilai atribut diubah." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Nilai atribut tidak ditemukan (INV-018).")
  @ApiProblem409("Versi bentrok (INV-017).")
  async update(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(nilaiAtributUpdateSchema, body);
    return { data: await this.atribut.updateNilai(id, dto, mutationCtx(user, req)) };
  }

  @Delete(":id")
  @ApiIdParam()
  @ApiZodOk({ data: z.object({ ok: z.literal(true) }), description: "Nilai atribut dihapus lunak." })
  @ApiAuthProblems()
  @ApiProblem404("Nilai atribut tidak ditemukan (INV-018).")
  @ApiProblem409("Masih dipakai varian (INV-002).")
  async remove(
    @Param("id") id: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    return { data: await this.atribut.removeNilai(id, mutationCtx(user, req)) };
  }
}
