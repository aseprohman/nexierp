"use client";

/**
 * KoordinatPicker — komponen LINTAS MODUL (dipakai INV gudang, konsumen
 * berikutnya): capture koordinat via peta Google Maps resmi
 * (`@vis.gl/react-google-maps`) — klik peta → marker terpasang, marker bisa
 * digeser, tombol "Gunakan lokasi saya" (geolocation), "Kosongkan".
 *
 * Tanpa `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` → jatuh ramah ke kotak info (pola
 * `WilayahPicker`): input manual latitude/longitude di form pemanggil tetap
 * berfungsi. Peta tidak memasang listener ikon POI (klik ikon ≠ capture).
 */

import { useEffect, useState } from "react";
import { APIProvider, Map, Marker, useMap } from "@vis.gl/react-google-maps";
import { LocateFixed, MapPin, X } from "@/components/icons";
import { Button } from "@/components/ui/button";

const API_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "";

/** Pusat awal peta bila koordinat belum ada — monas Jakarta. */
const PUSAT_AWAL = { lat: -6.2, lng: 106.816666 };

export interface TitikKoordinat {
  lat: number;
  lng: number;
}

/** Ikat kamera peta ke titik terpilih (panTo) — tax hanya saat titik berubah. */
function KameraPengikatan({ titik }: { titik: TitikKoordinat | null }) {
  const map = useMap();
  useEffect(() => {
    if (map && titik) {
      map.panTo(titik);
    }
  }, [map, titik]);
  return null;
}

export function KoordinatPicker(props: {
  label?: string;
  latitude: number | null;
  longitude: number | null;
  onChange: (latitude: number | null, longitude: number | null) => void;
}) {
  const titik: TitikKoordinat | null =
    props.latitude != null && props.longitude != null
      ? { lat: props.latitude, lng: props.longitude }
      : null;
  const [geoPending, setGeoPending] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  const ambil = (lat: number, lng: number) => props.onChange(lat, lng);

  const gunakanLokasiSaya = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoError("Browser tidak mendukung geolocation.");
      return;
    }
    setGeoPending(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoPending(false);
        ambil(pos.coords.latitude, pos.coords.longitude);
      },
      () => {
        setGeoPending(false);
        setGeoError("Izin lokasi ditolak / tidak tersedia — klik peta atau isi manual.");
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  if (!API_KEY) {
    return (
      <div className="grid gap-1 rounded-md border border-dashed p-2">
        <p className="text-xs text-muted-foreground">
          Peta Google Maps tidak aktif — <code className="font-mono">NEXT_PUBLIC_GOOGLE_MAPS_API_KEY</code>{" "}
          belum diisi (Maps JavaScript API). Silakan isi latitude/longitude manual
          di kolom yang tersedia.
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-1 rounded-md border border-dashed p-2">
      <p className="text-xs font-semibold">
        {props.label ?? "Koordinat (klik peta / geser marker / gunakan lokasi saya)"}
      </p>
      <div className="overflow-hidden rounded-md border">
        <APIProvider apiKey={API_KEY}>
          <Map
            // Kamera bebas dipan-zoom user; titik terpilih diikat KameraPengikatan.
            style={{ width: "100%", height: 260 }}
            defaultCenter={titik ?? PUSAT_AWAL}
            defaultZoom={titik ? 15 : 10}
            clickableIcons={false}
            disableDoubleClickZoom={false}
            onClick={(e) => {
              const p = e.detail.latLng;
              if (p) ambil(p.lat, p.lng);
            }}
          >
            {titik && (
              <Marker
                position={titik}
                draggable
                onDragEnd={(e) => {
                  const p = (e as unknown as { latLng?: google.maps.LatLng }).latLng;
                  if (p) ambil(p.lat(), p.lng());
                }}
              />
            )}
            <KameraPengikatan titik={titik} />
          </Map>
        </APIProvider>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={geoPending}
          onClick={gunakanLokasiSaya}
        >
          <LocateFixed className="size-4" /> {geoPending ? "Mengambil…" : "Gunakan lokasi saya"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={!titik}
          onClick={() => props.onChange(null, null)}
        >
          <X className="size-4" /> Kosongkan
        </Button>
        <span className="font-mono text-xs text-muted-foreground">
          <MapPin className="mr-1 inline size-3" aria-hidden />
          {titik ? `${titik.lat.toFixed(6)}, ${titik.lng.toFixed(6)}` : "belum dipilih"}
        </span>
      </div>
      {geoError && <p className="text-xs text-destructive">{geoError}</p>}
    </div>
  );
}
