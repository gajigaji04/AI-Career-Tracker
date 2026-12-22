import { expect, type Page, test } from "@playwright/test";

/**
 * 소셜 로그인 E2E. 백엔드는 가짜 제공자(OAUTH_MOCK=true)로 뜨고, 실제 Google·GitHub·카카오는 부르지 않는다.
 * 로그인 버튼 → 가짜 제공자 인증 화면(백엔드가 그림) → 콜백 → 프론트 화면 순서를 실제 브라우저로 확인한다.
 * 실행할 때마다 새 제공자 계정 ID·이메일을 쓴다.
 */

const apiUrl = () => process.env.E2E_API_URL ?? "http://localhost:3100";

type MockProfile = {
  providerAccountId: string;
  email: string;
  name?: string;
  emailVerified?: boolean;
};

/** 로그인 화면에서 소셜 버튼을 눌러 가짜 제공자 인증 화면까지 간다 */
const openMockProvider = async (page: Page, label: string) => {
  await page.goto("/login");
  await expect(page.getByText("개발용 가짜 로그인입니다")).toBeVisible();
  await page.getByRole("link", { name: `${label}로 계속하기` }).click();
  await expect(page).toHaveURL(/\/auth\/oauth\/mock\/authorize\?/);
};

/** 가짜 제공자 화면에서 제공자가 돌려줄 프로필을 정하고 로그인한다 */
const approveMockProvider = async (page: Page, profile: MockProfile) => {
  // 개발용 단순 HTML 화면이라 입력칸을 name 으로 찾는다 (label 안에 입력칸이 있어 접근 이름에 값이 섞임)
  await page.locator('input[name="providerAccountId"]').fill(profile.providerAccountId);
  await page.locator('input[name="email"]').fill(profile.email);
  if (profile.name !== undefined) await page.locator('input[name="name"]').fill(profile.name);
  await page.locator('input[name="emailVerified"]').setChecked(profile.emailVerified ?? true);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
};

test("소셜 신규 가입 → 로그아웃 → 같은 소셜 계정으로 다시 로그인", async ({ page }) => {
  const stamp = Date.now();
  const profile = {
    providerAccountId: `e2e-github-${stamp}`,
    email: `e2e-social-${stamp}@example.com`,
    name: "소셜 이투이",
  };

  await test.step("GitHub 버튼 → 가짜 인증 화면에서 로그인하면 가입 화면으로 간다", async () => {
    await openMockProvider(page, "GitHub");
    await approveMockProvider(page, profile);
    await expect(page).toHaveURL(/\/oauth\/signup$/);
    // 제공자가 준 이메일·이름을 미리 보여 준다
    await expect(page.getByText(profile.email)).toBeVisible();
    await expect(page.getByLabel("이름", { exact: true })).toHaveValue(profile.name);
  });

  await test.step("필수 약관에 동의하지 않으면 가입되지 않는다", async () => {
    const form = page.locator("form");
    await form.getByLabel("닉네임", { exact: true }).fill(`social${stamp}`);
    await form.getByRole("button", { name: "가입하기" }).click();
    await expect(page.getByText("이용약관에 동의해주세요.")).toBeVisible();
    await expect(page).toHaveURL(/\/oauth\/signup$/);
  });

  await test.step("약관 동의 후 가입하면 바로 로그인돼 대시보드로 간다", async () => {
    const form = page.locator("form");
    await form.getByLabel("[필수] 이용약관에 동의합니다").check();
    await form.getByLabel("[필수] 개인정보처리방침에 동의합니다").check();
    await form.getByRole("button", { name: "가입하기" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard$/);
  });

  await test.step("프로필에 GitHub 연결이 보이고, 비밀번호가 없어 마지막 연결은 해제할 수 없다", async () => {
    await page.goto("/app/profile");
    const unlink = page.getByRole("button", { name: "GitHub 연결 해제" });
    await expect(unlink).toBeVisible();
    await expect(unlink).toBeDisabled();
    await expect(page.getByText("비밀번호가 없는 계정은 마지막 소셜 로그인 연결을 해제할 수 없습니다")).toBeVisible();
  });

  await test.step("로그아웃 뒤 같은 GitHub 계정으로 로그인하면 가입 화면 없이 대시보드로 간다", async () => {
    await page.getByRole("button", { name: "로그아웃" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await openMockProvider(page, "GitHub");
    // 연결은 제공자 계정 ID 기준이므로 제공자 쪽 이메일이 바뀌어도 같은 계정으로 로그인된다
    await approveMockProvider(page, { ...profile, email: `changed-${stamp}@example.com` });
    await expect(page).toHaveURL(/\/app\/dashboard$/);
  });
});

test("기존 이메일 계정: 취소·미확인 이메일은 거부, 확인된 같은 이메일은 자동 연결", async ({ page, request }) => {
  const stamp = Date.now();
  const email = `e2e-link-${stamp}@example.com`;
  const providerAccountId = `e2e-google-${stamp}`;

  await test.step("이메일로 가입한 계정을 준비한다", async () => {
    const response = await request.post(`${apiUrl()}/auth/register`, {
      data: {
        email,
        password: "E2e-password-1234",
        name: "연결 이투이",
        nickname: `link${stamp}`,
        agreeTerms: true,
        agreePrivacy: true,
      },
    });
    expect(response.status()).toBe(201);
  });

  await test.step("가짜 인증 화면에서 취소하면 로그인 화면에 취소 안내가 나온다", async () => {
    await openMockProvider(page, "Google");
    await page.getByRole("button", { name: "취소" }).click();
    await expect(page).toHaveURL(/\/login\?oauthError=cancelled$/);
    await expect(page.getByText("소셜 로그인을 취소했습니다.")).toBeVisible();
  });

  await test.step("제공자가 확인하지 않은 이메일은 같은 이메일이어도 연결하지 않는다", async () => {
    await openMockProvider(page, "Google");
    await approveMockProvider(page, { providerAccountId, email, emailVerified: false });
    await expect(page).toHaveURL(/\/login\?oauthError=email_unverified$/);
    await expect(page.getByText("소셜 계정의 이메일이 확인되지 않아")).toBeVisible();
  });

  await test.step("확인된 같은 이메일이면 기존 계정에 연결하고 바로 로그인한다", async () => {
    await openMockProvider(page, "Google");
    await approveMockProvider(page, { providerAccountId, email: email.toUpperCase() });
    await expect(page).toHaveURL(/\/app\/dashboard$/);
  });

  await test.step("프로필에 Google 연결이 보이고, 비밀번호가 있으므로 해제할 수 있다", async () => {
    await page.goto("/app/profile");
    // 제공자가 대문자로 준 이메일도 대소문자 구분 없이 같은 계정으로 연결된다 (연결 행에는 제공자 이메일이 보임)
    // getByText 문자열 비교는 대소문자를 무시하므로 정규식으로 대문자 그대로 찾는다
    await expect(page.getByText(new RegExp(email.toUpperCase().replace(/[.]/g, "\\.")))).toBeVisible();
    const unlink = page.getByRole("button", { name: "Google 연결 해제" });
    await expect(unlink).toBeEnabled();
    await expect(page.getByRole("button", { name: "GitHub 연결 해제" })).toHaveCount(0);
  });
});
