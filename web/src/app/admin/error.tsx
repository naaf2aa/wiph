"use client";

import { useT } from "@/i18n/client";

// 관리 화면에서 오류가 나면 빈 화면 대신 안내와 다시 시도 버튼을 보여 준다.
export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useT("admin");
  return (
    <div className="not-found">
      <h1>{t("adminError.couldntLoadTheScreen")}</h1>
      <p className="hint" style={{ margin: 0 }}>{t("adminError.pleaseTryAgainShortly")} {error.digest ?? t("adminError.none")}</p>
      <button type="button" className="btn" onClick={reset}>{t("adminError.tryAgain")}</button>
    </div>
  );
}
