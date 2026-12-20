import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import { swaggerSpec } from "../config/swagger";

// 라우트 파일을 소스에서 직접 읽어 Swagger 문서와 대조한다 (라우트를 추가하고 @swagger 주석을 빠뜨리면 실패).
// app.ts 의 `app.use("/prefix", xRouter)` 와 `import xRouter from "./routes/x.route"` 로 마운트 경로를,
// 각 라우트 파일의 `router.method("path")` 로 세부 경로를 찾는다.
const SRC_DIR = path.resolve(__dirname, "..");
const HTTP_METHODS = ["get", "post", "put", "patch", "delete"] as const;

const readRouteEntries = (): string[] => {
  const appSource = fs.readFileSync(path.join(SRC_DIR, "app.ts"), "utf8");

  const routerFile = new Map<string, string>();
  for (const match of appSource.matchAll(/import\s+(\w+)\s+from\s+"\.\/routes\/([\w.-]+)";/g)) {
    routerFile.set(match[1]!, match[2]!);
  }

  const entries: string[] = [];
  for (const match of appSource.matchAll(/app\.use\(\s*"([^"]+)",\s*(\w+)\s*\)/g)) {
    const prefix = match[1]!;
    const file = routerFile.get(match[2]!);
    if (!file) continue;

    const routeSource = fs.readFileSync(path.join(SRC_DIR, "routes", `${file}.ts`), "utf8");
    for (const route of routeSource.matchAll(/router\.(get|post|put|patch|delete)\(\s*"([^"]*)"/g)) {
      const method = route[1]!.toUpperCase();
      const sub = route[2]!;
      const full = (sub === "/" ? prefix : `${prefix}${sub}`).replace(/:(\w+)/g, "{$1}");
      entries.push(`${method} ${full}`);
    }
  }
  return entries;
};

const documentedEntries = (): string[] => {
  const entries: string[] = [];
  const paths = (swaggerSpec as { paths?: Record<string, unknown> }).paths ?? {};
  for (const [route, item] of Object.entries(paths)) {
    for (const method of HTTP_METHODS) {
      if (item && (item as Record<string, unknown>)[method]) {
        entries.push(`${method.toUpperCase()} ${route}`);
      }
    }
  }
  return entries;
};

describe("Swagger 문서 라우트 대조", () => {
  it("마운트된 모든 라우트가 Swagger 문서에 있어야 한다", () => {
    const routes = readRouteEntries();
    const documented = new Set(documentedEntries());

    // 라우트를 실제로 읽었는지 확인 (빈 목록이면 대조가 무의미)
    expect(routes.length).toBeGreaterThan(30);

    const missing = routes.filter((entry) => !documented.has(entry));
    expect(missing).toEqual([]);
  });

  it("Swagger 문서에만 있고 실제 라우트가 없는 항목이 없어야 한다", () => {
    const routes = new Set(readRouteEntries());
    const stale = documentedEntries().filter((entry) => !routes.has(entry));
    expect(stale).toEqual([]);
  });
});
