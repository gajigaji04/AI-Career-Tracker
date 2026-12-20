import { forwardRef, useId } from "react";
import type { ReactNode, TextareaHTMLAttributes } from "react";
import fieldStyles from "./Input.module.css";
import styles from "./Textarea.module.css";

type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label?: string;
  /** 라벨 옆 보조 표시 (예: "선택") */
  labelHint?: string;
  error?: string;
  hint?: ReactNode;
};

/** 여러 줄 입력. 라벨·오류·도움말 배치는 Input 과 같다 */
const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ label, labelHint, error, hint, id, className, rows = 8, ...rest }, ref) => {
    const autoId = useId();
    const textareaId = id ?? autoId;
    const messageId = `${textareaId}-message`;
    const message = error ?? hint;

    return (
      <div className={fieldStyles.field}>
        {label && (
          <label className={fieldStyles.label} htmlFor={textareaId}>
            {label}
            {labelHint && <span className={fieldStyles.labelHint}>{labelHint}</span>}
          </label>
        )}
        <textarea
          ref={ref}
          id={textareaId}
          rows={rows}
          className={[styles.textarea, className ?? ""].filter(Boolean).join(" ")}
          aria-invalid={error ? true : undefined}
          aria-describedby={message ? messageId : undefined}
          {...rest}
        />
        {message && (
          <p id={messageId} className={error ? fieldStyles.error : fieldStyles.hint}>
            {message}
          </p>
        )}
      </div>
    );
  },
);

Textarea.displayName = "Textarea";

export default Textarea;
