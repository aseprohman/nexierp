// numbering — barrel area penomoran kernel (folder kind: services/
// repositories/types — permukaan simbol sama dengan struktur lama).
export { NumberingModule } from "@/core/numbering/numbering.module";
export {
  NumberingService,
  renderPrefix,
  formatCode,
  newEntityId,
} from "@/core/numbering/services/numbering.service";
export type {
  NumberingOptions,
  NumberAllocation,
} from "@/core/numbering/types/numbering-types";
