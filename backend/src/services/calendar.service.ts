import { prisma } from "../prisma/prisma";

type ApplicationStatus = "APPLIED" | "DOCUMENT_PASS" | "INTERVIEW" | "FINAL_PASS" | "REJECTED";

/** 지원 내역에서 나오는 일정: 지원일·공고 마감일·면접 일시 */
export type ApplicationEventType = "APPLIED" | "DEADLINE" | "INTERVIEW";

export type CalendarEvent =
  | {
      type: "STUDY";
      date: Date;
      studyId: string;
      title: string;
      category: string;
      /** 분 */
      studyTime: number;
    }
  | {
      type: ApplicationEventType;
      date: Date;
      applicationId: string;
      companyName: string;
      position: string;
      status: ApplicationStatus;
    }
  | {
      /** 채용 공고 마감일 (지원 내역이 연결되지 않은 공고만) */
      type: "JOB_POSTING_DEADLINE";
      date: Date;
      jobPostingId: string;
      companyName: string;
      position: string;
    };

/**
 * 기간 [from, to) 안의 일정을 날짜순으로 돌려준다.
 * 지원 내역 하나에서 지원일·마감일·면접일이 각각 기간 안에 있으면 일정이 여러 개 나온다.
 * 채용 공고 마감일은 지원 내역이 연결되지 않은 공고만 넣는다 (연결되면 지원 내역의 마감일로 표시되므로 중복 방지).
 */
export const getCalendarEvents = async (userId: string, from: Date, to: Date): Promise<CalendarEvent[]> => {
  const inRange = { gte: from, lt: to };

  const [studies, applications, jobPostings] = await Promise.all([
    prisma.study.findMany({
      where: { userId, studyDate: inRange },
      select: { id: true, title: true, category: true, studyTime: true, studyDate: true },
    }),
    prisma.application.findMany({
      where: {
        userId,
        OR: [{ appliedAt: inRange }, { deadlineAt: inRange }, { interviewAt: inRange }],
      },
      select: {
        id: true,
        companyName: true,
        position: true,
        status: true,
        appliedAt: true,
        deadlineAt: true,
        interviewAt: true,
      },
    }),
    prisma.jobPosting.findMany({
      where: { userId, deadlineAt: inRange, applications: { none: {} } },
      select: { id: true, companyName: true, position: true, deadlineAt: true },
    }),
  ]);

  const isInRange = (date: Date | null): date is Date => !!date && date >= from && date < to;

  const studyEvents: CalendarEvent[] = studies.map((study) => ({
    type: "STUDY",
    date: study.studyDate,
    studyId: study.id,
    title: study.title,
    category: study.category,
    studyTime: study.studyTime,
  }));

  const applicationEvents: CalendarEvent[] = applications.flatMap((application) => {
    const base = {
      applicationId: application.id,
      companyName: application.companyName,
      position: application.position,
      status: application.status,
    };
    const dates: [ApplicationEventType, Date | null][] = [
      ["APPLIED", application.appliedAt],
      ["DEADLINE", application.deadlineAt],
      ["INTERVIEW", application.interviewAt],
    ];
    return dates
      .filter((entry): entry is [ApplicationEventType, Date] => isInRange(entry[1]))
      .map(([type, date]) => ({ type, date, ...base }));
  });

  const jobPostingEvents: CalendarEvent[] = jobPostings
    .filter((posting) => isInRange(posting.deadlineAt))
    .map((posting) => ({
      type: "JOB_POSTING_DEADLINE",
      date: posting.deadlineAt as Date,
      jobPostingId: posting.id,
      companyName: posting.companyName,
      position: posting.position,
    }));

  return [...studyEvents, ...applicationEvents, ...jobPostingEvents].sort((a, b) => a.date.getTime() - b.date.getTime());
};
