import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { prisma } from "../prisma/prisma";

export interface AuthRequest extends Request {
  userId?: string;
}

/**
 * 액세스 토큰을 검증하고, 토큰의 사용자가 아직 존재하는지 확인한다.
 * 탈퇴한 사용자의 남은 토큰은 401 로 막아, 이후 생성 요청이 FK 오류(500)로 떨어지지 않게 한다.
 */
export const authenticate = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) => {
  let userId: string;

  try {
    const token = req.cookies.accessToken as string | undefined;

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "토큰이 없습니다.",
      });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET!) as {
      userId: string;
    };

    userId = decoded.userId;
  } catch {
    return res.status(401).json({
      success: false,
      message: "유효하지 않은 토큰입니다.",
    });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "유효하지 않은 토큰입니다.",
      });
    }
  } catch (error) {
    // DB 장애는 인증 실패가 아니므로 공통 에러 핸들러(500)로 넘긴다
    return next(error);
  }

  req.userId = userId;

  next();
};
