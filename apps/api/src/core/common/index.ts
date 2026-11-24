export { CommonModule } from "./common.module";

// Pagination & filter parser
export {
  DEFAULT_LIMIT,
  DEFAULT_PAGE,
  MAX_LIMIT,
  PageRequest,
  type PageSort,
  type ParsedPageRequest,
  type SortDir,
} from "./pagination/page-request.dto";
export { buildPage, type Page, type PageMeta } from "./pagination/page";
export { drizzlePageBounds, type DrizzlePageBounds, type SortColumnMap } from "./pagination/drizzle-page-bounds";

// Error bisnis berkode
export {
  DEFAULT_DETAIL_BY_STATUS,
  DomainError,
  isDomainError,
  type FieldIssue,
} from "./errors/domain.error";

// RFC 7807 problem+json
export {
  ProblemExceptionFilter,
  PROBLEM_CONTENT_TYPE,
  STATUS_TO_CODE,
  SYSTEM_ERROR_CODE,
  type ProblemDocument,
} from "./filters/problem-exception.filter";

// Validasi zod
export {
  parseWith,
  zodIssueToFieldIssue,
  type ZodIssueLike,
} from "./validation/zod-validation.pipe";

// Dokumentasi OpenAPI dari skema zod
export * from "./swagger/zod-openapi";

// Logging (pino) — modul terpisah dari CommonModule
export {
  InjectPinoLogger,
  Logger,
  LoggerErrorInterceptor,
  LoggerModule,
  PinoLogger,
  pinoHttpParams,
} from "./logging/pino.module";

// Ringkas jsonb log vendor — pemakai ≥2 modul (SHP, PGW)
export { potongJsonLog } from "./logging/potong-json";

// Rate limit (opsional)
export { ApiThrottlerModule, SkipThrottle, Throttle, ThrottlerGuard } from "./throttling/throttler.module";

// PK cipher — penyamaran primary key autoincrement untuk browser
export { PkCipher, PkCipherError, pkCipher, pkCipherSecret } from "./pk-cipher/pk-cipher";

// UUID v5 deterministik — kunci idempotensi entity_id (kolom uuid)
export { deterministicEntityId } from "./deterministic-uuid";
