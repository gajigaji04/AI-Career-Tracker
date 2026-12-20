import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Modal from "../components/common/Modal";

// 부모가 렌더마다 새 onClose 함수를 넘기는 상황을 재현한다 (탈퇴 창 등)
function Wrapper({ onClose }: { onClose: () => void }) {
  return (
    <Modal isOpen title="테스트" onClose={onClose}>
      <input aria-label="입력" />
    </Modal>
  );
}

describe("Modal", () => {
  it("부모가 다시 렌더해 onClose 가 바뀌어도 입력 포커스를 빼앗지 않는다", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Wrapper onClose={() => {}} />);

    const input = screen.getByLabelText("입력");
    await user.click(input);
    expect(document.activeElement).toBe(input);

    rerender(<Wrapper onClose={() => {}} />);

    expect(document.activeElement).toBe(input);
  });

  it("Escape 는 가장 최근에 넘겨받은 onClose 를 호출한다", async () => {
    const user = userEvent.setup();
    const first = vi.fn();
    const latest = vi.fn();
    const { rerender } = render(<Wrapper onClose={first} />);

    rerender(<Wrapper onClose={latest} />);
    await user.keyboard("{Escape}");

    expect(latest).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
  });

  it("닫힌 상태에서는 아무것도 렌더하지 않는다", () => {
    render(
      <Modal isOpen={false} onClose={() => {}}>
        <input aria-label="입력" />
      </Modal>,
    );

    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
