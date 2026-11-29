/**
 * StorageModule — kernel object storage S3/MinIO (global; satu klien untuk
 * seluruh modul). Registry metadata: `core_files` (ddl/01c). Query Drizzle
 * hanya di repositories/ (files + media-categories).
 */
import { Module, Global } from "@nestjs/common";

import { FilesRepository } from "@/core/storage/repositories/files.repository";
import { MediaCategoriesRepository } from "@/core/storage/repositories/media-categories.repository";
import { MediaLibraryService } from "@/core/storage/services/media-library.service";
import { StorageService } from "@/core/storage/services/storage.service";

@Global()
@Module({
  providers: [
    StorageService,
    MediaLibraryService,
    FilesRepository,
    MediaCategoriesRepository,
  ],
  exports: [StorageService, MediaLibraryService],
})
export class StorageModule {}
