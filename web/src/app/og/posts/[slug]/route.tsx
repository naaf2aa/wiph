import { readFile } from "node:fs/promises";
import { ImageResponse } from "next/og";
import { SITE_URL } from "@/lib/aws";
import { getCategories, getPost } from "@/lib/db";
import { photoSrc } from "@/lib/media";
import { getSite } from "@/lib/brand";
import { isSiteSkin, siteSkin } from "@/skins";
import { fmtYmd } from "@/lib/zone";
import { getZone } from "@/lib/zone-server";
import { getT } from "@/i18n/server";

// 카카오톡·SNS 공유 미리보기(1200×630). 사진 글은 표지 위에 제목을 올린다.
// 그 밖의 글: 흰 바탕에 사이트 이름과 함께(사이트 전용 스킨은 자기 모양을 쓸 수 있다).
let font: Promise<Buffer> | null = null;
const loadFont = () => (font ??= readFile(new URL("../../../../fonts/og-bold.otf", import.meta.url)));

export async function GET(_req: Request, ctx: RouteContext<"/og/posts/[slug]">) {
  const t = await getT("public");
  const z = await getZone();
  const { slug } = await ctx.params;
  const [p, cats] = await Promise.all([getPost(slug), getCategories()]);
  if (!p) return new Response(t("ogPostsSlug.noSuchPost"), { status: 404 });
  const cat = cats.find((c) => c.id === p.category);
  const root = cat?.parent ? cats.find((c) => c.id === cat.parent) : cat;
  const photoStyle = !!p.cover && (root?.view ?? "list") === "gallery";
  // 배경 사진은 직접 받아 data URI로 넘긴다(이미지 도구가 주소를 직접 받지 않게)
  let bg: string | null = null;
  if (photoStyle && p.cover) {
    const url = `${SITE_URL}${p.cover.key.startsWith("media/") ? `/${p.cover.key}/og.jpg` : photoSrc(p.cover)}`;
    const r = await fetch(url).catch(() => null);
    if (r?.ok) bg = `data:image/jpeg;base64,${Buffer.from(await r.arrayBuffer()).toString("base64")}`;
  }
  const meta = `${cat?.parent ? `${root?.name} / ` : ""}${cat?.name ?? ""} · ${fmtYmd(p.publishedAt, z)}`;
  const opts = { width: 1200, height: 630, fonts: [{ name: "Pretendard", data: await loadFont(), weight: 700 as const, style: "normal" as const }], headers: { "cache-control": "public, max-age=86400, s-maxage=604800" } };
  const site = await getSite();
  // 사이트 전용 스킨이 공유 이미지 모양을 정하면 그것을 쓴다
  if (isSiteSkin(site.skin) && siteSkin?.og) return new ImageResponse(siteSkin.og({ title: p.title, meta, bg, siteName: site.name }), opts);
  const ink = bg ? "#FFFFFF" : "#1A1B1D";
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: "#FFFFFF", fontFamily: "Pretendard" }}>
        {bg && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={bg} width={1200} height={630} style={{ position: "absolute", inset: 0, width: 1200, height: 630, objectFit: "cover" }} alt="" />
        )}
        {bg && <div style={{ position: "absolute", inset: 0, display: "flex", backgroundImage: "linear-gradient(180deg, rgba(0,0,0,.25) 0%, rgba(0,0,0,0) 35%, rgba(0,0,0,.72) 100%)" }} />}
        <div style={{ position: "absolute", left: 80, top: 72, fontSize: 34, color: ink, display: "flex", letterSpacing: "-0.03em" }}>{site.name}</div>
        <div style={{ position: "absolute", left: 80, right: 120, bottom: 132, fontSize: 68, lineHeight: 1.25, color: ink, display: "flex", letterSpacing: "-0.035em" }}>{p.title}</div>
        <div style={{ position: "absolute", left: 80, bottom: 72, fontSize: 28, color: bg ? "rgba(255,255,255,.85)" : "#64676C", display: "flex" }}>{meta}</div>
      </div>
    ),
    opts,
  );
}
