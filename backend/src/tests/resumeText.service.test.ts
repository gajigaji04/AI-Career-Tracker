import { describe, it, expect, vi, beforeEach } from "vitest";

// 실제 PDF·DOCX 추출은 로컬에서 샘플 파일로 확인했고, 여기서는 라이브러리를 mock 해 분기만 검증한다
const { mockExtractText, mockGetDocumentProxy, mockExtractRawText } = vi.hoisted(() => ({
  mockExtractText: vi.fn(),
  mockGetDocumentProxy: vi.fn(),
  mockExtractRawText: vi.fn(),
}));

vi.mock("unpdf", () => ({ extractText: mockExtractText, getDocumentProxy: mockGetDocumentProxy }));
vi.mock("mammoth", () => ({ extractRawText: mockExtractRawText }));
vi.mock("../config/s3", () => ({ s3: { send: vi.fn() }, BUCKET: "bucket" }));
vi.mock("../prisma/prisma", () => ({ prisma: {} }));

import {
  extractResumeText,
  detectResumeFormat,
  normalizeText,
  ResumeTextError,
  RESUME_TEXT_MAX,
  UNSUPPORTED_DOC_MESSAGE,
  NO_TEXT_MESSAGE,
  UNREADABLE_MESSAGE,
  UNKNOWN_FORMAT_MESSAGE,
} from "../services/resumeText.service";

const PDF = Buffer.from("%PDF-1.7\n...");
const DOCX = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00]);
const DOC = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00]);
const RESUME_TEXT = "홍길동 이력서\n백엔드 개발자 · Node.js, TypeScript, PostgreSQL 3년 경력\n주문 API 응답 시간 40% 단축";

describe("resumeText.service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetDocumentProxy.mockResolvedValue({ numPages: 1 });
  });

  it("파일 시그니처로 형식을 판별한다", () => {
    expect(detectResumeFormat(PDF)).toBe("pdf");
    expect(detectResumeFormat(DOCX)).toBe("docx");
    expect(detectResumeFormat(DOC)).toBe("doc");
    expect(detectResumeFormat(Buffer.from("hello"))).toBeNull();
  });

  it("PDF 는 unpdf 로 전체 페이지 텍스트를 합쳐서 뽑는다", async () => {
    mockExtractText.mockResolvedValue({ totalPages: 1, text: RESUME_TEXT });

    await expect(extractResumeText(PDF)).resolves.toEqual({ text: RESUME_TEXT, truncated: false });
    expect(mockGetDocumentProxy).toHaveBeenCalledWith(new Uint8Array(PDF));
    expect(mockExtractText).toHaveBeenCalledWith({ numPages: 1 }, { mergePages: true });
    expect(mockExtractRawText).not.toHaveBeenCalled();
  });

  it("DOCX 는 mammoth 로 본문 텍스트를 뽑는다", async () => {
    mockExtractRawText.mockResolvedValue({ value: RESUME_TEXT, messages: [] });

    await expect(extractResumeText(DOCX)).resolves.toEqual({ text: RESUME_TEXT, truncated: false });
    expect(mockExtractRawText).toHaveBeenCalledWith({ buffer: DOCX });
  });

  it("DOC 는 라이브러리를 부르지 않고 지원하지 않는 형식으로 실패한다", async () => {
    await expect(extractResumeText(DOC)).rejects.toEqual(new ResumeTextError(UNSUPPORTED_DOC_MESSAGE));
    expect(mockExtractText).not.toHaveBeenCalled();
    expect(mockExtractRawText).not.toHaveBeenCalled();
  });

  it("알 수 없는 형식이면 실패한다", async () => {
    await expect(extractResumeText(Buffer.from("plain text"))).rejects.toEqual(
      new ResumeTextError(UNKNOWN_FORMAT_MESSAGE),
    );
  });

  it("텍스트가 거의 없으면(스캔 이미지 PDF 등) 실패한다", async () => {
    mockExtractText.mockResolvedValue({ totalPages: 1, text: "  \n 1 \n  " });

    await expect(extractResumeText(PDF)).rejects.toEqual(new ResumeTextError(NO_TEXT_MESSAGE));
  });

  it("라이브러리 오류(암호·손상 파일)는 원문 대신 안내 메시지로 바꾼다", async () => {
    mockGetDocumentProxy.mockRejectedValue(new Error("Invalid PDF structure"));

    await expect(extractResumeText(PDF)).rejects.toEqual(new ResumeTextError(UNREADABLE_MESSAGE));
  });

  it("길면 RESUME_TEXT_MAX 자로 자르고 truncated 를 표시한다", async () => {
    mockExtractText.mockResolvedValue({ totalPages: 3, text: "가".repeat(RESUME_TEXT_MAX + 100) });

    const result = await extractResumeText(PDF);

    expect(result.text).toHaveLength(RESUME_TEXT_MAX);
    expect(result.truncated).toBe(true);
  });

  it("공백을 정리한다: 줄 안 연속 공백은 하나, 빈 줄은 최대 한 줄", () => {
    expect(normalizeText("  가   나\t다 \r\n\r\n\r\n\r\n라  마  ")).toBe("가 나 다\n\n라 마");
  });
});
