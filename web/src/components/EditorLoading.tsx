"use client";

import { useT } from "@/i18n/client";

/** 편집기(dynamic import)를 불러오는 동안 보이는 자리 */
export function EditorLoading() {
  const t = useT("public");
  return <div className="rich rich-loading">{t("editor.loading")}</div>;
}
