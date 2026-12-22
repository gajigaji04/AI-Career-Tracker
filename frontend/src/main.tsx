import ReactDOM from "react-dom/client";
import { RouterProvider } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { router } from "./routes/router";
import { queryClient } from "./api/queryClient";
import { ToastProvider } from "./components/common/Toast";
import OfflineBanner from "./components/common/OfflineBanner";
import { registerServiceWorker } from "./pwa/registerServiceWorker";
// Pretendard: 가변 폰트를 유니코드 범위별 분할 파일(dynamic subset)로 불러온다. font-display: swap.
// 브라우저는 화면에 나온 글자가 속한 조각만 내려받는다.
// 고정 굵기 4개(400~700)보다 가변 1벌이 @font-face CSS(54→13 kB gzip)와 글자 조각 전송량 모두 작아서 가변을 쓴다.
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queryClient}>
    <ToastProvider>
      <RouterProvider router={router} />
      <OfflineBanner />
    </ToastProvider>
  </QueryClientProvider>,
);

// PWA 오프라인 캐시는 운영 빌드에서만 (개발 서버 파일을 캐시하면 수정이 안 보인다)
if (import.meta.env.PROD) registerServiceWorker();
