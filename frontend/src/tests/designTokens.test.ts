/// <reference types="node" />
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// 모든 CSS 원문을 읽어 디자인 토큰 규칙(CLAUDE.md "프론트엔드 규칙")을 검사한다.
// vitest 는 CSS import 를 빈 값으로 바꾸므로(?raw 포함) 파일을 직접 읽는다.
const SRC_DIR = join(import.meta.dirname, "..");
const cssFiles: Record<string, string> = Object.fromEntries(
  readdirSync(SRC_DIR, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".css"))
    .map((file) => [`../${file.replaceAll("\\", "/")}`, readFileSync(join(SRC_DIR, file), "utf8")]),
);

const moduleFiles = Object.entries(cssFiles).filter(([path]) => path.endsWith(".module.css"));

/** 주석을 지우고 줄 번호를 유지한 채 [줄 번호, 내용] 으로 돌려준다 */
const linesOf = (css: string) =>
  css
    .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ""))
    .split("\n")
    .map((line, index) => [index + 1, line] as const);

const ALLOWED_BREAKPOINTS = ["1024px", "768px", "480px"];

describe("디자인 토큰 규칙", () => {
  it("CSS 파일을 찾는다", () => {
    expect(cssFiles["../index.css"]).toBeDefined();
    expect(moduleFiles.length).toBeGreaterThan(20);
  });

  it("var(--*) 로 쓰는 변수는 모두 정의돼 있다", () => {
    const defined = new Set<string>();
    for (const css of Object.values(cssFiles)) {
      for (const [, name] of css.matchAll(/(--[\w-]+)\s*:/g)) defined.add(name!);
    }

    const missing: string[] = [];
    for (const [path, css] of Object.entries(cssFiles)) {
      for (const [, name] of css.matchAll(/var\(\s*(--[\w-]+)/g)) {
        if (!defined.has(name!)) missing.push(`${path}: ${name}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("모듈 CSS 에 색상 코드를 직접 쓰지 않는다 (data URI 제외)", () => {
    const violations: string[] = [];
    for (const [path, css] of moduleFiles) {
      for (const [lineNo, line] of linesOf(css)) {
        if (line.includes("data:")) continue;
        if (/#[0-9a-fA-F]{3,8}\b|\b(rgba?|hsla?)\(/.test(line)) {
          violations.push(`${path}:${lineNo} ${line.trim()}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("모듈 CSS 의 글자 크기는 --text-* 토큰만 쓴다", () => {
    const violations: string[] = [];
    for (const [path, css] of moduleFiles) {
      for (const [lineNo, line] of linesOf(css)) {
        const match = line.match(/font-size:\s*([^;]+);/);
        if (match && !/^(var\(--text-[\w-]+\)|inherit)$/.test(match[1]!.trim())) {
          violations.push(`${path}:${lineNo} ${line.trim()}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("반응형 브레이크포인트는 1024·768·480px 만 쓴다", () => {
    const violations: string[] = [];
    for (const [path, css] of Object.entries(cssFiles)) {
      for (const [lineNo, line] of linesOf(css)) {
        for (const [, width] of line.matchAll(/@media[^{]*\(\s*(?:max|min)-width:\s*([\d.]+px)/g)) {
          if (!ALLOWED_BREAKPOINTS.includes(width!)) violations.push(`${path}:${lineNo} ${width}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });
});
