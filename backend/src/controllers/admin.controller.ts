import { Response } from "express";
import * as adminService from "../services/admin.service";
import { AuthRequest } from "../middlewares/auth.middleware";
import { adminStatsQuerySchema } from "../validations/admin.validation";

export const getAdminStats = async (req: AuthRequest, res: Response) => {
  const parsed = adminStatsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ success: false, errors: parsed.error.flatten() });
  }

  const stats = await adminService.getAdminStats(parsed.data.days as adminService.AdminStatsPeriod);

  res.status(200).json({ success: true, data: stats });
};
