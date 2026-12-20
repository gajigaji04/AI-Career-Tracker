import crypto from "crypto";
import jwt from "jsonwebtoken";
import { prisma } from "../prisma/prisma";
import { logger } from "../config/logger";
import { removeResumeFiles } from "./resume.service";

/** 탈퇴 유예 기간. 탈퇴 신청 시각(deletedAt)부터 이 기간이 지나면 삭제 작업이 계정을 완전히 지운다 */
export const ACCOUNT_DELETION_GRACE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const GRACE_MS = ACCOUNT_DELETION_GRACE_DAYS * DAY_MS;

/** 복구 확인 토큰 유효 시간 (로그인 → 복구 확인 화면에서 확인을 누르기까지) */
export const RESTORE_TOKEN_TTL_SECONDS = 10 * 60;
const RESTORE_AUDIENCE = "careerhub-account-restore";

/** 한 번 실행에서 지우는 최대 계정 수 (남은 계정은 다음 실행에서 지운다) */
const PURGE_BATCH = 200;
const PURGE_INTERVAL_MS = DAY_MS;
// 서버 시작 직후 DB 연결·마이그레이션과 겹치지 않도록 조금 뒤에 첫 실행
const PURGE_FIRST_DELAY_MS = 60 * 1000;

/** 계정이 완전히 삭제될 예정 시각 */
export const deletionScheduledAt = (deletedAt: Date) => new Date(deletedAt.getTime() + GRACE_MS);

/** 유예 기간 안이면 true (지났으면 삭제 작업 전이라도 복구할 수 없다) */
export const isWithinGrace = (deletedAt: Date, now: Date = new Date()) => deletionScheduledAt(deletedAt) > now;

/**
 * 복구 확인 토큰 서명 키. 액세스 토큰 키(JWT_SECRET)에서 따로 파생해,
 * 이 토큰을 액세스 토큰 자리에 넣어도 인증 미들웨어에서 서명 검증에 실패하게 한다.
 */
const restoreSigningKey = () =>
  crypto.createHmac("sha256", process.env.JWT_SECRET!).update("careerhub-account-restore").digest();

/** 유예 중인 계정이 로그인했을 때 발급한다. 탈퇴 때 올린 tokenVersion 을 담아 그 뒤 다시 바뀌면 무효 */
export const signRestoreToken = (user: { id: string; tokenVersion: number }) =>
  jwt.sign({ userId: user.id, tokenVersion: user.tokenVersion }, restoreSigningKey(), {
    audience: RESTORE_AUDIENCE,
    expiresIn: RESTORE_TOKEN_TTL_SECONDS,
  });

/** 복구 확인 토큰을 읽는다. 없거나 만료·위조면 null */
export const readRestoreToken = (token: string | undefined): { userId: string; tokenVersion: number } | null => {
  if (!token) return null;
  try {
    const payload = jwt.verify(token, restoreSigningKey(), { audience: RESTORE_AUDIENCE }) as {
      userId?: unknown;
      tokenVersion?: unknown;
    };
    if (typeof payload.userId !== "string" || typeof payload.tokenVersion !== "number") return null;
    return { userId: payload.userId, tokenVersion: payload.tokenVersion };
  } catch {
    return null;
  }
};

/**
 * 한 계정을 완전히 지운다. 복구 요청과 겹칠 수 있으므로 사용자 행을 잠근 뒤
 * 아직 유예가 끝난 상태인지 다시 확인한다. 지웠으면 이력서 파일 주소, 건너뛰었으면 null.
 */
const purgeUser = async (userId: string, now: Date): Promise<string[] | null> =>
  prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ deletedAt: Date | null }[]>`
      SELECT "deletedAt" FROM "User" WHERE "id" = ${userId} FOR UPDATE
    `;
    const deletedAt = rows[0]?.deletedAt;
    if (!deletedAt || isWithinGrace(deletedAt, now)) return null;

    const resumes = await tx.resume.findMany({ where: { userId }, select: { fileUrl: true } });

    // User 삭제 때 cascade 되지 않는 관계를 자식 → 부모 순서로 지운다
    await tx.aiAnalysis.deleteMany({ where: { userId } });
    await tx.application.deleteMany({ where: { userId } }); // 단계 기록·면접 cascade
    await tx.study.deleteMany({ where: { userId } });
    await tx.project.deleteMany({ where: { userId } });
    await tx.resume.deleteMany({ where: { userId } }); // 이력서 분석 기록 cascade
    // 채용 공고(적합도 분석 cascade)·동의·소셜 연결·AI 사용량 등은 User 삭제에 cascade
    await tx.user.delete({ where: { id: userId } });

    return resumes.map((resume) => resume.fileUrl);
  });

export interface PurgeResult {
  purged: number;
  /** 조회 뒤 복구됐거나 이미 지워져 건너뛴 계정 */
  skipped: number;
  /** 삭제 중 오류. 계정이 남아 있으므로 다음 실행에서 다시 시도된다 */
  failed: number;
}

/**
 * 유예 기간이 지난 계정을 지운다 (실행 한 번 분량).
 * 계정마다 따로 트랜잭션을 쓰고, 이력서 S3 파일은 DB 커밋 뒤에 지운다 (실패는 로그만, removeResumeFiles).
 */
export const purgeExpiredAccounts = async (now: Date = new Date()): Promise<PurgeResult> => {
  const cutoff = new Date(now.getTime() - GRACE_MS);
  const targets = await prisma.user.findMany({
    where: { deletedAt: { lte: cutoff } },
    select: { id: true },
    orderBy: { deletedAt: "asc" },
    take: PURGE_BATCH,
  });

  const result: PurgeResult = { purged: 0, skipped: 0, failed: 0 };
  for (const { id } of targets) {
    let fileUrls: string[] | null;
    try {
      fileUrls = await purgeUser(id, now);
    } catch (err) {
      result.failed += 1;
      logger.error({ err, userId: id }, "expired account purge failed");
      continue;
    }
    if (fileUrls === null) {
      result.skipped += 1;
      continue;
    }
    result.purged += 1;
    await removeResumeFiles(fileUrls);
  }
  return result;
};

let purgeRunning = false;

/** 실행 중이면 겹쳐 실행하지 않는다 (다른 서버 인스턴스와 겹쳐도 행 잠금·재확인으로 안전) */
export const runAccountPurge = async (now: Date = new Date()): Promise<PurgeResult | null> => {
  if (purgeRunning) return null;
  purgeRunning = true;
  try {
    const result = await purgeExpiredAccounts(now);
    if (result.purged + result.skipped + result.failed > 0) logger.info(result, "expired account purge finished");
    return result;
  } catch (err) {
    logger.error({ err }, "expired account purge failed");
    return null;
  } finally {
    purgeRunning = false;
  }
};

/** 서버 안 타이머: 시작 1분 뒤 한 번, 이후 하루 1번 실행. 프로세스 종료를 막지 않는다 */
export const startAccountPurgeScheduler = () => {
  const first = setTimeout(() => {
    void runAccountPurge();
  }, PURGE_FIRST_DELAY_MS);
  const interval = setInterval(() => {
    void runAccountPurge();
  }, PURGE_INTERVAL_MS);
  first.unref();
  interval.unref();
  return () => {
    clearTimeout(first);
    clearInterval(interval);
  };
};
