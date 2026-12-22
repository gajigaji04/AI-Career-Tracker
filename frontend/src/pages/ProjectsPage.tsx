import { useMemo, useState } from "react";
import {
  useProjectList,
  useProjectTechStacks,
  useCreateProject,
  useUpdateProject,
  useDeleteProject,
} from "../hooks/useProject";
import { flattenPages } from "../hooks/useCursorList";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import ProjectForm from "../components/projects/ProjectForm";
import ProjectCard from "../components/projects/ProjectCard";
import GithubImportModal from "../components/projects/GithubImportModal";
import Modal from "../components/common/Modal";
import Button from "../components/common/Button";
import Card from "../components/common/Card";
import ConfirmDialog from "../components/common/ConfirmDialog";
import EmptyState from "../components/common/EmptyState";
import Input from "../components/common/Input";
import LoadMore from "../components/common/LoadMore";
import PageHeader from "../components/common/PageHeader";
import PageState from "../components/common/PageState";
import Select from "../components/common/Select";
import styles from "./ProjectsPage.module.css";
import type { Project } from "../api/project";

export default function ProjectsPage() {
  const [search, setSearch] = useState("");
  const [techStack, setTechStack] = useState("");
  const q = useDebouncedValue(search.trim());

  const filters = useMemo(() => ({ ...(q ? { q } : {}), ...(techStack ? { techStack } : {}) }), [q, techStack]);
  const list = useProjectList(filters);
  const techStacks = useProjectTechStacks();
  const createProject = useCreateProject();
  const updateProject = useUpdateProject();
  const deleteProject = useDeleteProject();

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isGithubOpen, setIsGithubOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [deletingProject, setDeletingProject] = useState<Project | null>(null);

  const projects: Project[] = useMemo(() => flattenPages(list.data), [list.data]);
  const isFiltering = q !== "" || techStack !== "";
  const hasAnyProject = projects.length > 0 || isFiltering || search !== "";

  const techStackOptions = (techStacks.data?.data ?? []).map((stack) => ({ value: stack, label: stack }));

  const resetFilters = () => {
    setSearch("");
    setTechStack("");
  };

  return (
    <div className={styles.page}>
      <PageHeader
        title="프로젝트"
        description="진행한 프로젝트와 기술 스택을 정리하면 AI 도우미가 자소서·면접 준비에 활용합니다."
        actions={
          <>
            <Button variant="secondary" icon="github" onClick={() => setIsGithubOpen(true)}>
              GitHub에서 가져오기
            </Button>
            <Button icon="plus" onClick={() => setIsAddOpen(true)}>
              프로젝트 추가
            </Button>
          </>
        }
      />

      <PageState
        isLoading={list.isLoading}
        isError={list.isError && !list.isFetchNextPageError}
        onRetry={() => void list.refetch()}
      >
        {!hasAnyProject ? (
          <Card>
            <EmptyState
              icon="folder"
              title="아직 프로젝트가 없습니다"
              message="진행한 프로젝트를 추가해 포트폴리오를 정리하세요."
              action={
                <Button icon="plus" onClick={() => setIsAddOpen(true)}>
                  첫 프로젝트 추가
                </Button>
              }
            />
          </Card>
        ) : (
          <>
            <div className={styles.toolbar}>
              <div className={styles.search}>
                <Input
                  type="search"
                  icon="search"
                  placeholder="제목, 설명 검색"
                  aria-label="프로젝트 검색"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <div className={styles.toolbarRight}>
                <span className={`${styles.resultCount} num`} aria-live="polite">
                  {projects.length}개{list.hasNextPage ? " 이상" : ""}
                </span>
                <div className={styles.stackFilter}>
                  <Select
                    aria-label="기술 스택 필터"
                    placeholder="전체 기술 스택"
                    options={techStackOptions}
                    value={techStack}
                    onChange={(e) => setTechStack(e.target.value)}
                  />
                </div>
              </div>
            </div>

            {projects.length === 0 ? (
              <Card>
                <EmptyState
                  compact
                  icon="search"
                  title="조건에 맞는 프로젝트가 없습니다"
                  message="검색어나 기술 스택을 바꿔보세요."
                  action={
                    <Button variant="secondary" size="sm" onClick={resetFilters}>
                      필터 초기화
                    </Button>
                  }
                />
              </Card>
            ) : (
              <div className={styles.grid}>
                {projects.map((project) => (
                  <ProjectCard
                    key={project.id}
                    project={project}
                    onEdit={setEditingProject}
                    onDelete={(id) => setDeletingProject(projects.find((p) => p.id === id) ?? null)}
                  />
                ))}
              </div>
            )}

            <LoadMore
              hasNextPage={list.hasNextPage}
              isFetchingNextPage={list.isFetchingNextPage}
              isError={list.isFetchNextPageError}
              onLoadMore={() => void list.fetchNextPage()}
            />
          </>
        )}
      </PageState>

      <Modal
        isOpen={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        title="프로젝트 추가"
      >
        <ProjectForm
          onSubmit={(formData) => {
            createProject.mutate(formData, {
              onSuccess: () => setIsAddOpen(false),
            });
          }}
          onCancel={() => setIsAddOpen(false)}
        />
      </Modal>

      <ConfirmDialog
        isOpen={!!deletingProject}
        title="프로젝트 삭제"
        message={
          deletingProject && (
            <>
              <strong>{deletingProject.title}</strong> 프로젝트를 삭제할까요?
            </>
          )
        }
        loading={deleteProject.isPending}
        onClose={() => setDeletingProject(null)}
        onConfirm={() => {
          if (!deletingProject) return;
          deleteProject.mutate(deletingProject.id, { onSettled: () => setDeletingProject(null) });
        }}
      />

      <Modal
        isOpen={!!editingProject}
        onClose={() => setEditingProject(null)}
        title="프로젝트 수정"
      >
        {editingProject && (
          <ProjectForm
            initialData={{
              title: editingProject.title,
              description: editingProject.description,
              techStack: editingProject.techStack.join(", "),
              // 서버는 빈 URL 을 null 로 준다. 입력란 값은 null 이 될 수 없으므로 빈 문자열로 바꾼다
              githubUrl: editingProject.githubUrl ?? "",
              deployUrl: editingProject.deployUrl ?? "",
            }}
            onSubmit={(formData) => {
              updateProject.mutate(
                {
                  id: editingProject.id,
                  data: formData,
                },
                {
                  onSuccess: () => setEditingProject(null),
                },
              );
            }}
            onCancel={() => setEditingProject(null)}
          />
        )}
      </Modal>

      <GithubImportModal isOpen={isGithubOpen} onClose={() => setIsGithubOpen(false)} />
    </div>
  );
}
