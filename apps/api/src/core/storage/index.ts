// storage — barrel area object storage + media library kernel (_forwarding_;
// file kind pindah ke folder kind: services/, repositories/, types/ — simbol
// publik sama seperti sebelum refactor; repositori tidak diekspor di sini,
// module wiring langsung ke path filenya).
export { StorageModule } from "@/core/storage/storage.module";
export * from "@/core/storage/services/storage.service";
export * from "@/core/storage/services/media-library.service";
export * from "@/core/storage/types/media-types";
