"use client";

import { useState } from "react";
import { useT } from "@/i18n/client";

export function CopyFeed({ url }: { url: string }) {
  const t = useT("public");
  const [done, setDone] = useState("");
  return (
    <button type="button" className="btn quiet" onClick={() => navigator.clipboard?.writeText(url).then(() => setDone(t("copyFeed.copied")), () => setDone(t("copyFeed.pleaseSelectTheAddress")))}>
      {done || t("copyFeed.copyAddress")}
    </button>
  );
}
