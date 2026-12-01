import { logger } from "../config/logger";
import { hasValidSignature } from "./resume.service";

/** 분석에 보내는 이력서 본문 최대 길이 (Groq 토큰 한도 안에 들어오도록 자른다) */
export const RESUME_TEXT_MAX = 6000;
/** 이보다 짧으면 텍스트가 없는 파일(스캔 이미지 PDF 등)로 본다 */
export const RESUME_TEXT_MIN = 50;

const PDF = "application/pdf";
const DOC = "application/msword";
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export const UNSUPPORTED_DOC_MESSAGE = "DOC(구 Word) 형식은 분석할 수 없습니다. PDF 또는 DOCX 로 다시 올려 주세요.";
export const NO_TEXT_MESSAGE =
  "이력서에서 텍스트를 찾지 못했습니다. 스캔한 이미지 PDF 는 분석할 수 없으니 텍스트가 있는 PDF 또는 DOCX 로 올려 주세요.";
export const UNREADABLE_MESSAGE = "이력서 파일을 읽지 못했습니다. 암호가 걸려 있거나 손상된 파일인지 확인해 주세요.";
export const UNKNOWN_FORMAT_MESSAGE = "PDF 또는 DOCX 이력서만 분석할 수 있습니다.";

/** 텍스트를 뽑을 수 없는 파일. message 는 사용자에게 그대로 보여 준다 */
export class ResumeTextError extends Error {}

/** 줄 안의 연속 공백은 하나로, 빈 줄은 최대 한 줄로 */
export const normalizeText = (text: string) =>
  text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t ]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** 업로드 때 확인한 파일 시그니처로 형식을 다시 판별한다 (저장된 mimetype 이 없으므로) */
export const detectResumeFormat = (buffer: Buffer) => {
  if (hasValidSignature(PDF, buffer)) return "pdf" as const;
  if (hasValidSignature(DOCX, buffer)) return "docx" as const;
  if (hasValidSignature(DOC, buffer)) return "doc" as const;
  return null;
};

const extractPdf = async (buffer: Buffer) => {
  // unpdf 는 ESM 전용이라 CommonJS 빌드에서는 dynamic import 로 불러온다
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const { text } = await extractText(pdf, { mergePages: true });
  return text;
};

const extractDocx = async (buffer: Buffer) => {
  const mammoth = await import("mammoth");
  const { value } = await mammoth.extractRawText({ buffer });
  return value;
};

/**
 * 이력서 파일에서 분석용 텍스트를 뽑는다. 뽑을 수 없으면 ResumeTextError.
 * @returns 정리한 본문(최대 RESUME_TEXT_MAX 자)과 잘렸는지 여부
 */
export const extractResumeText = async (buffer: Buffer) => {
  const format = detectResumeFormat(buffer);
  if (format === "doc") throw new ResumeTextError(UNSUPPORTED_DOC_MESSAGE);
  if (!format) throw new ResumeTextError(UNKNOWN_FORMAT_MESSAGE);

  let raw: string;
  try {
    raw = format === "pdf" ? await extractPdf(buffer) : await extractDocx(buffer);
  } catch (err) {
    logger.warn({ err, format }, "Resume text extraction failed");
    throw new ResumeTextError(UNREADABLE_MESSAGE);
  }

  const text = normalizeText(raw);
  if (text.replace(/\s/g, "").length < RESUME_TEXT_MIN) throw new ResumeTextError(NO_TEXT_MESSAGE);

  return { text: text.slice(0, RESUME_TEXT_MAX), truncated: text.length > RESUME_TEXT_MAX };
};
