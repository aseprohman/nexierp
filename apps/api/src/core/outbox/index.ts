// outbox — barrel area outbox kernel (folder kind: services/repositories/
// types — permukaan simbol sama dengan struktur lama).
export { OutboxModule } from "@/core/outbox/outbox.module";
export { OutboxService } from "@/core/outbox/services/outbox.service";
export type {
  OutboxPayload,
  OutboxEventStatus,
  OutboxEventRow,
  OutboxEventInput,
} from "@/core/outbox/types/outbox-types";
