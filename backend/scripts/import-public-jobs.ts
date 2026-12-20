/// <reference types="node" />
/**
 * 공개 채용 공고 가져오기 (운영자 실행용).
 *
 * 사용법: npx ts-node scripts/import-public-jobs.ts <json 파일 경로>
 * - JSON 배열을 읽어 sourceKey 기준으로 저장(있으면 갱신)한다.
 * - 잘못된 행은 건너뛰고 행 번호와 사유를 출력한다. 하나라도 있으면 종료 코드 1.
 * - 외부 사이트 크롤링은 하지 않는다. 입력은 운영자가 직접 준비한 파일이다.
 */
import { readFileSync } from "fs";
import path from "path";
import { prisma } from "../src/prisma/prisma";
import { importPublicJobs } from "../src/services/publicJobImport.service";

const main = async (): Promise<number> => {
  const fileArg = process.argv[2];
  if (!fileArg) {
    console.error("사용법: npx ts-node scripts/import-public-jobs.ts <json 파일 경로>");
    return 2;
  }

  const filePath = path.resolve(fileArg);
  const parsed: unknown = JSON.parse(readFileSync(filePath, "utf-8"));
  if (!Array.isArray(parsed)) {
    console.error("JSON 최상위 값은 배열이어야 합니다.");
    return 2;
  }

  const result = await importPublicJobs(parsed);
  console.log(`저장 ${result.saved}건 / 입력 ${parsed.length}건`);
  for (const error of result.errors) {
    console.error(`  [${error.index}] ${error.sourceKey ?? "(sourceKey 없음)"}: ${error.message}`);
  }
  return result.errors.length > 0 ? 1 : 0;
};

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    console.error("가져오기 실패:", error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
