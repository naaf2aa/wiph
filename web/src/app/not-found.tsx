import Link from "next/link";

export default function NotFound() {
  return (
    <div className="not-found">
      <h1>찾는 화면이 없어요</h1>
      <p className="hint" style={{ margin: 0 }}>주소가 바뀌었거나 지워진 글일 수 있어요.</p>
      <Link className="btn" href="/">최신 글로 가기</Link>
    </div>
  );
}
