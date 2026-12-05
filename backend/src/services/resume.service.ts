import {
  PutObjectCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { s3, BUCKET } from "../config/s3";
import { Prisma } from "@prisma/client";
import type { Prisma as PrismaTypes } from "@prisma/client";
import { prisma } from "../prisma/prisma";
import { AppError } from "../errors/AppError";
import { logger } from "../config/logger";
import { takeFor, toPage } from "./pagination";
import type { ResumeListQuery } from "../validations/listQuery";

const DOWNLOAD_URL_TTL_SECONDS = 5 * 60;
const NOT_FOUND_MESSAGE = "이력서를 찾을 수 없습니다.";
export const FILE_LOAD_FAILED_MESSAGE = "이력서 파일을 불러오지 못했습니다. 잠시 후 다시 시도해주세요.";
// 동시 업로드로 버전 unique 제약(userId, version)이 충돌했을 때 재시도 횟수
const MAX_VERSION_RETRIES = 3;

// 클라이언트가 보낸 mimetype 은 위조 가능하므로, 파일 앞부분 시그니처(magic byte)로 실제 형식을 확인
const FILE_SIGNATURES: Record<string, number[]> = {
  "application/pdf": [0x25, 0x50, 0x44, 0x46, 0x2d], // %PDF-
  "application/msword": [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], // OLE2 (.doc)
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [0x50, 0x4b, 0x03, 0x04], // ZIP (.docx)
};

export const RESUME_FORMAT_ERROR = "PDF, DOC, DOCX 파일만 업로드할 수 있습니다.";
export const RESUME_SIZE_ERROR = "이력서 파일은 10MB 이하만 업로드할 수 있습니다.";
export const RESUME_UPLOAD_REQUEST_ERROR = "파일 업로드 요청이 올바르지 않습니다.";

export const hasValidSignature = (mimetype: string, buffer: Buffer) => {
  const signature = FILE_SIGNATURES[mimetype];
  if (!signature || buffer.length < signature.length) return false;
  return signature.every((byte, i) => buffer[i] === byte);
};

const isVersionConflict = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

const getNextVersion = async (userId: string) => {
  const { _max } = await prisma.resume.aggregate({
    where: { userId },
    _max: { version: true },
  });
  return (_max.version ?? 0) + 1;
};

export const uploadResume = async (
  userId: string,
  file: Express.Multer.File,
) => {
  if (!hasValidSignature(file.mimetype, file.buffer)) {
    throw new AppError(RESUME_FORMAT_ERROR, 400);
  }

  const originalName = Buffer.from(file.originalname, "latin1").toString(
    "utf8",
  );
  const key = `resumes/${userId}/${Date.now()}-${originalName}`;

  await s3.send(
    new PutObjectCommand({
      Bucket: BUCKET,
      Key: key,
      Body: file.buffer,
      ContentType: file.mimetype,
    }),
  );

  const fileUrl = `https://${BUCKET}.s3.${process.env.AWS_REGION}.amazonaws.com/${key}`;

  try {
    for (let attempt = 1; ; attempt++) {
      try {
        return await prisma.resume.create({
          data: {
            fileName: originalName,
            fileUrl,
            version: await getNextVersion(userId),
            userId,
          },
        });
      } catch (error) {
        // 동시 업로드로 같은 버전을 먼저 가져간 경우 → 버전을 다시 계산해서 재시도
        if (isVersionConflict(error) && attempt < MAX_VERSION_RETRIES) continue;
        throw error;
      }
    }
  } catch (error) {
    // DB 저장에 실패하면 방금 올린 S3 객체를 지워 고아 객체를 남기지 않는다
    await s3
      .send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }))
      .catch((cleanupErr: unknown) =>
        logger.error({ err: cleanupErr, key }, "orphan S3 object cleanup failed"),
      );

    if (isVersionConflict(error)) {
      throw new AppError("동시에 업로드된 이력서가 있습니다. 잠시 후 다시 시도해주세요.", 409);
    }
    throw error;
  }
};

// S3 버킷이 퍼블릭 액세스 차단으로 바뀐 뒤로, DB에 저장된 fileUrl(고정 S3 주소)은
// 더 이상 브라우저에서 직접 열리지 않는다. 목록 조회 때마다 그 자리에서 짧게만
// 유효한 서명 URL로 바꿔서 내려준다 (이력서는 개인정보라 영구 공개 링크를 피하는 목적도 겸함).
export const getResumes = async (userId: string, query: ResumeListQuery = {}) => {
  const conditions: Prisma.ResumeWhereInput[] = [];

  if (query.cursor) {
    const { value, id } = query.cursor;
    conditions.push({ OR: [{ version: { lt: value } }, { version: value, id: { lt: id } }] });
  }

  const rows = await prisma.resume.findMany({
    where: { userId, AND: conditions },
    orderBy: [{ version: "desc" }, { id: "desc" }],
    ...takeFor(query.limit),
  });
  const page = toPage(rows, query.limit, (row) => row.version);

  // 서명 URL 은 이 페이지에 담긴 항목에만 만든다
  const items = await Promise.all(
    page.items.map(async (resume) => {
      const key = resume.fileUrl.split(".amazonaws.com/")[1];
      if (!key) return resume;

      const fileUrl = await getSignedUrl(
        s3,
        new GetObjectCommand({ Bucket: BUCKET, Key: key }),
        { expiresIn: DOWNLOAD_URL_TTL_SECONDS },
      );

      return { ...resume, fileUrl };
    }),
  );

  return { items, nextCursor: page.nextCursor };
};

/** 내 이력서 (없거나 남의 것이면 404) */
export const findOwnedResume = async (id: string, userId: string) => {
  const resume = await prisma.resume.findFirst({ where: { id, userId } });
  if (!resume) throw new AppError(NOT_FOUND_MESSAGE, 404);
  return resume;
};

/** 트랜잭션 안에서 내 이력서 행을 잠근다 (같은 이력서에 분석 요청이 동시에 와도 하나만 진행) */
export const lockOwnedResume = async (tx: PrismaTypes.TransactionClient, id: string, userId: string) => {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Resume" WHERE "id" = ${id} AND "userId" = ${userId} FOR UPDATE
  `;
  if (rows.length === 0) throw new AppError(NOT_FOUND_MESSAGE, 404);
};

// S3 DeleteObjects 한 번에 지울 수 있는 최대 개수
const S3_DELETE_BATCH = 1000;

/**
 * 회원 탈퇴 뒤 이력서 파일을 지운다. DB 는 이미 지워졌으므로 실패해도 오류를 던지지 않고,
 * 지우지 못한 key 를 error 로그로 남긴다 (수동 정리 대상). 지우지 못한 key 목록을 돌려준다.
 */
export const removeResumeFiles = async (fileUrls: string[]) => {
  const keys = fileUrls
    .map((url) => url.split(".amazonaws.com/")[1])
    .filter((key): key is string => !!key);
  const failedKeys: string[] = [];

  for (let i = 0; i < keys.length; i += S3_DELETE_BATCH) {
    const batch = keys.slice(i, i + S3_DELETE_BATCH);
    try {
      const result = await s3.send(
        new DeleteObjectsCommand({
          Bucket: BUCKET,
          Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
        }),
      );
      // 요청은 성공해도 객체별로 실패할 수 있다
      const failed = (result.Errors ?? []).map((e) => e.Key).filter((key): key is string => !!key);
      if (failed.length > 0) {
        failedKeys.push(...failed);
        logger.error({ keys: failed, errors: result.Errors }, "resume file cleanup failed after account deletion");
      }
    } catch (err) {
      failedKeys.push(...batch);
      logger.error({ err, keys: batch }, "resume file cleanup failed after account deletion");
    }
  }

  return failedKeys;
};

/** 저장된 이력서 파일 내용을 S3 에서 읽는다. 실패하면 502 */
export const loadResumeFile = async (fileUrl: string) => {
  const key = fileUrl.split(".amazonaws.com/")[1];
  if (!key) throw new AppError(FILE_LOAD_FAILED_MESSAGE, 502);

  try {
    const result = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key }));
    if (!result.Body) throw new Error("empty body");
    return Buffer.from(await result.Body.transformToByteArray());
  } catch (err) {
    logger.error({ err, key }, "Failed to load resume file from S3");
    throw new AppError(FILE_LOAD_FAILED_MESSAGE, 502);
  }
};

export const deleteResume = async (id: string, userId: string) => {
  const resume = await findOwnedResume(id, userId);

  const key = resume.fileUrl.split(".amazonaws.com/")[1];
  if (key) {
    await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }));
  }

  await prisma.resume.delete({ where: { id } });
};
