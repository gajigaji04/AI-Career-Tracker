import { Link } from "react-router-dom";
import { useGithubRepos, useImportGithubRepo } from "../../hooks/useGithub";
import { getErrorMessage } from "../../api/queryClient";
import { formatDateLabel, toDateKey } from "../../utils/date";
import Modal from "../common/Modal";
import Badge from "../common/Badge";
import Button from "../common/Button";
import EmptyState from "../common/EmptyState";
import Icon from "../common/Icon";
import PageState from "../common/PageState";
import styles from "./GithubImportModal.module.css";

type GithubImportModalProps = {
  isOpen: boolean;
  onClose: () => void;
};

/**
 * GitHub 저장소 가져오기 창. 프로필에 연결된 GitHub 계정의 공개 저장소를 보여 주고,
 * 고른 저장소를 프로젝트로 만든다 (제목·설명·GitHub 주소·배포 주소·언어/토픽 기술 스택).
 */
export default function GithubImportModal({ isOpen, onClose }: GithubImportModalProps) {
  const reposQuery = useGithubRepos(isOpen);
  const importRepo = useImportGithubRepo();
  const data = reposQuery.data?.data;
  const pendingRepoId = importRepo.isPending ? importRepo.variables : null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="GitHub에서 가져오기">
      <PageState
        isLoading={reposQuery.isLoading}
        isError={reposQuery.isError}
        errorMessage={getErrorMessage(reposQuery.error, "GitHub 저장소를 불러오지 못했습니다.")}
        onRetry={() => void reposQuery.refetch()}
      >
        {data && !data.connected && (
          <EmptyState
            compact
            icon="github"
            title="GitHub 계정이 연결되어 있지 않습니다"
            message="프로필의 소셜 로그인에서 GitHub 을 연결하면 공개 저장소를 가져올 수 있습니다."
            action={
              <Link to="/app/profile" className={styles.link} onClick={onClose}>
                프로필로 이동
              </Link>
            }
          />
        )}

        {data?.connected && data.repos.length === 0 && (
          <EmptyState
            compact
            icon="github"
            title="가져올 공개 저장소가 없습니다"
            message={`${data.login} 계정에 공개 저장소가 없습니다. 비공개 저장소는 가져올 수 없습니다.`}
          />
        )}

        {data?.connected && data.repos.length > 0 && (
          <>
            <p className={styles.note}>
              <span className="num">{data.login}</span> 계정의 공개 저장소 <span className="num">{data.repos.length}</span>개
              (최근 업데이트순). 비공개 저장소는 보이지 않습니다.
            </p>
            <ul className={styles.list}>
              {data.repos.map((repo) => {
                const imported = repo.importedProjectId !== null;
                return (
                  <li key={repo.id} className={styles.item}>
                    <div className={styles.info}>
                      <div className={styles.titleRow}>
                        <a className={styles.repoName} href={repo.htmlUrl} target="_blank" rel="noopener noreferrer">
                          {repo.name}
                          <span className="sr-only"> (GitHub, 새 창)</span>
                        </a>
                        {repo.fork && (
                          <Badge tone="neutral" dot={false}>
                            포크
                          </Badge>
                        )}
                        {repo.archived && (
                          <Badge tone="warning" dot={false}>
                            보관됨
                          </Badge>
                        )}
                      </div>
                      {repo.description && <p className={styles.description}>{repo.description}</p>}
                      <p className={styles.meta}>
                        {repo.language && <span>{repo.language}</span>}
                        <span className="num">★ {repo.stars}</span>
                        <span className="num">{formatDateLabel(toDateKey(repo.updatedAt))} 업데이트</span>
                      </p>
                    </div>
                    {imported ? (
                      <Badge tone="success">가져옴</Badge>
                    ) : (
                      <Button
                        size="sm"
                        variant="secondary"
                        icon="download"
                        loading={pendingRepoId === repo.id}
                        disabled={importRepo.isPending && pendingRepoId !== repo.id}
                        aria-label={`${repo.name} 가져오기`}
                        onClick={() => importRepo.mutate(repo.id)}
                      >
                        가져오기
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </PageState>
      <p className={styles.footnote}>
        <Icon name="info" size={14} />
        가져온 프로젝트는 프로젝트 목록에서 자유롭게 수정할 수 있습니다.
      </p>
    </Modal>
  );
}
