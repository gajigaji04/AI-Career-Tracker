import { useState } from "react";

import { exportMyData } from "../../api/auth";
import { getErrorMessage } from "../../api/queryClient";
import { useToast } from "../common/Toast";
import Button from "../common/Button";
import Card from "../common/Card";
import styles from "./AccountCards.module.css";

/** 받은 파일을 브라우저 다운로드로 저장한다 */
const saveFile = (blob: Blob, fileName: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};

/** 내 데이터 내보내기 (D1). 본인 데이터 전체를 JSON 파일로 받는다. 이력서 원본 파일은 이력서 화면에서 받는다 */
export default function DataExportCard() {
  const { showToast } = useToast();
  const [isExporting, setIsExporting] = useState(false);

  const handleExport = async () => {
    setIsExporting(true);
    try {
      const { blob, fileName } = await exportMyData();
      saveFile(blob, fileName);
      showToast("내 데이터를 내려받았습니다.");
    } catch (error) {
      showToast(getErrorMessage(error, "데이터를 내려받지 못했습니다. 잠시 후 다시 시도해주세요."), "error");
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <Card
      title="내 데이터 내보내기"
      description="프로필·학습·프로젝트·지원 내역·AI 결과·모의 면접 기록을 JSON 파일 하나로 내려받습니다."
    >
      <div className={styles.actions}>
        <Button variant="secondary" icon="download" loading={isExporting} onClick={() => void handleExport()}>
          JSON 내려받기
        </Button>
      </div>
      <p className={styles.note}>비밀번호와 이력서 원본 파일은 포함되지 않습니다. 이력서 파일은 이력서 화면에서 받을 수 있습니다.</p>
    </Card>
  );
}
