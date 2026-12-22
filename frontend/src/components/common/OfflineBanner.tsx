import { useEffect, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import Icon from "./Icon";
import styles from "./OfflineBanner.module.css";

const subscribe = (onChange: () => void) => {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
};
const getOnline = () => navigator.onLine;
const getServerOnline = () => true;

/**
 * 네트워크가 끊기면 화면 아래에 안내한다 (PWA 오프라인).
 * 연결이 돌아오면 화면에 떠 있는 쿼리 중 오래된(실패 포함) 것을 다시 불러온다. React Query v5 는 오프라인으로
 * 시작한 페이지에서는 연결 복귀를 알아채지 못해 실패 화면(다시 시도)에 머물기 때문이다.
 */
export default function OfflineBanner() {
  const queryClient = useQueryClient();
  const online = useSyncExternalStore(subscribe, getOnline, getServerOnline);

  useEffect(() => {
    const refetch = () => void queryClient.refetchQueries({ type: "active", stale: true });
    window.addEventListener("online", refetch);
    return () => window.removeEventListener("online", refetch);
  }, [queryClient]);

  if (online) return null;

  return (
    <div className={styles.banner} role="status">
      <Icon name="alertCircle" size={16} />
      오프라인 상태입니다. 연결되면 자동으로 다시 불러옵니다.
    </div>
  );
}
