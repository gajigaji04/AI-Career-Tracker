import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";

import { logout } from "../../api/auth";
import { getErrorMessage } from "../../api/queryClient";
import { useAgreeConsents } from "../../hooks/useMe";
import AuthLayout from "../layouts/AuthLayout";
import Button from "../common/Button";
import Icon from "../common/Icon";
import { PRIVACY_VERSION, TERMS_VERSION } from "../../constants/legal";
import styles from "./ConsentGate.module.css";

/**
 * 현재 버전 약관·방침에 동의하지 않은 로그인 사용자에게 앱 화면 대신 보여 준다 (RequireAuth).
 * 동의하면 me 캐시의 consent 가 바뀌어 원래 화면이 열린다. 동의하지 않으려면 로그아웃할 수 있다.
 */
export default function ConsentGate() {
  const [terms, setTerms] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [error, setError] = useState("");
  const agree = useAgreeConsents();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const handleAgree = () => {
    setError("");
    agree.mutate(undefined, {
      onError: (err) => setError(getErrorMessage(err, "동의를 저장하지 못했습니다. 다시 시도해주세요.")),
    });
  };

  const handleLogout = async () => {
    try {
      await logout();
    } catch {
      // 서버 오류여도 화면에서는 로그아웃을 진행한다
    }
    queryClient.clear();
    navigate("/login", { replace: true });
  };

  return (
    <AuthLayout>
      <div className={styles.body}>
        <div className={styles.header}>
          <h1 className={styles.title}>약관 동의가 필요합니다</h1>
          <p className={styles.description}>
            이용약관·개인정보처리방침이 새로 게시되었거나 아직 동의 기록이 없습니다. 계속 이용하려면 아래 내용에
            동의해주세요.
          </p>
        </div>

        <div className={styles.items}>
          <div className={styles.item}>
            <label className={styles.checkRow}>
              <input
                type="checkbox"
                className={styles.checkbox}
                checked={terms}
                onChange={(e) => setTerms(e.target.checked)}
              />
              <span>[필수] 이용약관에 동의합니다</span>
            </label>
            <Link to="/terms" target="_blank" rel="noopener noreferrer" className={styles.view}>
              보기 <span className="sr-only">(이용약관, 새 창, 버전 {TERMS_VERSION})</span>
            </Link>
          </div>
          <div className={styles.item}>
            <label className={styles.checkRow}>
              <input
                type="checkbox"
                className={styles.checkbox}
                checked={privacy}
                onChange={(e) => setPrivacy(e.target.checked)}
              />
              <span>[필수] 개인정보처리방침에 동의합니다</span>
            </label>
            <Link to="/privacy" target="_blank" rel="noopener noreferrer" className={styles.view}>
              보기 <span className="sr-only">(개인정보처리방침, 새 창, 버전 {PRIVACY_VERSION})</span>
            </Link>
          </div>
        </div>

        {error && (
          <p className={styles.error} role="alert">
            <Icon name="alertCircle" size={16} />
            {error}
          </p>
        )}

        <div className={styles.actions}>
          <Button fullWidth disabled={!terms || !privacy} loading={agree.isPending} onClick={handleAgree}>
            동의하고 계속
          </Button>
          <Button fullWidth variant="ghost" onClick={() => void handleLogout()}>
            동의하지 않고 로그아웃
          </Button>
        </div>
      </div>
    </AuthLayout>
  );
}
