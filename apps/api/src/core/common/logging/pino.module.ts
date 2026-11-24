import type { DynamicModule } from "@nestjs/common";
import {
  Logger,
  LoggerErrorInterceptor,
  InjectPinoLogger,
  LoggerModule as NestPinoLoggerModule,
  PinoLogger,
  type Params,
} from "nestjs-pino";
import type { TransportSingleOptions } from "pino";
import { loadEnv, type Env } from "@/core/config/env";

/**
 * Cek apakah `pino-pretty` tersedia (belum jadi dependency apps/api —
 * bila tidak ada, dev tetap jalan dengan JSON tanpa crash worker transport).
 */
function isPinoPrettyAvailable(): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require.resolve("pino-pretty");
    return true;
  } catch {
    return false;
  }
}

/**
 * Parameter pino-http default repo:
 * - level `info` di production, `debug` di development/test;
 * - redact header sensitif (authorization, cookie);
 * - dev: pretty-print bila `pino-pretty` terpasang.
 */
export function pinoHttpParams(nodeEnv: Env["NODE_ENV"]): Params {
  const isProd = nodeEnv === "production";
  const options: { level: "info" | "debug"; redact: string[]; transport?: TransportSingleOptions } = {
    level: isProd ? "info" : "debug",
    redact: ["req.headers.authorization", "req.headers.cookie"],
  };
  if (!isProd && isPinoPrettyAvailable()) {
    options.transport = {
      target: "pino-pretty",
      options: { singleLine: true, translateTime: "SYS:HH:MM:ss.l" },
    };
  }
  return { pinoHttp: options };
}

/**
 * LoggerModule pino siap-wire (dipanggil integrator di AppModule, TERPISAH
 * dari CommonModule):
 *
 *   imports: [LoggerModule()]                     // env dari process.env
 *   imports: [LoggerModule(loadEnv())]            // env eksplisit
 *
 * Pasangkan `app.useLogger(app.get(Logger))` di main.ts (sudah ada).
 */
export function LoggerModule(env?: Pick<Env, "NODE_ENV">): DynamicModule {
  let nodeEnv: Env["NODE_ENV"];
  if (env?.NODE_ENV) {
    nodeEnv = env.NODE_ENV;
  } else {
    try {
      nodeEnv = loadEnv().NODE_ENV;
    } catch {
      // Env belum lengkap (mis. saat test unit) — fallback ke process.env.
      nodeEnv = (process.env.NODE_ENV as Env["NODE_ENV"]) || "development";
    }
  }
  return NestPinoLoggerModule.forRoot(pinoHttpParams(nodeEnv));
}

export { Logger, PinoLogger, InjectPinoLogger, LoggerErrorInterceptor };
