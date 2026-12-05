import { decodeCursor } from "../services/pagination";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("../prisma/prisma", () => ({
  prisma: {
    resume: {
      create: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      delete: vi.fn(),
      aggregate: vi.fn(),
    },
  },
}));

vi.mock("../config/s3", () => ({
  s3: { send: vi.fn() },
  BUCKET: "test-bucket",
}));

vi.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: vi.fn(),
}));

// ─── 2. mock 모듈 및 테스트 대상 import ──────────────────────────────────────
import { prisma } from "../prisma/prisma";
import { s3, BUCKET } from "../config/s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Prisma } from "@prisma/client";
import {
  uploadResume,
  getResumes,
  deleteResume,
  hasValidSignature,
  removeResumeFiles,
} from "../services/resume.service";
import { logger } from "../config/logger";

const versionConflict = () =>
  new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
    code: "P2002",
    clientVersion: "test",
  });

const mockResume = vi.mocked(prisma.resume);
const mockS3Send = vi.mocked(s3.send);
const mockGetSignedUrl = vi.mocked(getSignedUrl);

// ─── 공통 더미 데이터 ─────────────────────────────────────────────────────────
const USER_ID = "user-id-123";
const RESUME_ID = "resume-id-456";
const FIXED_NOW = new Date("2026-07-01T00:00:00.000Z").getTime();

const fakeFile = {
  fieldname: "resume",
  originalname: "resume.pdf",
  encoding: "7bit",
  mimetype: "application/pdf",
  size: 12345,
  buffer: Buffer.from("%PDF-1.7 dummy pdf content"),
  destination: "",
  filename: "",
  path: "",
  stream: undefined,
} as unknown as Express.Multer.File;

const fakeResume = {
  id: RESUME_ID,
  userId: USER_ID,
  fileName: "resume.pdf",
  fileUrl: `https://${BUCKET}.s3.ap-northeast-2.amazonaws.com/resumes/${USER_ID}/${FIXED_NOW}-resume.pdf`,
  version: 1,
  createdAt: new Date(),
};

// ─── 테스트 ───────────────────────────────────────────────────────────────────
describe("ResumeService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.AWS_REGION = "ap-northeast-2";
    vi.spyOn(Date, "now").mockReturnValue(FIXED_NOW);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ── uploadResume() ─────────────────────────────────────────────────────────
  describe("uploadResume()", () => {
    it("기존 이력서가 없으면 버전 1로 업로드해야 한다", async () => {
      mockResume.aggregate.mockResolvedValue({ _max: { version: null } } as never);
      mockS3Send.mockResolvedValue({} as never);
      mockResume.create.mockResolvedValue(fakeResume as never);

      const result = await uploadResume(USER_ID, fakeFile);

      expect(result).toEqual(fakeResume);

      // S3 업로드 커맨드 검증
      expect(mockS3Send).toHaveBeenCalledTimes(1);
      const putCommand = mockS3Send.mock.calls[0]?.[0] as unknown as {
        input: Record<string, unknown>;
      };
      const expectedKey = `resumes/${USER_ID}/${FIXED_NOW}-resume.pdf`;
      expect(putCommand.input).toEqual({
        Bucket: BUCKET,
        Key: expectedKey,
        Body: fakeFile.buffer,
        ContentType: fakeFile.mimetype,
      });

      // DB 저장 데이터 검증
      expect(mockResume.create).toHaveBeenCalledWith({
        data: {
          fileName: "resume.pdf",
          fileUrl: `https://${BUCKET}.s3.ap-northeast-2.amazonaws.com/${expectedKey}`,
          version: 1,
          userId: USER_ID,
        },
      });
    });

    it("기존 이력서가 있으면 DB 집계(_max) 기준 최고 버전 + 1로 업로드해야 한다", async () => {
      mockResume.aggregate.mockResolvedValue({ _max: { version: 3 } } as never);
      mockS3Send.mockResolvedValue({} as never);
      mockResume.create.mockResolvedValue(fakeResume as never);

      await uploadResume(USER_ID, fakeFile);

      expect(mockResume.aggregate).toHaveBeenCalledWith({
        where: { userId: USER_ID },
        _max: { version: true },
      });
      expect(mockResume.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ version: 4 }),
      });
    });

    it("파일 시그니처가 mimetype 과 다르면 400을 던지고 S3 업로드도 하지 않아야 한다", async () => {
      const fakePdf = { ...fakeFile, buffer: Buffer.from("MZ executable") } as Express.Multer.File;

      await expect(uploadResume(USER_ID, fakePdf)).rejects.toMatchObject({ statusCode: 400 });
      expect(mockS3Send).not.toHaveBeenCalled();
      expect(mockResume.create).not.toHaveBeenCalled();
    });

    it("동시 업로드로 버전이 충돌(P2002)하면 버전을 다시 계산해서 재시도해야 한다", async () => {
      mockResume.aggregate
        .mockResolvedValueOnce({ _max: { version: 1 } } as never)
        .mockResolvedValueOnce({ _max: { version: 2 } } as never);
      mockS3Send.mockResolvedValue({} as never);
      mockResume.create
        .mockRejectedValueOnce(versionConflict())
        .mockResolvedValueOnce(fakeResume as never);

      await expect(uploadResume(USER_ID, fakeFile)).resolves.toEqual(fakeResume);

      expect(mockResume.create).toHaveBeenCalledTimes(2);
      expect(mockResume.create).toHaveBeenLastCalledWith({
        data: expect.objectContaining({ version: 3 }),
      });
      // 성공했으므로 S3 업로드 1회만, 삭제 없음
      expect(mockS3Send).toHaveBeenCalledTimes(1);
    });

    it("재시도를 모두 실패하면 409를 던지고 업로드한 S3 객체를 삭제해야 한다", async () => {
      mockResume.aggregate.mockResolvedValue({ _max: { version: 1 } } as never);
      mockS3Send.mockResolvedValue({} as never);
      mockResume.create.mockRejectedValue(versionConflict());

      await expect(uploadResume(USER_ID, fakeFile)).rejects.toMatchObject({ statusCode: 409 });

      expect(mockResume.create).toHaveBeenCalledTimes(3);
      const deleteCommand = mockS3Send.mock.calls[1]?.[0] as unknown as {
        constructor: { name: string };
        input: Record<string, unknown>;
      };
      expect(deleteCommand.constructor.name).toBe("DeleteObjectCommand");
      expect(deleteCommand.input).toEqual({
        Bucket: BUCKET,
        Key: `resumes/${USER_ID}/${FIXED_NOW}-resume.pdf`,
      });
    });

    it("DB 저장이 다른 이유로 실패해도 S3 객체를 삭제하고 원래 에러를 던져야 한다", async () => {
      mockResume.aggregate.mockResolvedValue({ _max: { version: null } } as never);
      mockS3Send.mockResolvedValue({} as never);
      mockResume.create.mockRejectedValue(new Error("db down"));

      await expect(uploadResume(USER_ID, fakeFile)).rejects.toThrow("db down");
      expect(mockS3Send).toHaveBeenCalledTimes(2);
      expect(mockResume.create).toHaveBeenCalledTimes(1);
    });

    it("S3 정리까지 실패해도 원래 DB 에러를 던져야 한다 (정리 실패에 가려지지 않음)", async () => {
      mockResume.aggregate.mockResolvedValue({ _max: { version: null } } as never);
      mockS3Send
        .mockResolvedValueOnce({} as never)
        .mockRejectedValueOnce(new Error("s3 delete failed"));
      mockResume.create.mockRejectedValue(new Error("db down"));

      await expect(uploadResume(USER_ID, fakeFile)).rejects.toThrow("db down");
    });
  });

  // ── hasValidSignature() ─────────────────────────────────────────────────────
  describe("hasValidSignature()", () => {
    it("PDF / DOC / DOCX 시그니처를 인식해야 한다", () => {
      expect(hasValidSignature("application/pdf", Buffer.from("%PDF-1.4"))).toBe(true);
      expect(
        hasValidSignature(
          "application/msword",
          Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00]),
        ),
      ).toBe(true);
      expect(
        hasValidSignature(
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14]),
        ),
      ).toBe(true);
    });

    it("mimetype 과 실제 형식이 다르거나, 허용되지 않은 타입이거나, 파일이 너무 짧으면 거부해야 한다", () => {
      // DOCX(ZIP) 내용을 PDF 라고 주장
      expect(hasValidSignature("application/pdf", Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14]))).toBe(false);
      expect(hasValidSignature("image/png", Buffer.from("%PDF-1.4"))).toBe(false);
      expect(hasValidSignature("application/pdf", Buffer.from("%PD"))).toBe(false);
    });
  });

  // ── getResumes() ───────────────────────────────────────────────────────────
  describe("getResumes()", () => {
    it("이력서 목록을 version 내림차순 → id 순으로 조회하고, fileUrl 을 서명된 URL 로 바꿔서 반환해야 한다", async () => {
      mockResume.findMany.mockResolvedValue([fakeResume] as never);
      mockGetSignedUrl.mockResolvedValue("https://signed.example.com/resume.pdf?sig=abc" as never);

      const result = await getResumes(USER_ID);

      expect(result).toEqual({
        items: [{ ...fakeResume, fileUrl: "https://signed.example.com/resume.pdf?sig=abc" }],
        nextCursor: null,
      });
      expect(mockResume.findMany).toHaveBeenCalledWith({
        where: { userId: USER_ID, AND: [] },
        orderBy: [{ version: "desc" }, { id: "desc" }],
      });

      // 5분짜리 서명 URL을 원본 S3 key로 발급하는지 확인
      expect(mockGetSignedUrl).toHaveBeenCalledWith(
        s3,
        expect.objectContaining({
          input: {
            Bucket: BUCKET,
            Key: `resumes/${USER_ID}/${FIXED_NOW}-resume.pdf`,
          },
        }),
        { expiresIn: 300 },
      );
    });

    it("limit 보다 한 개 더 있으면 limit 개만 주고, 그 항목에만 서명 URL 을 만든다", async () => {
      const newer = { ...fakeResume, id: "resume-v2", version: 2 };
      const older = { ...fakeResume, id: "resume-v1", version: 1 };
      mockResume.findMany.mockResolvedValue([newer, older] as never);
      mockGetSignedUrl.mockResolvedValue("https://signed.example.com/resume.pdf?sig=abc" as never);

      const result = await getResumes(USER_ID, { limit: 1 });

      expect(mockResume.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 2 }));
      expect(result.items).toEqual([{ ...newer, fileUrl: "https://signed.example.com/resume.pdf?sig=abc" }]);
      expect(mockGetSignedUrl).toHaveBeenCalledTimes(1);
      expect(decodeCursor(result.nextCursor!, "number")).toEqual({ value: 2, id: "resume-v2" });
    });

    it("cursor(version) 가 있으면 그보다 낮은 version, 같은 version 이면 id 가 작은 행만 조회한다", async () => {
      mockResume.findMany.mockResolvedValue([] as never);

      await getResumes(USER_ID, { limit: 5, cursor: { value: 2, id: "resume-v2" } });

      expect(mockResume.findMany).toHaveBeenCalledWith({
        where: {
          userId: USER_ID,
          AND: [{ OR: [{ version: { lt: 2 } }, { version: 2, id: { lt: "resume-v2" } }] }],
        },
        orderBy: [{ version: "desc" }, { id: "desc" }],
        take: 6,
      });
    });

    it("이력서가 없으면 빈 목록과 nextCursor null 을 반환해야 한다", async () => {
      mockResume.findMany.mockResolvedValue([] as never);

      const result = await getResumes(USER_ID);

      expect(result).toEqual({ items: [], nextCursor: null });
      expect(mockGetSignedUrl).not.toHaveBeenCalled();
    });
  });

  // ── deleteResume() ─────────────────────────────────────────────────────────
  describe("deleteResume()", () => {
    it("이력서를 삭제하고 S3 객체도 함께 삭제해야 한다", async () => {
      mockResume.findFirst.mockResolvedValue(fakeResume as never);
      mockS3Send.mockResolvedValue({} as never);
      mockResume.delete.mockResolvedValue(fakeResume as never);

      await deleteResume(RESUME_ID, USER_ID);

      expect(mockS3Send).toHaveBeenCalledTimes(1);
      const deleteCommand = mockS3Send.mock.calls[0]?.[0] as unknown as {
        input: Record<string, unknown>;
      };
      expect(deleteCommand.input).toEqual({
        Bucket: BUCKET,
        Key: `resumes/${USER_ID}/${FIXED_NOW}-resume.pdf`,
      });

      expect(mockResume.delete).toHaveBeenCalledWith({
        where: { id: RESUME_ID },
      });
    });

    it("존재하지 않는 이력서면 404 에러를 던지고 삭제 로직을 실행하지 않아야 한다", async () => {
      mockResume.findFirst.mockResolvedValue(null);

      await expect(deleteResume("not-exist-id", USER_ID)).rejects.toThrow(
        "이력서를 찾을 수 없습니다.",
      );

      expect(mockS3Send).not.toHaveBeenCalled();
      expect(mockResume.delete).not.toHaveBeenCalled();
    });
  });
});

describe("removeResumeFiles() — 회원 탈퇴 뒤 파일 정리", () => {
  const url = (name: string) => `https://${BUCKET}.s3.ap-northeast-2.amazonaws.com/resumes/${USER_ID}/${name}`;
  const deleteRequest = (call: number) =>
    (mockS3Send.mock.calls[call]![0] as unknown as { input: { Bucket: string; Delete: { Objects: { Key: string }[] } } })
      .input;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(logger, "error").mockImplementation(() => undefined as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("이력서가 없으면 S3 를 호출하지 않는다", async () => {
    expect(await removeResumeFiles([])).toEqual([]);
    expect(mockS3Send).not.toHaveBeenCalled();
  });

  it("URL 에서 key 를 뽑아 한 번에 지운다", async () => {
    mockS3Send.mockResolvedValue({} as never);

    const failed = await removeResumeFiles([url("1-a.pdf"), url("2-b.docx")]);

    expect(failed).toEqual([]);
    expect(deleteRequest(0)).toMatchObject({
      Bucket: BUCKET,
      Delete: { Objects: [{ Key: `resumes/${USER_ID}/1-a.pdf` }, { Key: `resumes/${USER_ID}/2-b.docx` }] },
    });
    expect(logger.error).not.toHaveBeenCalled();
  });

  it("1,000개를 넘으면 나눠서 지운다", async () => {
    mockS3Send.mockResolvedValue({} as never);

    await removeResumeFiles(Array.from({ length: 1001 }, (_, i) => url(`${i}.pdf`)));

    expect(mockS3Send).toHaveBeenCalledTimes(2);
    expect(deleteRequest(0).Delete.Objects).toHaveLength(1000);
    expect(deleteRequest(1).Delete.Objects).toHaveLength(1);
  });

  it("요청이 실패해도 던지지 않고, 지우지 못한 key 를 로그로 남기고 돌려준다", async () => {
    mockS3Send.mockRejectedValue(new Error("s3 down") as never);

    const failed = await removeResumeFiles([url("1-a.pdf")]);

    expect(failed).toEqual([`resumes/${USER_ID}/1-a.pdf`]);
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ keys: [`resumes/${USER_ID}/1-a.pdf`] }),
      "resume file cleanup failed after account deletion",
    );
  });

  it("객체별 실패(Errors)도 로그로 남기고 돌려준다", async () => {
    mockS3Send.mockResolvedValue({ Errors: [{ Key: `resumes/${USER_ID}/2-b.docx`, Code: "AccessDenied" }] } as never);

    const failed = await removeResumeFiles([url("1-a.pdf"), url("2-b.docx")]);

    expect(failed).toEqual([`resumes/${USER_ID}/2-b.docx`]);
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
