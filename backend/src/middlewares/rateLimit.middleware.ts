import rateLimit from "express-rate-limit";

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "요청이 너무 많습니다. 잠시 후 다시 시도해주세요." },
});

// 소셜 로그인 시작·콜백·가입 완료. 한 번 로그인에 2~3번 쓰이므로 비밀번호 로그인과 따로, 조금 넉넉하게 센다
export const oauthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "요청이 너무 많습니다. 잠시 후 다시 시도해주세요." },
});

// GitHub 저장소 목록·가져오기. 서버 IP 기준 GitHub 공개 API 한도(토큰 없으면 시간당 60회)를 한 사용자가 다 쓰지 않게 막는다
export const githubLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "GitHub 요청이 너무 많습니다. 잠시 후 다시 시도해주세요." },
});

export const aiLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "AI 요청이 너무 많습니다. 잠시 후 다시 시도해주세요." },
});
