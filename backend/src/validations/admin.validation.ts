import { z } from "zod";

/** GET /admin/stats 쿼리. days 는 7 또는 30 (없으면 7) */
export const adminStatsQuerySchema = z
  .object({
    days: z.enum(["7", "30"]).default("7").transform(Number),
  })
  .strict();
