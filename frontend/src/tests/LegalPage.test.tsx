import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import LegalPage from "../pages/LegalPage";

describe("LegalPage (D1 자리 표시)", () => {
  it("제목과 준비 중 안내를 보여준다", () => {
    render(
      <MemoryRouter>
        <LegalPage title="이용약관" version="2026-12-10" />
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "이용약관" })).toBeInTheDocument();
    expect(screen.getByText("버전 2026-12-10")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("정식 이용약관 본문은 준비 중입니다.");
  });

  it("현재 운영 방식 항목을 받으면 목록으로 보여 주고, 없으면 그리지 않는다", () => {
    const { rerender } = render(
      <MemoryRouter>
        <LegalPage title="개인정보처리방침" version="2026-12-10" notes={["탈퇴 후 30일 보관", "휴대폰 번호 즉시 삭제"]} />
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "현재 운영 방식" })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "탈퇴 후 30일 보관",
      "휴대폰 번호 즉시 삭제",
    ]);

    rerender(
      <MemoryRouter>
        <LegalPage title="이용약관" version="2026-12-10" />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("heading", { name: "현재 운영 방식" })).not.toBeInTheDocument();
  });
});
