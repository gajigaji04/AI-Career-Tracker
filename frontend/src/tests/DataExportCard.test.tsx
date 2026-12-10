import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DataExportCard from "../components/profile/DataExportCard";
import { ToastProvider } from "../components/common/Toast";
import * as authApi from "../api/auth";

vi.mock("../api/auth");

function renderCard() {
  render(
    <ToastProvider>
      <DataExportCard />
    </ToastProvider>,
  );
}

describe("DataExportCard (D1)", () => {
  const createObjectURL = vi.fn(() => "blob:export");
  const revokeObjectURL = vi.fn();
  let clicked: string[] = [];

  beforeEach(() => {
    vi.resetAllMocks();
    clicked = [];
    createObjectURL.mockReturnValue("blob:export");
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this.download);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("버튼을 누르면 내보내기 API 응답을 서버가 준 파일 이름으로 내려받는다", async () => {
    const blob = new Blob(["{}"], { type: "application/json" });
    vi.mocked(authApi.exportMyData).mockResolvedValue({ blob, fileName: "careerhub-export-20261210.json" });
    const user = userEvent.setup();
    renderCard();

    await user.click(screen.getByRole("button", { name: "JSON 내려받기" }));

    await waitFor(() => expect(clicked).toEqual(["careerhub-export-20261210.json"]));
    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:export");
    expect(await screen.findByText("내 데이터를 내려받았습니다.")).toBeInTheDocument();
  });

  it("실패하면 오류 토스트를 보여 주고 파일을 만들지 않는다", async () => {
    vi.mocked(authApi.exportMyData).mockRejectedValue(new Error("network"));
    const user = userEvent.setup();
    renderCard();

    await user.click(screen.getByRole("button", { name: "JSON 내려받기" }));

    expect(await screen.findByText("데이터를 내려받지 못했습니다. 잠시 후 다시 시도해주세요.")).toBeInTheDocument();
    expect(clicked).toEqual([]);
  });
});
