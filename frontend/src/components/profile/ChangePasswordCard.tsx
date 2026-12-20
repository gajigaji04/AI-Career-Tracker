import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

import { useChangePassword } from "../../hooks/useMe";
import Card from "../common/Card";
import PasswordInput from "../common/PasswordInput";
import Button from "../common/Button";
import styles from "./AccountCards.module.css";

// 새 비밀번호 규칙은 서버 changePasswordSchema(가입과 같은 8자 이상)와 같다.
// 비밀번호가 없는 소셜 가입 계정은 현재 비밀번호 칸이 없다 (처음 설정)
const makePasswordSchema = (hasPassword: boolean) =>
  z
    .object({
      currentPassword: hasPassword ? z.string().min(1, "현재 비밀번호를 입력해주세요.") : z.string(),
      newPassword: z.string().min(8, "새 비밀번호는 8자 이상이어야 합니다."),
      newPasswordConfirm: z.string(),
    })
    .superRefine((values, ctx) => {
      if (hasPassword && values.newPassword && values.newPassword === values.currentPassword) {
        ctx.addIssue({ code: "custom", path: ["newPassword"], message: "새 비밀번호가 현재 비밀번호와 같습니다." });
      }
      if (values.newPasswordConfirm !== values.newPassword) {
        ctx.addIssue({ code: "custom", path: ["newPasswordConfirm"], message: "새 비밀번호가 일치하지 않습니다." });
      }
    });

type PasswordFormValues = z.infer<ReturnType<typeof makePasswordSchema>>;

const EMPTY: PasswordFormValues = { currentPassword: "", newPassword: "", newPasswordConfirm: "" };

type ChangePasswordCardProps = {
  /** false 면 소셜 가입 계정: 현재 비밀번호 없이 새로 설정한다 */
  hasPassword: boolean;
};

/**
 * 비밀번호 변경·설정. 성공하면 다른 기기의 로그인은 끊기고 이 기기는 유지된다 (서버가 새 토큰 발급).
 * 설정이 끝나면 me 가 다시 조회돼 hasPassword 가 true 로 바뀌고 변경 폼으로 전환된다.
 */
export default function ChangePasswordCard({ hasPassword }: ChangePasswordCardProps) {
  const changePassword = useChangePassword();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<PasswordFormValues>({ resolver: zodResolver(makePasswordSchema(hasPassword)), defaultValues: EMPTY });

  const onSubmit = (values: PasswordFormValues) => {
    changePassword.mutate(
      hasPassword
        ? { currentPassword: values.currentPassword, newPassword: values.newPassword }
        : { newPassword: values.newPassword },
      { onSuccess: () => reset(EMPTY) },
    );
  };

  return (
    <Card
      title={hasPassword ? "비밀번호 변경" : "비밀번호 설정"}
      description={
        hasPassword
          ? "변경하면 다른 기기에서는 다시 로그인해야 합니다."
          : "소셜 로그인으로 가입한 계정입니다. 비밀번호를 설정하면 이메일·비밀번호로도 로그인할 수 있습니다."
      }
    >
      <form noValidate className={styles.form} onSubmit={(e) => void handleSubmit(onSubmit)(e)}>
        {hasPassword && (
          <PasswordInput
            label="현재 비밀번호"
            autoComplete="current-password"
            error={errors.currentPassword?.message}
            {...register("currentPassword")}
          />
        )}
        <div className={styles.row}>
          <PasswordInput
            label="새 비밀번호"
            autoComplete="new-password"
            placeholder="8자 이상"
            error={errors.newPassword?.message}
            {...register("newPassword")}
          />
          <PasswordInput
            label="새 비밀번호 확인"
            autoComplete="new-password"
            error={errors.newPasswordConfirm?.message}
            {...register("newPasswordConfirm")}
          />
        </div>
        <div className={styles.actions}>
          <Button type="submit" loading={changePassword.isPending}>
            {hasPassword ? "비밀번호 변경" : "비밀번호 설정"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
