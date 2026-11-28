/* 게시판 종류(관리 > 게시판의 "종류" 칸) ↔ 저장 값(view, needPhoto, qna) */
export type BoardKind = "list" | "gallery" | "gallery-photo" | "qna";
/** 이름은 사전 admin boardKind.<종류> */
export const BOARD_KINDS: BoardKind[] = ["list", "gallery", "gallery-photo", "qna"];
export const kindOf = (b: { view?: string; needPhoto?: boolean; qna?: boolean }): BoardKind => (b.qna ? "qna" : b.view === "gallery" ? (b.needPhoto ? "gallery-photo" : "gallery") : "list");
export const kindFields = (k: string) => ({ view: (k === "gallery" || k === "gallery-photo" ? "gallery" : "list") as "list" | "gallery", needPhoto: k === "gallery-photo", qna: k === "qna" });
