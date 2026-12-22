import { Prisma } from "@prisma/client";
import { prisma } from "../prisma/prisma";
import { kstDayStart } from "./aiUsage.service";

const DAY_MS = 24 * 60 * 60 * 1000;

export type ReminderKind = "DEADLINE" | "INTERVIEW";

/** 발송할 리마인더 한 건 */
export interface ReminderMessage {
  userId: string;
  kind: ReminderKind;
  /** 지원 내역 id (DEADLINE) 또는 면접 id (INTERVIEW) */
  targetId: string;
  targetAt: Date;
  title: string;
}

/** 실제 발송 수단. 지금은 mock 만 있고, 메일 발송은 P2-8(Resend 도메인 인증) 후 연결한다 */
export interface ReminderSender {
  send(message: ReminderMessage): Promise<void>;
}

/** 로컬·테스트용: 실제로 보내지 않고 발송 기록(ReminderDispatch)만 남긴다 */
export const mockReminderSender: ReminderSender = {
  async send() {
    // 의도적으로 비어 있음 (실발송 없음)
  },
};

export interface DispatchResult {
  /** 이번 실행에서 새로 보낸 건수 */
  sent: number;
  /** 이미 보낸 기록이 있어서 건너뛴 건수 */
  skipped: number;
  /** 발송이 실패해 기록을 되돌린 건수 (다음 실행에서 다시 시도된다) */
  failed: number;
}

const isUniqueViolation = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

/**
 * 발송 기록을 먼저 만든다 (유일 제약). 이미 있으면 false → 중복 발송하지 않는다.
 * 발송이 실패하면 기록을 지워서 다음 실행에서 다시 보낼 수 있게 한다.
 */
const sendOnce = async (message: ReminderMessage, sender: ReminderSender): Promise<"sent" | "skipped" | "failed"> => {
  const key = {
    userId: message.userId,
    kind: message.kind,
    targetId: message.targetId,
    targetAt: message.targetAt,
  };

  try {
    await prisma.reminderDispatch.create({ data: key });
  } catch (error) {
    if (isUniqueViolation(error)) return "skipped";
    throw error;
  }

  try {
    await sender.send(message);
    return "sent";
  } catch {
    await prisma.reminderDispatch.delete({
      where: { userId_kind_targetId_targetAt: key },
    });
    return "failed";
  }
};

/**
 * 한국 시간 기준 내일(D-1) 일정에 대해 리마인더를 보낸다.
 * - 대상: 알림을 켠(`reminderEnabled`) 사용자의 지원 내역 마감일(DEADLINE)과 면접 일정(INTERVIEW)
 * - 같은 일정은 한 번만 보낸다 (기록의 유일 제약). 여러 번 실행해도 추가 발송은 없다.
 * - 알림을 끈 사용자와 탈퇴 유예 중인 사용자는 조회 단계에서 빠지므로 발송 기록도 남지 않는다.
 * 스케줄러는 아직 없다 (운영 재개 후 연결). 이 함수는 실행 한 번 분량만 처리한다.
 */
export const dispatchReminders = async (
  now: Date = new Date(),
  sender: ReminderSender = mockReminderSender,
): Promise<DispatchResult> => {
  const start = new Date(kstDayStart(now).getTime() + DAY_MS);
  const end = new Date(start.getTime() + DAY_MS);

  const [applications, interviews] = await Promise.all([
    prisma.application.findMany({
      where: {
        deadlineAt: { gte: start, lt: end },
        user: { reminderEnabled: true, deletedAt: null },
      },
      select: { id: true, userId: true, companyName: true, position: true, deadlineAt: true },
    }),
    prisma.interview.findMany({
      where: {
        scheduledAt: { gte: start, lt: end },
        application: { user: { reminderEnabled: true, deletedAt: null } },
      },
      select: {
        id: true,
        scheduledAt: true,
        application: { select: { userId: true, companyName: true, position: true } },
      },
    }),
  ]);

  const messages: ReminderMessage[] = [
    ...applications.flatMap((app) =>
      app.deadlineAt
        ? [
            {
              userId: app.userId,
              kind: "DEADLINE" as const,
              targetId: app.id,
              targetAt: app.deadlineAt,
              title: `${app.companyName} ${app.position} 지원 마감 D-1`,
            },
          ]
        : [],
    ),
    ...interviews.map((interview) => ({
      userId: interview.application.userId,
      kind: "INTERVIEW" as const,
      targetId: interview.id,
      targetAt: interview.scheduledAt,
      title: `${interview.application.companyName} ${interview.application.position} 면접 D-1`,
    })),
  ];

  const result: DispatchResult = { sent: 0, skipped: 0, failed: 0 };
  for (const message of messages) {
    const outcome = await sendOnce(message, sender);
    if (outcome === "sent") result.sent += 1;
    else if (outcome === "skipped") result.skipped += 1;
    else result.failed += 1;
  }
  return result;
};
