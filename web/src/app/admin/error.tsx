"use client";

// 관리 화면에서 오류가 나면 빈 화면 대신 안내와 다시 시도 버튼을 보여 준다.
export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="not-found">
      <h1>화면을 불러오지 못했어요</h1>
      <p className="hint" style={{ margin: 0 }}>잠시 뒤 다시 시도해 주세요. 계속되면 이 번호를 알려 주세요: {error.digest ?? "없음"}</p>
      <button type="button" className="btn" onClick={reset}>다시 시도</button>
    </div>
  );
}
