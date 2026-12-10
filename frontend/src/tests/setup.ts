import "@testing-library/jest-dom/vitest";
import { configure } from "@testing-library/react";

// findBy·waitFor 기본 대기 1초 → 3초.
// 커버리지 측정·병렬 실행에서는 파일의 첫 렌더링이 1초를 넘을 때가 있다 (ResumePage 첫 테스트 단독 0.3초 → 전체 커버리지 1.2초).
// 실제로 실패하는 테스트는 그대로 실패하고 보고만 2초 늦어진다. 테스트 하나당 제한(5초)은 그대로.
configure({ asyncUtilTimeout: 3000 });
