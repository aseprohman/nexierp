import { Controller, Get } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import { ApiZodOk } from "@/core/common";

const healthViewSchema = z.object({ status: z.literal("ok") });

@ApiTags("health")
@Controller("health")
export class HealthController {
  /** Liveness — publik, tanpa sesi. */
  @Get()
  @ApiZodOk({ data: healthViewSchema, description: "Aplikasi hidup." })
  check(): { status: "ok" } {
    return { status: "ok" };
  }
}
