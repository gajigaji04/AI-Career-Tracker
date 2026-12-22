import { describe, it, expect, beforeEach, afterEach } from "vitest";
import type { AxiosAdapter, InternalAxiosRequestConfig } from "axios";
import { api } from "../api/axios";
import * as authApi from "../api/auth";
import * as aiApi from "../api/ai";
import * as applicationApi from "../api/application";
import * as calendarApi from "../api/calendar";
import * as dashboardApi from "../api/dashboard";
import * as adminApi from "../api/admin";
import * as projectApi from "../api/project";
import * as resumeApi from "../api/resume";
import * as studyApi from "../api/study";
import * as jobPostingApi from "../api/jobPosting";
import * as oauthApi from "../api/oauth";
import * as githubApi from "../api/github";

// 각 API 함수가 올바른 메서드·경로·본문으로 요청하고, 응답 본문(response.data)을 그대로 돌려주는지 확인한다
let requests: InternalAxiosRequestConfig[] = [];
const BODY = { success: true, data: { ok: true } };

const recordingAdapter: AxiosAdapter = async (config) => {
  requests.push(config);
  return { data: BODY, status: 200, statusText: "OK", headers: {}, config };
};

const lastRequest = () => {
  const config = requests.at(-1)!;
  const body = typeof config.data === "string" ? JSON.parse(config.data) : config.data;
  return { method: config.method?.toUpperCase(), url: config.url, body };
};

type Case = [name: string, call: () => Promise<unknown>, method: string, url: string, body?: unknown];

const CASES: Case[] = [
  ["login", () => authApi.login("a@b.com", "pw"), "POST", "/auth/login", { email: "a@b.com", password: "pw" }],
  [
    "register",
    () =>
      authApi.register({ email: "a@b.com", password: "pw", name: "이름", nickname: "닉", agreeTerms: true, agreePrivacy: true }),
    "POST",
    "/auth/register",
    { email: "a@b.com", password: "pw", name: "이름", nickname: "닉", agreeTerms: true, agreePrivacy: true },
  ],
  ["agreeConsents", () => authApi.agreeConsents(), "POST", "/auth/me/consents", { agreeTerms: true, agreePrivacy: true }],
  ["forgotPassword", () => authApi.forgotPassword("a@b.com"), "POST", "/auth/forgot-password", { email: "a@b.com" }],
  [
    "resetPassword",
    () => authApi.resetPassword("tok", "pw"),
    "POST",
    "/auth/reset-password",
    { token: "tok", password: "pw" },
  ],
  [
    "requestFindEmail",
    () => authApi.requestFindEmail("01012345678"),
    "POST",
    "/auth/find-email/request",
    { phone: "01012345678" },
  ],
  [
    "verifyFindEmail",
    () => authApi.verifyFindEmail("01012345678", "123456"),
    "POST",
    "/auth/find-email/verify",
    { phone: "01012345678", code: "123456" },
  ],
  ["getMe", () => authApi.getMe(), "GET", "/auth/me"],
  [
    "changePassword",
    () => authApi.changePassword({ currentPassword: "old", newPassword: "newpassword" }),
    "PATCH",
    "/auth/me/password",
    { currentPassword: "old", newPassword: "newpassword" },
  ],
  ["deleteAccount", () => authApi.deleteAccount({ password: "pw" }), "DELETE", "/auth/me", { password: "pw" }],
  [
    "deleteAccount (소셜 가입 계정)",
    () => authApi.deleteAccount({ email: "a@example.com" }),
    "DELETE",
    "/auth/me",
    { email: "a@example.com" },
  ],
  ["getOAuthProviders", () => oauthApi.getOAuthProviders(), "GET", "/auth/oauth/providers"],
  ["getPendingOAuthSignup", () => oauthApi.getPendingOAuthSignup(), "GET", "/auth/oauth/pending"],
  [
    "completeOAuthSignup",
    () => oauthApi.completeOAuthSignup({ name: "이름", nickname: "닉", agreeTerms: true, agreePrivacy: true }),
    "POST",
    "/auth/oauth/complete",
    { name: "이름", nickname: "닉", agreeTerms: true, agreePrivacy: true },
  ],
  ["getOAuthAccounts", () => oauthApi.getOAuthAccounts(), "GET", "/auth/me/oauth-accounts"],
  ["unlinkOAuthAccount", () => oauthApi.unlinkOAuthAccount("kakao"), "DELETE", "/auth/me/oauth-accounts/kakao"],
  ["generateCoverLetter", () => aiApi.generateCoverLetter("app1"), "POST", "/ai/cover-letter", { applicationId: "app1" }],
  [
    "generateInterviewQuestions",
    () => aiApi.generateInterviewQuestions("app1"),
    "POST",
    "/ai/interview-questions",
    { applicationId: "app1" },
  ],
  ["getAiAnalyses", () => aiApi.getAiAnalyses("app1"), "GET", "/ai/analyses/app1"],
  ["getAiAnalysisRevisions", () => aiApi.getAiAnalysisRevisions("an1"), "GET", "/ai/analyses/an1/revisions"],
  ["startMockInterview", () => aiApi.startMockInterview("app1"), "POST", "/ai/mock-interviews", { applicationId: "app1" }],
  ["getMockInterviews", () => aiApi.getMockInterviews(), "GET", "/ai/mock-interviews"],
  ["getMockInterview", () => aiApi.getMockInterview("s1"), "GET", "/ai/mock-interviews/s1"],
  [
    "answerMockInterview",
    () => aiApi.answerMockInterview("s1", "답변"),
    "POST",
    "/ai/mock-interviews/s1/answers",
    { answer: "답변" },
  ],
  ["getApplications", () => applicationApi.getApplications(), "GET", "/applications"],
  [
    "createApplication",
    () => applicationApi.createApplication({ companyName: "회사", position: "FE", status: "APPLIED" }),
    "POST",
    "/applications",
    { companyName: "회사", position: "FE", status: "APPLIED" },
  ],
  [
    "updateApplication",
    () => applicationApi.updateApplication("a1", { status: "INTERVIEW" }),
    "PATCH",
    "/applications/a1",
    { status: "INTERVIEW" },
  ],
  [
    "updateApplication (날짜 지우기)",
    () => applicationApi.updateApplication("a1", { deadlineAt: null, status: "INTERVIEW", statusMemo: "연락 옴" }),
    "PATCH",
    "/applications/a1",
    { deadlineAt: null, status: "INTERVIEW", statusMemo: "연락 옴" },
  ],
  ["getApplication", () => applicationApi.getApplication("a1"), "GET", "/applications/a1"],
  ["getStatusHistory", () => applicationApi.getStatusHistory("a1"), "GET", "/applications/a1/history"],
  ["getInterviews", () => applicationApi.getInterviews("a1"), "GET", "/applications/a1/interviews"],
  [
    "createInterview",
    () => applicationApi.createInterview("a1", { round: 1, type: "ONLINE", scheduledAt: "2026-12-03T14:00:00+09:00" }),
    "POST",
    "/applications/a1/interviews",
    { round: 1, type: "ONLINE", scheduledAt: "2026-12-03T14:00:00+09:00" },
  ],
  [
    "updateInterview",
    () => applicationApi.updateInterview("a1", "i1", { location: null }),
    "PATCH",
    "/applications/a1/interviews/i1",
    { location: null },
  ],
  ["deleteInterview", () => applicationApi.deleteInterview("a1", "i1"), "DELETE", "/applications/a1/interviews/i1"],
  ["deleteApplication", () => applicationApi.deleteApplication("a1"), "DELETE", "/applications/a1"],
  ["getDashboard", () => dashboardApi.getDashboard(), "GET", "/dashboard"],
  ["getProjects", () => projectApi.getProjects(), "GET", "/projects"],
  [
    "createProject",
    () => projectApi.createProject({ title: "P", description: "D", techStack: "React, TS" }),
    "POST",
    "/projects",
    { title: "P", description: "D", techStack: "React, TS" },
  ],
  ["updateProject", () => projectApi.updateProject("p1", { title: "P2" }), "PATCH", "/projects/p1", { title: "P2" }],
  ["deleteProject", () => projectApi.deleteProject("p1"), "DELETE", "/projects/p1"],
  ["getGithubRepos", () => githubApi.getGithubRepos(), "GET", "/github/repos"],
  ["importGithubRepo", () => githubApi.importGithubRepo("1296269"), "POST", "/github/repos/1296269/import"],
  ["getResumes", () => resumeApi.getResumes(), "GET", "/resumes"],
  ["deleteResume", () => resumeApi.deleteResume("r1"), "DELETE", "/resumes/r1"],
  ["getResumeAnalyses", () => resumeApi.getResumeAnalyses("r1"), "GET", "/resumes/r1/analyses"],
  [
    "analyzeResume (기준 공고)",
    () => resumeApi.analyzeResume({ resumeId: "r1", jobPostingId: "p1" }),
    "POST",
    "/resumes/r1/analyses",
    { jobPostingId: "p1" },
  ],
  ["analyzeResume (일반)", () => resumeApi.analyzeResume({ resumeId: "r1" }), "POST", "/resumes/r1/analyses", {}],
  ["getStudies", () => studyApi.getStudies(), "GET", "/studies"],
  [
    "createStudy",
    () =>
      studyApi.createStudy({ title: "T", content: "C", category: "FE", studyTime: 30, studyDate: "2026-11-20" }),
    "POST",
    "/studies",
    { title: "T", content: "C", category: "FE", studyTime: 30, studyDate: "2026-11-20" },
  ],
  ["updateStudy", () => studyApi.updateStudy("s1", { studyTime: 45 }), "PATCH", "/studies/s1", { studyTime: 45 }],
  ["deleteStudy", () => studyApi.deleteStudy("s1"), "DELETE", "/studies/s1"],
  ["getJobPosting", () => jobPostingApi.getJobPosting("p1"), "GET", "/job-postings/p1"],
  [
    "createJobPosting",
    () => jobPostingApi.createJobPosting({ companyName: "회사", position: "FE", content: "본문", deadlineAt: "2026-12-15" }),
    "POST",
    "/job-postings",
    { companyName: "회사", position: "FE", content: "본문", deadlineAt: "2026-12-15" },
  ],
  [
    "updateJobPosting (URL·마감일 지우기)",
    () => jobPostingApi.updateJobPosting("p1", { url: null, deadlineAt: null }),
    "PATCH",
    "/job-postings/p1",
    { url: null, deadlineAt: null },
  ],
  ["deleteJobPosting", () => jobPostingApi.deleteJobPosting("p1"), "DELETE", "/job-postings/p1"],
  [
    "createApplicationFromJobPosting",
    () => jobPostingApi.createApplicationFromJobPosting("p1"),
    "POST",
    "/job-postings/p1/applications",
  ],
  ["analyzeJobFit", () => jobPostingApi.analyzeJobFit("p1"), "POST", "/job-postings/p1/fit-analyses"],
  ["getFitAnalyses", () => jobPostingApi.getFitAnalyses("p1"), "GET", "/job-postings/p1/fit-analyses"],
];

describe("API 모듈", () => {
  const originalAdapter = api.defaults.adapter;

  beforeEach(() => {
    requests = [];
    api.defaults.adapter = recordingAdapter;
  });

  afterEach(() => {
    api.defaults.adapter = originalAdapter;
  });

  it("exportMyData 는 파일(blob)로 받고 Content-Disposition 의 파일 이름을 돌려준다 (D1)", async () => {
    const blob = new Blob(["{}"], { type: "application/json" });
    api.defaults.adapter = async (config) => {
      requests.push(config);
      return {
        data: blob,
        status: 200,
        statusText: "OK",
        headers: { "content-disposition": 'attachment; filename="careerhub-export-20261210.json"' },
        config,
      };
    };

    const result = await authApi.exportMyData();

    expect(lastRequest()).toMatchObject({ method: "GET", url: "/auth/me/export" });
    expect(requests.at(-1)!.responseType).toBe("blob");
    expect(result).toEqual({ blob, fileName: "careerhub-export-20261210.json" });
  });

  it.each(CASES)("%s → %s %s", async (_name, call, method, url, body) => {
    const result = await call();

    expect(lastRequest()).toEqual({ method: method.toUpperCase(), url, body });
    expect(result).toEqual(BODY);
  });

  it("logout 은 POST /auth/logout 을 보내고 값을 돌려주지 않는다", async () => {
    await expect(authApi.logout()).resolves.toBeUndefined();
    expect(lastRequest()).toMatchObject({ method: "POST", url: "/auth/logout" });
  });

  it("getAdminStats 는 GET /admin/stats 에 기간(days)을 쿼리로 보낸다 (D3)", async () => {
    await adminApi.getAdminStats("30");

    const config = requests.at(-1)!;
    expect(config.method).toBe("get");
    expect(config.url).toBe("/admin/stats");
    expect(config.params).toEqual({ days: "30" });
  });

  it("getCalendarEvents 는 GET /calendar 에 기간을 쿼리로 보낸다", async () => {
    const result = await calendarApi.getCalendarEvents("2026-10-31T15:00:00.000Z", "2026-11-30T15:00:00.000Z");

    const config = requests.at(-1)!;
    expect(config.method).toBe("get");
    expect(config.url).toBe("/calendar");
    expect(config.params).toEqual({ from: "2026-10-31T15:00:00.000Z", to: "2026-11-30T15:00:00.000Z" });
    expect(result).toEqual(BODY);
  });

  it.each([
    ["getStudies", () => studyApi.getStudies({ q: "ts", from: "2026-11-01", to: "2026-11-30", limit: 20, cursor: "c1" }), "/studies", { q: "ts", from: "2026-11-01", to: "2026-11-30", limit: 20, cursor: "c1" }],
    ["getProjects", () => projectApi.getProjects({ techStack: "React", limit: 20 }), "/projects", { techStack: "React", limit: 20 }],
    ["getApplications", () => applicationApi.getApplications({ status: "INTERVIEW", q: "카카오" }), "/applications", { status: "INTERVIEW", q: "카카오" }],
  ] as const)("%s 는 검색·필터·페이지 조건을 쿼리로 보낸다", async (_name, call, url, params) => {
    await call();

    const config = requests.at(-1)!;
    expect(config.method).toBe("get");
    expect(config.url).toBe(url);
    expect(config.params).toEqual(params);
  });

  it.each([
    ["getProjectTechStacks", () => projectApi.getProjectTechStacks(), "/projects/tech-stacks"],
    ["getApplicationStatusCounts", () => applicationApi.getApplicationStatusCounts(), "/applications/status-counts"],
  ] as const)("%s → GET %s", async (_name, call, url) => {
    const result = await call();

    expect(lastRequest()).toEqual({ method: "GET", url, body: undefined });
    expect(result).toEqual(BODY);
  });

  it("getJobPostings 는 검색어·정렬을 쿼리로 보내고, 빈 검색어는 보내지 않는다", async () => {
    await jobPostingApi.getJobPostings({ q: "react", sort: "deadline" });
    expect(requests.at(-1)!.url).toBe("/job-postings");
    expect(requests.at(-1)!.params).toEqual({ q: "react", sort: "deadline" });

    await jobPostingApi.getJobPostings({ q: "", sort: "recent" });
    expect(requests.at(-1)!.params).toEqual({ sort: "recent" });
  });

  it("uploadResume 은 파일을 multipart 의 file 필드로 보낸다", async () => {
    const file = new File(["%PDF-1.4"], "resume.pdf", { type: "application/pdf" });

    const result = await resumeApi.uploadResume(file);

    const config = requests.at(-1)!;
    expect(config.method).toBe("post");
    expect(config.url).toBe("/resumes");
    expect(config.data).toBeInstanceOf(FormData);
    expect((config.data as FormData).get("file")).toBe(file);
    expect(result).toEqual(BODY);
  });
});
