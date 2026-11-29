import type { Location } from "react-router-dom";

export const DEFAULT_AUTHED_PATH = "/app/dashboard";

/** 로그인 화면으로 보낼 때 원래 가려던 위치를 state 로 넘긴다 */
export type LoginRedirectState = { from?: Location };

/** 로그인 후 이동할 경로. 앱 화면(/app/*) 이 아니면 기본 경로로 보낸다 */
export const getRedirectPath = (from?: Pick<Location, "pathname" | "search" | "hash">) =>
  from?.pathname.startsWith("/app/")
    ? `${from.pathname}${from.search}${from.hash}`
    : DEFAULT_AUTHED_PATH;
