import { useState } from "react";
import { Link } from "react-router-dom";
import { useMe } from "../hooks/useMe";
import { useAdminStats } from "../hooks/useAdmin";
import type { AdminStatsPeriod } from "../api/admin";
import { getErrorStatus } from "../api/queryClient";
import StatCard from "../components/dashboard/StatCard";
import Card from "../components/common/Card";
import EmptyState from "../components/common/EmptyState";
import PageHeader from "../components/common/PageHeader";
import PageState from "../components/common/PageState";
import SegmentedControl from "../components/common/SegmentedControl";
import Table from "../components/common/Table";
import { formatShortDate } from "../utils/date";
import styles from "./AdminPage.module.css";

const PERIOD_OPTIONS: { value: AdminStatsPeriod; label: string }[] = [
  { value: "7", label: "최근 7일" },
  { value: "30", label: "최근 30일" },
];

const percentOf = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);

/**
 * 관리자 화면 (D3): 가입자·AI 사용량·AI 실패 집계. 개인 정보는 보여 주지 않는다.
 * 메뉴는 관리자에게만 보이고, 주소로 직접 들어온 일반 사용자는 요청 없이 안내만 본다 (서버도 403).
 */
export default function AdminPage() {
  const me = useMe();
  const isAdmin = me.data?.data?.role === "ADMIN";
  const [days, setDays] = useState<AdminStatsPeriod>("7");
  const stats = useAdminStats(days, { enabled: isAdmin });

  // 화면을 연 뒤 권한이 회수된 경우 서버가 403 을 돌려준다
  const forbidden = !isAdmin || getErrorStatus(stats.error) === 403;
  const data = stats.data?.data;

  return (
    <div className={styles.page}>
      <PageHeader
        title="관리자"
        description="가입자와 AI 사용량을 한국 시간 기준 날짜별로 확인합니다. 개인 정보는 표시하지 않습니다."
        actions={
          !forbidden && <SegmentedControl label="집계 기간" value={days} onChange={setDays} options={PERIOD_OPTIONS} />
        }
      />

      <PageState isLoading={me.isLoading}>
        {forbidden ? (
          <Card>
            <EmptyState
              icon="lock"
              title="관리자만 볼 수 있는 화면입니다"
              message="관리자 권한이 필요합니다. 권한은 운영자가 따로 부여합니다."
              action={
                <Link to="/app/dashboard" className={styles.link}>
                  대시보드로 이동
                </Link>
              }
            />
          </Card>
        ) : (
          <PageState
            isLoading={stats.isLoading}
            isError={stats.isError}
            onRetry={() => void stats.refetch()}
          >
            {data && (
              <>
                <p className={`${styles.period} num`}>
                  {formatShortDate(data.period.from)} ~ {formatShortDate(data.period.to)}
                </p>

                <section className={styles.stats} aria-label="관리자 요약">
                  <StatCard
                    label="전체 가입자"
                    value={data.users.total}
                    unit="명"
                    icon="user"
                    hint={`탈퇴 유예 중 ${data.users.pendingDeletion}명 제외`}
                  />
                  <StatCard label="기간 내 신규 가입" value={data.users.newInPeriod} unit="명" icon="plus" tone="primary" />
                  <StatCard label="AI 호출" value={data.aiUsage.total} unit="회" icon="sparkles" tone="success" />
                  <StatCard
                    label="AI 실패"
                    value={data.aiUsage.failed}
                    unit="회"
                    icon="alertCircle"
                    tone="warning"
                    hint={`실패율 ${percentOf(data.aiUsage.failed, data.aiUsage.total)}%`}
                  />
                </section>

                <div className={styles.grid}>
                  <Card
                    title="기능별 AI 사용량"
                    description={`토큰 입력 ${data.aiUsage.promptTokens.toLocaleString("ko-KR")} · 출력 ${data.aiUsage.completionTokens.toLocaleString("ko-KR")}`}
                    padding="none"
                  >
                    {data.aiUsage.total > 0 ? (
                      <Table caption="기능별 AI 사용량">
                        <thead>
                          <tr>
                            <th scope="col">기능</th>
                            <th scope="col" className={styles.numCol}>호출</th>
                            <th scope="col" className={styles.numCol}>성공</th>
                            <th scope="col" className={styles.numCol}>실패</th>
                            <th scope="col" className={styles.numCol}>진행 중</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.aiUsage.byFeature.map((row) => (
                            <tr key={row.feature}>
                              <td>{row.label}</td>
                              <td className={`${styles.numCol} num`}>{row.total}</td>
                              <td className={`${styles.numCol} num`}>{row.succeeded}</td>
                              <td className={`${styles.numCol} num`}>{row.failed}</td>
                              <td className={`${styles.numCol} num`}>{row.pending}</td>
                            </tr>
                          ))}
                        </tbody>
                      </Table>
                    ) : (
                      <EmptyState compact icon="sparkles" message="기간 안에 AI 사용 기록이 없습니다." />
                    )}
                  </Card>

                  <Card title="날짜별 현황" description="최근 날짜가 위에 옵니다." padding="none">
                    <Table caption="날짜별 가입·AI 호출·AI 실패">
                      <thead>
                        <tr>
                          <th scope="col">날짜</th>
                          <th scope="col" className={styles.numCol}>신규 가입</th>
                          <th scope="col" className={styles.numCol}>AI 호출</th>
                          <th scope="col" className={styles.numCol}>AI 실패</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...data.daily].reverse().map((row) => (
                          <tr key={row.date}>
                            <td className="num">{formatShortDate(row.date)}</td>
                            <td className={`${styles.numCol} num`}>{row.signups}</td>
                            <td className={`${styles.numCol} num`}>{row.aiCalls}</td>
                            <td className={`${styles.numCol} num ${row.aiFailures > 0 ? styles.failed : ""}`}>
                              {row.aiFailures}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  </Card>
                </div>
              </>
            )}
          </PageState>
        )}
      </PageState>
    </div>
  );
}
