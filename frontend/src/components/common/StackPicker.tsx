import { useState } from "react";

import { STACK_OPTIONS } from "../../constants/profile";
import Icon from "./Icon";
import Input from "./Input";
import styles from "./StackPicker.module.css";

type StackPickerProps = {
  value: string[];
  onChange: (next: string[]) => void;
  label?: string;
  /** 최대 선택 개수. 넘으면 더 고를 수 없다 */
  max?: number;
};

/** 관심 기술 스택 선택 (검색 + 칩 토글). 회원가입·프로필 수정 화면에서 사용 */
export default function StackPicker({ value, onChange, label = "관심 기술 스택", max }: StackPickerProps) {
  const [filter, setFilter] = useState("");

  // 목록에 없는 스택(이전에 저장된 값)도 선택 해제할 수 있도록 선택 목록에는 그대로 보여 준다
  const visibleOptions = filter
    ? STACK_OPTIONS.filter((s) => s.toLowerCase().includes(filter.toLowerCase()))
    : STACK_OPTIONS;
  const isFull = max !== undefined && value.length >= max;

  const toggle = (stack: string) => {
    if (value.includes(stack)) {
      onChange(value.filter((s) => s !== stack));
    } else if (!isFull) {
      onChange([...value, stack]);
    }
  };

  return (
    <div className={styles.field}>
      <Input
        label={label}
        icon="search"
        placeholder="기술 스택 검색 (예: react)"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        hint={max !== undefined ? `최대 ${max}개까지 선택할 수 있습니다.` : undefined}
      />

      {value.length > 0 && (
        <div className={styles.selected}>
          <span className={`${styles.selectedCount} num`}>{value.length}개 선택</span>
          <ul className={styles.selectedList}>
            {value.map((stack) => (
              <li key={stack}>
                <button
                  type="button"
                  className={styles.selectedChip}
                  onClick={() => toggle(stack)}
                  aria-label={`${stack} 선택 해제`}
                >
                  {stack}
                  <Icon name="close" size={12} strokeWidth={2.25} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className={styles.chipGroup}>
        {visibleOptions.map((stack) => {
          const active = value.includes(stack);
          return (
            <button
              key={stack}
              type="button"
              onClick={() => toggle(stack)}
              aria-pressed={active}
              disabled={!active && isFull}
              className={`${styles.chip} ${active ? styles.chipActive : ""}`}
            >
              {active && <Icon name="check" size={12} strokeWidth={2.5} />}
              {stack}
            </button>
          );
        })}
        {visibleOptions.length === 0 && <span className={styles.noResults}>검색 결과가 없습니다.</span>}
      </div>
    </div>
  );
}
