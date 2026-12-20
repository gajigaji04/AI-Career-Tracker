import { useCallback, useState } from "react";

import { getErrorMessage } from "../../api/queryClient";
import { useDeleteAccount } from "../../hooks/useMe";
import Card from "../common/Card";
import Button from "../common/Button";
import ConfirmDialog from "../common/ConfirmDialog";
import PasswordInput from "../common/PasswordInput";
import Input from "../common/Input";
import styles from "./AccountCards.module.css";

type DeleteAccountCardProps = {
  email: string;
  /** false 면 소셜 가입 계정: 비밀번호 대신 가입 이메일을 다시 입력받는다 */
  hasPassword: boolean;
};

/**
 * 회원 탈퇴 신청. 확인 창에서 비밀번호(소셜 가입 계정은 가입 이메일)를 다시 받아 보낸다.
 * 계정은 30일 유예 뒤 삭제된다. 성공하면 로그인 화면으로 이동해 삭제 예정일을 안내한다 (useDeleteAccount)
 */
export default function DeleteAccountCard({ email, hasPassword }: DeleteAccountCardProps) {
  const deleteAccount = useDeleteAccount();
  const [isOpen, setIsOpen] = useState(false);
  // 비밀번호 또는 가입 이메일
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
      setError(hasPassword ? "비밀번호를 입력해주세요." : "가입한 이메일을 입력해주세요.");
      return;
    }
    setError("");
    deleteAccount.mutate(hasPassword ? { password } : { email: password }, {
      // 비밀번호 불일치 등은 창 안에 보여 주고 다시 입력받는다
      onError: (err) => setError(getErrorMessage(err, "회원 탈퇴에 실패했습니다. 다시 시도해주세요.")),
    });
  };

  return (
    <Card
      title="회원 탈퇴"
      description="탈퇴를 신청하면 바로 로그아웃되고, 30일 뒤 학습 기록·프로젝트·지원 내역·이력서·채용 공고·AI 분석 결과가 모두 삭제됩니다. 30일 안에 다시 로그인하면 계정을 복구할 수 있습니다."
    >
      <div className={styles.actions}>
        <Button variant="danger" onClick={() => setIsOpen(true)}>
          회원 탈퇴
        </Button>
      </div>

      <ConfirmDialog
        isOpen={isOpen}
        title="회원 탈퇴"
        message={`${email} 계정과 모든 데이터가 30일 뒤 삭제됩니다. 등록한 휴대폰 번호는 바로 지워집니다. 계속하려면 ${hasPassword ? "비밀번호를" : "가입한 이메일을"} 입력해주세요.`}
        confirmLabel="탈퇴"
        loading={deleteAccount.isPending}
        onClose={close}
        onConfirm={confirm}
      >
        {hasPassword ? (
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
        ) : (
          <Input
            label="가입한 이메일 확인"
            type="email"
            autoComplete="off"
            value={password}
            error={error || undefined}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !deleteAccount.isPending) confirm();
            }}
          />
        )}
      </ConfirmDialog>
    </Card>
  );
}
