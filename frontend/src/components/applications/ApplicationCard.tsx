import { useId, useState } from "react";
import { Link } from "react-router-dom";
import Button from "../common/Button";
import Icon from "../common/Icon";
import { APPLICATION_STATUSES, APPLICATION_STATUS_LABEL, formatDate } from "../../constants/application";
import type { Application, ApplicationStatus } from "../../api/application";
import styles from "./ApplicationCard.module.css";

type ApplicationCardProps = {
  application: Application;
  onEdit: (application: Application) => void;
  onDelete: (id: string) => void;
  /** 단계 이동 (카드 메뉴 · 드래그앤드롭 공통). 키보드 사용자는 메뉴로 같은 동작을 한다 */
  onMove: (application: Application, status: ApplicationStatus) => void;
};

/** 칸반 보기의 지원 카드. 단계는 열이 나타내므로 배지를 따로 두지 않는다. */
export default function ApplicationCard({ application, onEdit, onDelete, onMove }: ApplicationCardProps) {
  const label = `${application.companyName} ${application.position}`;
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuId = useId();
  const otherStatuses = APPLICATION_STATUSES.filter((status) => status !== application.status);

  return (
    <article
      className={styles.card}
      draggable
      onDragStart={(event) => {
        event.dataTransfer.setData("text/plain", application.id);
        event.dataTransfer.effectAllowed = "move";
      }}
    >
      <div className={styles.body}>
        <h3 className={styles.company}>
          <Link to={`/app/applications/${application.id}`} className={styles.detailLink}>
            {application.companyName}
          </Link>
        </h3>
        <p className={styles.position}>{application.position}</p>
        {application.memo && <p className={styles.memo}>{application.memo}</p>}
      </div>
      {isMenuOpen && (
        <ul id={menuId} className={styles.moveMenu} aria-label={`${label} 단계 이동`}>
          {otherStatuses.map((status) => (
            <li key={status}>
              <button
                type="button"
                className={styles.moveItem}
                aria-label={`${label} ${APPLICATION_STATUS_LABEL[status]} 단계로 이동`}
                onClick={() => {
                  setIsMenuOpen(false);
                  onMove(application, status);
                }}
              >
                {APPLICATION_STATUS_LABEL[status]} 단계로 이동
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className={styles.footer}>
        <span className={`${styles.date} num`}>
          <Icon name="calendar" size={13} />
          {formatDate(application.appliedAt ?? application.createdAt)}
        </span>
        <div className={styles.actions}>
          <Button
            variant="ghost"
            size="sm"
            icon="chevronRight"
            aria-label={`${label} 단계 이동`}
            aria-expanded={isMenuOpen}
            aria-controls={menuId}
            title="단계 이동"
            onClick={() => setIsMenuOpen((open) => !open)}
          />
          <Button
            variant="ghost"
            size="sm"
            icon="edit"
            aria-label={`${label} 수정`}
            title="수정"
            onClick={() => onEdit(application)}
          />
          <Button
            variant="ghost"
            size="sm"
            icon="trash"
            aria-label={`${label} 삭제`}
            title="삭제"
            className={styles.deleteBtn}
            onClick={() => onDelete(application.id)}
          />
        </div>
      </div>
    </article>
  );
}
