import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.middleware";
import * as calendarService from "../services/calendar.service";
import { calendarQuerySchema } from "../validations/calendar.validation";

export const getCalendarEvents = async (req: AuthRequest, res: Response) => {
  // validate 미들웨어는 body 만 검사하므로 쿼리는 여기서 같은 형식(400 + errors)으로 검증한다
  const result = calendarQuerySchema.safeParse(req.query);

  if (!result.success) {
    res.status(400).json({
      success: false,
      errors: result.error.flatten(),
    });
    return;
  }

  const events = await calendarService.getCalendarEvents(
    req.userId!,
    new Date(result.data.from),
    new Date(result.data.to),
  );

  res.status(200).json({
    success: true,
    data: events,
  });
};
