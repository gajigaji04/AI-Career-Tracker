import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { PublicJobFilters, PublicJobListItem } from "../api/publicJob";
import Badge from "../components/common/Badge";
import Button from "../components/common/Button";
import Card from "../components/common/Card";
import EmptyState from "../components/common/EmptyState";
import Input from "../components/common/Input";
import LoadMore from "../components/common/LoadMore";
import PageHeader from "../components/common/PageHeader";
import PageState from "../components/common/PageState";
import Select from "../components/common/Select";
import { CAREER_LABEL, EMPLOYMENT_LABEL, PUBLIC_JOB_STACK_FILTERS, careerText, deadlineLabel, isCareer, isEmploymentType } from "../constants/publicJob";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import { flattenPages } from "../hooks/useCursorList";
import { usePublicJobList } from "../hooks/usePublicJobs";
import styles from "./PublicJobsPage.module.css";

const EMPLOYMENT_OPTIONS = [
  { value: "", label: "전체 고용 형태" },
  ...Object.entries(EMPLOYMENT_LABEL).map(([value, label]) => ({ value, label })),
];

const CAREER_OPTIONS = [
  { value: "", label: "전체 경력" },
  ...Object.entries(CAREER_LABEL).map(([value, label]) => ({ value, label })),
];

/** URL 쿼리 → 필터. 알 수 없는 값은 버린다 */
const parseFilters = (params: URLSearchParams): PublicJobFilters => {
  const employmentType = params.get("employmentType");
  const career = params.get("career");
  const stack = params
    .getAll("stack")
    .map((value) => value.trim())
    .filter((value) => value.length > 0);

  return {
    q: params.get("q")?.trim() || undefined,
    region: params.get("region")?.trim() || undefined,
    employmentType: isEmploymentType(employmentType) ? employmentType : undefined,
    career: isCareer(career) ? career : undefined,
    stack: stack.length > 0 ? stack : undefined,
    closed: params.get("closed") === "1",
    deadlineSoon: params.get("deadlineSoon") === "1",
  };
};

const hasActiveFilter = (filters: PublicJobFilters) =>
  Boolean(
    filters.q ||
      filters.region ||
      filters.employmentType ||
      filters.career ||
      filters.stack ||
      filters.closed ||
      filters.deadlineSoon,
  );

export default function PublicJobsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => parseFilters(searchParams), [searchParams]);

  // 키워드·지역은 입력이 멈춘 뒤(300ms) URL 에 반영한다. 입력 중에도 입력칸은 바로 바뀐다
  const [keywordDraft, setKeywordDraft] = useState(() => searchParams.get("q") ?? "");
  const [regionDraft, setRegionDraft] = useState(() => searchParams.get("region") ?? "");
  const debouncedKeyword = useDebouncedValue(keywordDraft);
  const debouncedRegion = useDebouncedValue(regionDraft);

  useEffect(() => {
    const currentKeyword = searchParams.get("q") ?? "";
    const currentRegion = searchParams.get("region") ?? "";
    if (currentKeyword === debouncedKeyword && currentRegion === debouncedRegion) return;

    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (debouncedKeyword) next.set("q", debouncedKeyword);
        else next.delete("q");
        if (debouncedRegion) next.set("region", debouncedRegion);
        else next.delete("region");
        return next;
      },
      { replace: true },
    );
  }, [debouncedKeyword, debouncedRegion, searchParams, setSearchParams]);

  const list = usePublicJobList(filters);
  const items = flattenPages(list.data);
  const filtered = hasActiveFilter(filters);

  const setParam = (key: string, value: string) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );

  const setFlag = (key: string, on: boolean) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (on) next.set(key, "1");
        else next.delete(key);
        return next;
      },
      { replace: true },
    );

  const toggleStack = (stack: string) =>
    setSearchParams(
      (prev) => {
        const current = prev.getAll("stack");
        const values = current.includes(stack) ? current.filter((value) => value !== stack) : [...current, stack];
        const next = new URLSearchParams(prev);
        next.delete("stack");
        values.forEach((value) => next.append("stack", value));
        return next;
      },
      { replace: true },
    );

  const resetFilters = () => {
    setKeywordDraft("");
    setRegionDraft("");
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  return (
    <div className={styles.page}>
      <PageHeader
        title="채용 공고"
        description="회사명·직무·본문 키워드로 찾고, 지역·고용 형태·경력·기술 스택으로 좁힐 수 있습니다. 샘플 데이터는 가상의 회사입니다."
      />

      <Card padding="md">
        <div className={styles.toolbar}>
          <div className={styles.row}>
            <Input
              aria-label="공고 키워드 검색"
              placeholder="회사명, 직무, 본문 키워드"
              icon="search"
              value={keywordDraft}
              onChange={(event) => setKeywordDraft(event.target.value)}
            />
            <Input
              aria-label="지역 (정확히 일치)"
              placeholder="지역 (예: 서울 강남구)"
              value={regionDraft}
              onChange={(event) => setRegionDraft(event.target.value)}
            />
          </div>

          <div className={`${styles.row} ${styles.rowEven}`}>
            <Select
              aria-label="고용 형태"
              options={EMPLOYMENT_OPTIONS}
              value={filters.employmentType ?? ""}
              onChange={(event) => setParam("employmentType", event.target.value)}
            />
            <Select
              aria-label="경력"
              options={CAREER_OPTIONS}
              value={filters.career ?? ""}
              onChange={(event) => setParam("career", event.target.value)}
            />
          </div>

          <div className={styles.stackRow} role="group" aria-label="기술 스택">
            {PUBLIC_JOB_STACK_FILTERS.map((stack) => {
              const pressed = filters.stack?.includes(stack) ?? false;
              return (
                <button
                  key={stack}
                  type="button"
                  aria-pressed={pressed}
                  className={`${styles.chip} ${pressed ? styles.chipOn : ""}`}
                  onClick={() => toggleStack(stack)}
                >
                  {stack}
                </button>
              );
            })}
          </div>

          <div className={styles.footerRow}>
            <div className={styles.checks}>
              <label className={styles.check}>
                <input type="checkbox" checked={filters.closed ?? false} onChange={(e) => setFlag("closed", e.target.checked)} />
                마감된 공고 포함
              </label>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={filters.deadlineSoon ?? false}
                  onChange={(e) => setFlag("deadlineSoon", e.target.checked)}
                />
                7일 안에 마감
              </label>
            </div>
            {filtered && (
              <Button variant="ghost" size="sm" icon="refresh" onClick={resetFilters}>
                필터 초기화
              </Button>
            )}
          </div>
        </div>
      </Card>

      <PageState
        isLoading={list.isLoading}
        isError={list.isError && !list.isFetchNextPageError}
        onRetry={() => void list.refetch()}
      >
        {items.length === 0 ? (
          <Card>
            {filtered ? (
              <EmptyState
                icon="search"
                title="조건에 맞는 공고가 없습니다"
                message="검색어나 필터를 바꿔 보세요."
                action={
                  <Button variant="secondary" size="sm" onClick={resetFilters}>
                    필터 초기화
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon="briefcase"
                title="아직 등록된 공개 공고가 없습니다"
                message="공고 데이터가 준비되면 이곳에 표시됩니다."
              />
            )}
          </Card>
        ) : (
          <>
            <p className={styles.count}>
              <span className="num">{items.length}</span>건 표시 중
            </p>
            <ul className={styles.list}>
              {items.map((job) => (
                <li key={job.id}>
                  <JobRow job={job} />
                </li>
              ))}
            </ul>
            <LoadMore
              hasNextPage={list.hasNextPage}
              isFetchingNextPage={list.isFetchingNextPage}
              isError={list.isFetchNextPageError}
              onLoadMore={() => void list.fetchNextPage()}
            />
          </>
        )}
      </PageState>
    </div>
  );
}

function JobRow({ job }: { job: PublicJobListItem }) {
  const deadline = deadlineLabel(job.deadlineAt);
  const meta = [
    job.region,
    job.employmentType ? EMPLOYMENT_LABEL[job.employmentType] : null,
    careerText(job.careerMin, job.careerMax),
  ].filter(Boolean);

  return (
    <Link to={`/jobs/${job.id}`} className={styles.item}>
      <div className={styles.itemMain}>
        <p className={styles.itemCompany}>
          {job.companyName}
          {job.source === "SAMPLE" && <span className={styles.sampleTag}>샘플</span>}
        </p>
        <p className={styles.itemTitle}>{job.position}</p>
        <p className={styles.itemMeta}>{meta.join(" · ")}</p>
        {job.techStacks.length > 0 && (
          <div className={styles.stacks}>
            {job.techStacks.slice(0, 6).map((stack) => (
              <span key={stack} className={styles.stack}>
                {stack}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className={styles.itemSide}>
        <Badge tone={deadline === "마감" ? "neutral" : "primary"}>{deadline}</Badge>
      </div>
    </Link>
  );
}
