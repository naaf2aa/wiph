/* 게시판 종류(관리 > 게시판의 "종류" 칸) ↔ 저장 값(view, needPhoto, qna) */
export type BoardKind = "list" | "gallery" | "gallery-photo" | "qna";
export const BOARD_KINDS: [BoardKind, string][] = [["list", "목록"], ["gallery", "갤러리"], ["gallery-photo", "갤러리(사진 필수)"], ["qna", "질문(답변 채택)"]];
export const kindOf = (b: { view?: string; needPhoto?: boolean; qna?: boolean }): BoardKind => (b.qna ? "qna" : b.view === "gallery" ? (b.needPhoto ? "gallery-photo" : "gallery") : "list");
export const kindFields = (k: string) => ({ view: (k === "gallery" || k === "gallery-photo" ? "gallery" : "list") as "list" | "gallery", needPhoto: k === "gallery-photo", qna: k === "qna" });
