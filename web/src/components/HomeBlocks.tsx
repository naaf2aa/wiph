/* eslint-disable @next/next/no-img-element -- 블록의 작은 사진: 이미 웹용으로 바꾼 사진을 그대로 쓴다 */
import Link from "next/link";
import { getSite } from "@/lib/brand";
import { resolveBlocks, type Block, type ResolvedBlock } from "@/lib/home";
import { About } from "./ListPage";
import { getT } from "@/i18n/server";

/* 첫 화면 블록(관리 > 첫 화면). 넓은 화면은 두 칸 격자(절반 블록은 한 칸, 전체 블록은 두 칸), 휴대폰은 한 줄.
   템플릿 스킨에서도 이 화면이 {% content %} 자리에 들어간다(.hb-* 클래스로 꾸민다). */
export async function HomeBlocks({ blocks }: { blocks: Block[] }) {
  const [list, sv] = await Promise.all([resolveBlocks(blocks), getSite()]);
  return (
    <div className="hb">
      <h1 className="hb-title">{sv.description || sv.name}</h1>
      <div className="hb-grid">
        {list.map((b) => <BlockView key={b.id} b={b} />)}
      </div>
    </div>
  );
}

async function BlockView({ b }: { b: ResolvedBlock }) {
  const t = await getT("public");
  const photo = b.view === "photo" && b.items.some((x) => x.img);
  return (
    <section className={`hb-block hb-${b.type} hb-${b.width}`} aria-labelledby={`hb-${b.id}`}>
      <header className="hb-head">
        <h2 id={`hb-${b.id}`}>{b.name}</h2>
        {b.more && <Link className="hb-more" href={b.more.url}>{b.more.label}</Link>}
      </header>
      {b.type === "about" ? <About /> : !b.items.length ? <p className="hb-empty">{b.type === "qna" ? t("homeBlocks.noQuestionsWaitingFor") : t("postList.noPostsYet")}</p> : photo ? (
        <ul className="hb-photos">
          {b.items.map((x) => (
            <li key={x.url}><Link href={x.url}>
              <span className="hb-ph">{x.img ? <img src={x.img.src} width={x.img.width} height={x.img.height} alt="" loading="lazy" decoding="async" /> : null}</span>
              <b>{x.title}</b><span className="hb-meta">{x.meta ? `${x.meta} · ` : ""}{x.date}</span>
            </Link></li>
          ))}
        </ul>
      ) : (
        <ul className="hb-list">
          {b.items.map((x) => (
            <li key={x.url}><Link href={x.url}>
              {b.type === "notice" && <span className="pin-tag">{t("boardList.notice")}</span>}
              <span className="hb-t">{x.title}{!!x.count && <span className="cc"> [{x.count}]</span>}{x.badge && <span className={x.badge === t("boardList.solved") ? "solved-flag" : "hb-badge"}>{x.badge}</span>}</span>
              <span className="hb-meta">{x.meta ? <span className="hb-who">{x.meta}</span> : null}<time dateTime={x.iso}>{x.date}</time></span>
            </Link></li>
          ))}
        </ul>
      )}
    </section>
  );
}
