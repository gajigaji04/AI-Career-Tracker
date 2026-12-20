import type { ConsentType } from "@prisma/client";
import { prisma } from "../prisma/prisma";
import { PRIVACY_VERSION, TERMS_VERSION } from "../config/legal";

const CURRENT_VERSIONS: Record<ConsentType, string> = {
  TERMS: TERMS_VERSION,
  PRIVACY: PRIVACY_VERSION,
};

/** 현재 버전 동의 행 (가입 시 사용자와 함께 만들고, 재동의 때 추가한다) */
export const currentConsentRows = () =>
  (Object.keys(CURRENT_VERSIONS) as ConsentType[]).map((type) => ({ type, version: CURRENT_VERSIONS[type] }));

export type ConsentItem = {
  currentVersion: string;
  /** 현재 버전에 동의한 시각. 동의하지 않았으면 null */
  agreedAt: Date | null;
};

export type ConsentStatus = {
  /** 현재 버전 중 하나라도 동의하지 않았으면 true (재동의 필요) */
  required: boolean;
  terms: ConsentItem;
  privacy: ConsentItem;
};

/** 현재 버전 약관·방침에 동의했는지 */
export const getConsentStatus = async (userId: string): Promise<ConsentStatus> => {
  const rows = await prisma.userConsent.findMany({
    where: { userId, OR: currentConsentRows() },
    select: { type: true, agreedAt: true },
  });
  const agreedAt = (type: ConsentType) => rows.find((row) => row.type === type)?.agreedAt ?? null;
  const terms = { currentVersion: TERMS_VERSION, agreedAt: agreedAt("TERMS") };
  const privacy = { currentVersion: PRIVACY_VERSION, agreedAt: agreedAt("PRIVACY") };
  return { required: terms.agreedAt === null || privacy.agreedAt === null, terms, privacy };
};

/**
 * 현재 버전에 동의를 기록한다. 이미 동의한 버전은 그대로 둔다 (유일 제약 + skipDuplicates 라 중복 요청도 안전).
 * 이전 버전 기록은 지우지 않는다 (언제 어느 버전에 동의했는지 남긴다).
 */
export const agreeToCurrentConsents = async (userId: string): Promise<ConsentStatus> => {
  await prisma.userConsent.createMany({
    data: currentConsentRows().map((row) => ({ ...row, userId })),
    skipDuplicates: true,
  });
  return getConsentStatus(userId);
};
