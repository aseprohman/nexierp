/**
 * Kaskade WILAYAH portal — endpoint ECOM publik milik portal sendiri
 * (master CORE baca-saja via facade; /system/wilayah = admin-only → 403
 * untuk member — temuan audit 2026-11-19):
 *   GET /ecom/portal/wilayah/provinsi
 *   GET /ecom/portal/wilayah/kota?filter[idProvinsi]=
 *   GET /ecom/portal/wilayah/kecamatan?filter[idKota]=
 *   GET /ecom/portal/wilayah/kelurahan?filter[idKecamatan]=
 * Lookup tanpa paginasi UI — `limit` 200 (maks kontrak; satu induk selalu
 * < 200 baris). Publik — tamu checkout pun bisa memakai.
 */

import { apiGet } from "@/lib/api-client";
import type {
  WilayahKecamatanView,
  WilayahKelurahanView,
  WilayahKotaView,
  WilayahProvinsiView,
} from "@nexierp/schemas";

const LIMIT_LOOKUP = 200;

export async function ambilProvinsi(): Promise<WilayahProvinsiView[]> {
  const env = await apiGet<WilayahProvinsiView[]>(
    `/ecom/portal/wilayah/provinsi?limit=${LIMIT_LOOKUP}`,
  );
  return Array.isArray(env) ? env : [];
}

export async function ambilKota(idProvinsi: number): Promise<WilayahKotaView[]> {
  const env = await apiGet<WilayahKotaView[]>(
    `/ecom/portal/wilayah/kota?limit=${LIMIT_LOOKUP}&filter[idProvinsi]=${idProvinsi}`,
  );
  return Array.isArray(env) ? env : [];
}

export async function ambilKecamatan(idKota: number): Promise<WilayahKecamatanView[]> {
  const env = await apiGet<WilayahKecamatanView[]>(
    `/ecom/portal/wilayah/kecamatan?limit=${LIMIT_LOOKUP}&filter[idKota]=${idKota}`,
  );
  return Array.isArray(env) ? env : [];
}

export async function ambilKelurahan(
  idKecamatan: number,
): Promise<WilayahKelurahanView[]> {
  const env = await apiGet<WilayahKelurahanView[]>(
    `/ecom/portal/wilayah/kelurahan?limit=${LIMIT_LOOKUP}&filter[idKecamatan]=${idKecamatan}`,
  );
  return Array.isArray(env) ? env : [];
}
