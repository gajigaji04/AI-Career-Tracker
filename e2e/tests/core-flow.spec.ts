import { expect, test } from "@playwright/test";

// mock-groq.mjs 의 MOCK_COVER_LETTER 와 같은 값
const MOCK_COVER_LETTER = "E2E 모의 자소서 초안입니다.";
const mockGroqUrl = () => process.env.E2E_MOCK_GROQ_URL ?? "http://127.0.0.1:4010";

/**
 * 핵심 흐름: 회원가입 → 로그인 → 학습 기록 → 지원 추가 → AI 자소서 생성 → 회원 탈퇴 신청 → 다시 로그인하면 복구 확인.
 * 실행할 때마다 새 이메일로 가입한다. 탈퇴한 계정은 30일 유예 상태로 테스트 DB 에 남고,
 * 기한이 지나면 서버의 삭제 작업(하루 1번)이 지운다.
 */
test("회원가입부터 AI 자소서 생성, 회원 탈퇴·복구 확인까지", async ({ page, request }) => {
  const stamp = Date.now();
  const email = `e2e-${stamp}@example.com`;
  const password = "E2e-password-1234";
  const studyTitle = `E2E 학습 ${stamp}`;
  const company = `E2E 테스트 회사 ${stamp}`;
  const position = "백엔드 개발자";

  await request.post(`${mockGroqUrl()}/__reset`);

  await test.step("회원가입 (필수 약관 동의)", async () => {
    await page.goto("/register");
    const form = page.locator("form");
    await form.getByLabel("이메일", { exact: true }).fill(email);
    await form.getByLabel("비밀번호", { exact: true }).fill(password);
    await form.getByLabel("비밀번호 확인", { exact: true }).fill(password);
    await form.getByLabel("이름", { exact: true }).fill("이투이");
    await form.getByLabel("닉네임", { exact: true }).fill(`e2e${stamp}`);
    await form.getByLabel("[필수] 이용약관에 동의합니다").check();
    await form.getByLabel("[필수] 개인정보처리방침에 동의합니다").check();
    await form.getByRole("button", { name: "회원가입" }).click();
    await expect(page).toHaveURL(/\/login$/);
    // URL 이 먼저 바뀌고 로그인 화면(지연 로딩)이 뜰 때까지 가입 폼이 남아 있으므로 로그인 화면을 기다린다
    await expect(page.getByRole("status").filter({ hasText: "회원가입이 완료됐습니다" })).toBeVisible();
  });

  await test.step("로그인", async () => {
    const form = page.locator("form");
    await form.getByLabel("이메일", { exact: true }).fill(email);
    await form.getByLabel("비밀번호", { exact: true }).fill(password);
    await form.getByRole("button", { name: "로그인" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard$/);
  });

  await test.step("학습 기록 추가", async () => {
    await page.goto("/app/studies");
    await page.getByRole("button", { name: "학습 기록 추가" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("제목", { exact: true }).fill(studyTitle);
    await dialog.getByLabel("내용", { exact: true }).fill("Playwright 로 핵심 흐름 E2E 작성");
    await dialog.getByLabel("카테고리", { exact: true }).fill("Testing");
    await dialog.getByRole("button", { name: "추가", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(studyTitle)).toBeVisible();
  });

  await test.step("지원 내역 추가", async () => {
    await page.goto("/app/applications");
    await page.getByRole("button", { name: "지원 추가" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("회사명", { exact: true }).fill(company);
    await dialog.getByLabel("포지션", { exact: true }).fill(position);
    await dialog.getByRole("button", { name: "추가", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(company).first()).toBeVisible();
  });

  await test.step("AI 자소서 초안 생성 (가짜 Groq)", async () => {
    await page.goto("/app/ai");
    await page.getByLabel("지원 내역 선택").selectOption({ label: `${company} · ${position}` });
    await page.getByRole("button", { name: /자소서 초안 생성/ }).click();
    await expect(page.getByText(MOCK_COVER_LETTER).first()).toBeVisible();

    // 백엔드가 사용자 학습 기록을 프롬프트에 넣어 AI 를 불렀는지 확인
    const received = (await (await request.get(`${mockGroqUrl()}/__requests`)).json()) as Array<{
      messages?: Array<{ content?: string }>;
    }>;
    expect(received).toHaveLength(1);
    const prompt = (received[0].messages ?? []).map((m) => m.content ?? "").join("\n");
    expect(prompt).toContain(studyTitle);
    expect(prompt).toContain(company);
  });

  await test.step("회원 탈퇴 신청 (30일 유예)", async () => {
    await page.goto("/app/profile");
    await page.getByRole("button", { name: "회원 탈퇴" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("비밀번호 확인", { exact: true }).fill(password);
    await dialog.getByRole("button", { name: "탈퇴", exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("status").filter({ hasText: "탈퇴 신청이 완료됐습니다" })).toBeVisible();
  });

  await test.step("다시 로그인하면 복구 확인 화면으로 가고, 복구하지 않으면 로그인 화면으로 돌아간다", async () => {
    const form = page.locator("form");
    await form.getByLabel("이메일", { exact: true }).fill(email);
    await form.getByLabel("비밀번호", { exact: true }).fill(password);
    await form.getByRole("button", { name: "로그인" }).click();
    await expect(page).toHaveURL(/\/account\/restore$/);
    await expect(page.getByText(email)).toBeVisible();
    await page.getByRole("button", { name: "복구하지 않기" }).click();
    await expect(page).toHaveURL(/\/login$/);
    // 복구하지 않았으므로 앱 화면은 여전히 열리지 않는다
    await page.goto("/app/dashboard");
    await expect(page).toHaveURL(/\/login$/);
  });
});
