import { useCallback, useState } from "react";

import { getErrorMessage } from "../../api/queryClient";
import { useDeleteAccount } from "../../hooks/useMe";
import Card from "../common/Card";
import Button from "../common/Button";
import ConfirmDialog from "../common/ConfirmDialog";
import PasswordInput from "../common/PasswordInput";
import styles from "./AccountCards.module.css";

type DeleteAccountCardProps = {
  email: string;
};

/** 회원 탈퇴. 확인 창에서 비밀번호를 다시 받아 보낸다. 성공하면 로그인 화면으로 이동 (useDeleteAccount) */
export default function DeleteAccountCard({ email }: DeleteAccountCardProps) {
  const deleteAccount = useDeleteAccount();
  const [isOpen, setIsOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  // Modal 은 onClose 가 바뀌면 포커스를 창으로 다시 옮기므로, 입력할 때마다 새 함수가 되지 않게 고정한다
  const close = useCallback(() => {
    setIsOpen(false);
    setPassword("");
    setError("");
  }, []);

  const confirm = () => {
    if (!password) {
      setError("비밀번호를 입력해주세요.");
      return;
    }
    setError("");
    deleteAccount.mutate(password, {
      // 비밀번호 불일치 등은 창 안에 보여 주고 다시 입력받는다
      onError: (err) => setError(getErrorMessage(err, "회원 탈퇴에 실패했습니다. 다시 시도해주세요.")),
    });
  };

  return (
    <Card
      title="회원 탈퇴"
      description="학습 기록·프로젝트·지원 내역·이력서·채용 공고·AI 분석 결과가 모두 삭제되며 되돌릴 수 없습니다."
    >
      <div className={styles.actions}>
        <Button variant="danger" onClick={() => setIsOpen(true)}>
          회원 탈퇴
        </Button>
      </div>

      <ConfirmDialog
        isOpen={isOpen}
        title="회원 탈퇴"
        message={`${email} 계정과 모든 데이터가 삭제됩니다. 계속하려면 비밀번호를 입력해주세요.`}
        confirmLabel="탈퇴"
        loading={deleteAccount.isPending}
        onClose={close}
        onConfirm={confirm}
      >
        <PasswordInput
          label="비밀번호 확인"
          autoComplete="current-password"
          value={password}
          error={error || undefined}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !deleteAccount.isPending) confirm();
          }}
        />
      </ConfirmDialog>
    </Card>
  );
}
