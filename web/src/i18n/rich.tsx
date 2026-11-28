import { Fragment, type ReactNode } from "react";

/** 문구 속 {이름} 자리에 React 요소를 끼운다(서버·브라우저 공용).
    rich(t("notif.what.comment"), { from: <b>{nick}</b> }) — t()는 받지 않은 자리를 {from} 그대로 남긴다 */
export function rich(text: string, nodes: Record<string, ReactNode>): ReactNode {
  const parts = text.split(/\{(\w+)\}/);
  return parts.map((p, i) => (i % 2 ? <Fragment key={i}>{p in nodes ? nodes[p] : `{${p}}`}</Fragment> : p));
}
