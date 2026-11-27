"use client";

import { useState } from "react";

export function CopyFeed({ url }: { url: string }) {
  const [done, setDone] = useState("");
  return (
    <button type="button" className="btn quiet" onClick={() => navigator.clipboard?.writeText(url).then(() => setDone("복사했어요"), () => setDone("주소를 직접 선택해 주세요"))}>
      {done || "주소 복사"}
    </button>
  );
}
