import { OAUTH_PROVIDER_LABELS, oauthStartUrl } from "../../api/oauth";
import { useOAuthProviders } from "../../hooks/useOAuth";
import styles from "./SocialLoginButtons.module.css";

/**
 * 소셜 로그인 버튼. 서버에서 켜진 제공자만 보여 주고, 조회 중·실패면 아무것도 그리지 않는다.
 * 시작은 링크 이동이다 (서버가 state 쿠키를 심고 제공자 화면으로 보낸다).
 * 제공자 로고 대신 이름만 쓴다.
 */
export default function SocialLoginButtons() {
  const { data } = useOAuthProviders();
  const providers = data?.data.providers ?? [];
  if (providers.length === 0) return null;

  return (
    <div className={styles.wrap}>
      <p className={styles.divider}>
        <span>또는</span>
      </p>
      <ul className={styles.list}>
        {providers.map((provider) => (
          <li key={provider}>
            <a className={styles.button} href={oauthStartUrl(provider)}>
              {OAUTH_PROVIDER_LABELS[provider]}로 계속하기
            </a>
          </li>
        ))}
      </ul>
      {data?.data.mock && <p className={styles.note}>개발용 가짜 로그인입니다. 실제 계정과 연결되지 않습니다.</p>}
    </div>
  );
}
