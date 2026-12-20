import { lazy, Suspense } from "react";
import { createBrowserRouter } from "react-router-dom";

import RootLayout from "../components/layouts/RootLayout";
import PublicLayout from "../components/layouts/PublicLayout";
import Spinner from "../components/common/Spinner";
import NotFoundPage from "../pages/NotFoundPage";
import { GuestOnly, RequireAuth } from "./guards";
import { PRIVACY_VERSION, TERMS_VERSION } from "../constants/legal";

const LandingPage = lazy(() => import("../pages/LandingPage"));
const LoginPage = lazy(() => import("../pages/LoginPage"));
const RegisterPage = lazy(() => import("../pages/RegisterPage"));
const ForgotPasswordPage = lazy(() => import("../pages/ForgotPasswordPage"));
const FindEmailPage = lazy(() => import("../pages/FindEmailPage"));
const ResetPasswordPage = lazy(() => import("../pages/ResetPasswordPage"));
const DashboardPage = lazy(() => import("../pages/DashboardPage"));
const StudiesPage = lazy(() => import("../pages/StudiesPage"));
const ProjectsPage = lazy(() => import("../pages/ProjectsPage"));
const ApplicationsPage = lazy(() => import("../pages/ApplicationsPage"));
const ApplicationDetailPage = lazy(() => import("../pages/ApplicationDetailPage"));
const AIPage = lazy(() => import("../pages/AIPage"));
const ResumePage = lazy(() => import("../pages/ResumePage"));
const CalendarPage = lazy(() => import("../pages/CalendarPage"));
const JobPostingsPage = lazy(() => import("../pages/JobPostingsPage"));
const JobPostingDetailPage = lazy(() => import("../pages/JobPostingDetailPage"));
const ProfilePage = lazy(() => import("../pages/ProfilePage"));
const MockInterviewPage = lazy(() => import("../pages/MockInterviewPage"));
const LegalPage = lazy(() => import("../pages/LegalPage"));
const PublicJobsPage = lazy(() => import("../pages/PublicJobsPage"));
const PublicJobDetailPage = lazy(() => import("../pages/PublicJobDetailPage"));
const AdminPage = lazy(() => import("../pages/AdminPage"));
const OAuthCallbackPage = lazy(() => import("../pages/OAuthCallbackPage"));
const OAuthSignupPage = lazy(() => import("../pages/OAuthSignupPage"));
const AccountRestorePage = lazy(() => import("../pages/AccountRestorePage"));

// 개인정보처리방침 정식 본문 전, 지금 서버 동작과 맞춰 미리 알리는 항목
const PRIVACY_NOTES = [
  "회원 탈퇴를 신청하면 계정과 데이터를 30일 동안 보관한 뒤 모두 삭제합니다 (업로드한 이력서 파일 포함).",
  "보관 기간 안에 다시 로그인하면 확인을 거쳐 계정을 복구할 수 있습니다.",
  "휴대폰 번호는 탈퇴 신청 즉시 삭제하며, 복구해도 되돌아오지 않습니다.",
];

const PageFallback = () => (
  <div
    style={{
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      minHeight: "100svh",
    }}
  >
    <Spinner size={28} />
  </div>
);

const withSuspense = (element: React.ReactNode) => (
  <Suspense fallback={<PageFallback />}>{element}</Suspense>
);

export const router = createBrowserRouter([
  {
    path: "/",
    element: withSuspense(<LandingPage />),
    errorElement: <NotFoundPage />,
  },
  {
    // 로그인 전용: 이미 로그인했으면 대시보드로
    element: <GuestOnly />,
    children: [
      { path: "/login", element: withSuspense(<LoginPage />) },
      { path: "/register", element: withSuspense(<RegisterPage />) },
      // 소셜 로그인: 로그인 쿠키가 생겼으면 GuestOnly 가 앱으로 보내고, 아니면 안내·가입 화면을 보여 준다
      { path: "/oauth/callback", element: withSuspense(<OAuthCallbackPage />) },
      { path: "/oauth/signup", element: withSuspense(<OAuthSignupPage />) },
      // 탈퇴 유예 계정 복구 확인: 복구하면 로그인 쿠키가 생겨 GuestOnly 가 앱으로 보낸다
      { path: "/account/restore", element: withSuspense(<AccountRestorePage />) },
    ],
  },
  // 약관·개인정보처리방침 자리 표시 (로그인 없이 연다)
  { path: "/terms", element: withSuspense(<LegalPage title="이용약관" version={TERMS_VERSION} />) },
  {
    path: "/privacy",
    element: withSuspense(<LegalPage title="개인정보처리방침" version={PRIVACY_VERSION} notes={PRIVACY_NOTES} />),
  },
  // 공개 채용 공고: 로그인 없이 목록·검색·상세를 본다
  {
    element: <PublicLayout />,
    children: [
      { path: "/jobs", element: withSuspense(<PublicJobsPage />) },
      { path: "/jobs/:id", element: withSuspense(<PublicJobDetailPage />) },
    ],
  },
  // 비밀번호 재설정·이메일 찾기는 로그인 상태와 관계없이 연다 (메일 링크로 들어올 수 있음)
  {
    path: "/forgot-password",
    element: withSuspense(<ForgotPasswordPage />),
  },
  {
    path: "/find-email",
    element: withSuspense(<FindEmailPage />),
  },
  {
    path: "/reset-password",
    element: withSuspense(<ResetPasswordPage />),
  },
  {
    // 로그인 필요: 세션이 없으면 /login 으로 (원래 경로는 state.from)
    element: <RequireAuth />,
    children: [
      {
        path: "/app",
        element: <RootLayout />,
        children: [
          { path: "dashboard", element: withSuspense(<DashboardPage />) },
          { path: "calendar", element: withSuspense(<CalendarPage />) },
          { path: "studies", element: withSuspense(<StudiesPage />) },
          { path: "projects", element: withSuspense(<ProjectsPage />) },
          { path: "job-postings", element: withSuspense(<JobPostingsPage />) },
          { path: "job-postings/:id", element: withSuspense(<JobPostingDetailPage />) },
          { path: "applications", element: withSuspense(<ApplicationsPage />) },
          { path: "applications/:id", element: withSuspense(<ApplicationDetailPage />) },
          { path: "ai", element: withSuspense(<AIPage />) },
          { path: "mock-interview", element: withSuspense(<MockInterviewPage />) },
          { path: "resumes", element: withSuspense(<ResumePage />) },
          { path: "profile", element: withSuspense(<ProfilePage />) },
          { path: "admin", element: withSuspense(<AdminPage />) },
        ],
      },
    ],
  },
  {
    path: "*",
    element: <NotFoundPage />,
  },
]);
