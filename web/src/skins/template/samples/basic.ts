/* 견본 스킨 "기본": 읽기 중심의 단정한 블로그. 템플릿 스킨의 모든 자리(layout·home·list·post·page)와 기능 덩어리를 쓴다 */
export const BASIC: Record<string, string> = {
  "skin.json": JSON.stringify({
    id: "basic", name: "기본 견본", version: "1.0.4", author: "WIPH", core: "0.13.0",
    description: "단정한 한 단 블로그. 강조색과 첫 화면 모양을 고를 수 있어요.",
    settings: [
      { key: "accent", label: "강조색", type: "color", default: "#2554C7" },
      { key: "home_style", label: "첫 화면 모양", type: "select", options: ["목록", "카드"], default: "목록" },
      { key: "show_about", label: "첫 화면에 소개 보이기", type: "toggle", default: true },
    ],
    // 화면 문구 사전: 템플릿에서 {{ "키" | t }}. 사이트 언어 문구가 없으면 ko를 쓴다
    strings: {
      ko: { "menu.open": "메뉴 열기", menu: "메뉴", "theme.mode": "화면 모드", privacy: "개인정보처리방침", "list.count": "글 {n}개", "list.empty": "아직 글이 없어요.", "series.part": "{n}화", "read.min": "읽는 데 {n}분", "pn.label": "이전·다음 글", "pn.older": "이전 글", "pn.newer": "다음 글" },
      en: { "menu.open": "Open menu", menu: "Menu", "theme.mode": "Display mode", privacy: "Privacy policy", "list.count": "{n} posts", "list.empty": "No posts yet.", "series.part": "part {n}", "read.min": "{n} min read", "pn.label": "Previous and next posts", "pn.older": "Previous", "pn.newer": "Next" },
      zh: { "menu.open": "打开菜单", menu: "菜单", "theme.mode": "显示模式", privacy: "隐私政策", "list.count": "{n} 篇文章", "list.empty": "还没有文章。", "series.part": "第 {n} 篇", "read.min": "阅读约 {n} 分钟", "pn.label": "上一篇和下一篇", "pn.older": "上一篇", "pn.newer": "下一篇" },
      ja: { "menu.open": "メニューを開く", menu: "メニュー", "theme.mode": "表示モード", privacy: "プライバシーポリシー", "list.count": "{n} 件の記事", "list.empty": "まだ記事がありません。", "series.part": "第{n}話", "read.min": "約{n}分で読めます", "pn.label": "前後の記事", "pn.older": "前の記事", "pn.newer": "次の記事" },
      fr: { "menu.open": "Ouvrir le menu", menu: "Menu", "theme.mode": "Mode d'affichage", privacy: "Politique de confidentialité", "list.count": "{n} articles", "list.empty": "Aucun article pour l'instant.", "series.part": "partie {n}", "read.min": "{n} min de lecture", "pn.label": "Articles précédent et suivant", "pn.older": "Précédent", "pn.newer": "Suivant" },
      es: { "menu.open": "Abrir menú", menu: "Menú", "theme.mode": "Modo de pantalla", privacy: "Política de privacidad", "list.count": "{n} entradas", "list.empty": "Aún no hay entradas.", "series.part": "parte {n}", "read.min": "{n} min de lectura", "pn.label": "Entradas anterior y siguiente", "pn.older": "Anterior", "pn.newer": "Siguiente" },
    },
  }, null, 2),

  "layout.liquid": `<div class="b-wrap" style="--b-accent: {{ settings.accent }}; --accent: {{ settings.accent }}; --hl: {{ settings.accent }}">
  <header class="b-head" data-wip="sticky-hide">
    <a class="b-logo" href="/">{% if site.logo.type == "image" %}<img src="{{ site.logo.src }}" alt="{{ site.name }}">{% else %}{{ site.logo.text }}{% endif %}</a>
    <button class="b-menu-btn" type="button" data-wip="menu-toggle" aria-label="{{ 'menu.open' | t }}"><span></span><span></span></button>
    <nav class="b-nav" data-wip="nav" data-wip-menu aria-label="{{ 'menu' | t }}">
      {% for m in menu %}<a href="{{ m.href }}">{{ m.label }}</a>{% for k in m.children %}<a class="b-kid" href="{{ k.href }}">{{ k.label }}</a>{% endfor %}{% endfor %}
    </nav>
    <div class="b-tools">
      <button type="button" class="b-theme" data-wip="theme-toggle" aria-label="{{ 'theme.mode' | t }}"></button>
      {% account %}
    </div>
  </header>
  <main class="b-main">{% content %}</main>
  <footer class="b-foot">
    <span>© {{ site.since }} {{ site.operator }}</span>
    <a href="{{ site.privacy }}">{{ 'privacy' | t }}</a>
    <a href="{{ site.rss }}">RSS</a>
    {% for l in site.footer_links %}<a href="{{ l.href }}">{{ l.label }}</a>{% endfor %}
  </footer>
</div>
`,

  "home.liquid": `{% home_notice %}
<section class="b-hero">
  <h1>{{ page.description | default: site.name }}</h1>
  {% if settings.show_about %}<p>{{ site.about }}</p>{% endif %}
  {% search_box %}
</section>
<ul class="b-list{% if settings.home_style == '카드' %} b-cards{% endif %}">
  {% for p in posts limit: 30 %}{% render "snippets/card", p: p %}{% endfor %}
</ul>
`,

  "list.liquid": `<header class="b-list-head">
  {% if page.category.parent %}<a class="b-crumb" href="{{ page.category.parent.url }}">{{ page.category.parent.name }}</a>{% endif %}
  <h1>{{ page.title }}</h1>
  <p>{% if page.description != "" %}{{ page.description }} · {% endif %}{{ 'list.count' | t: page.count }}</p>
</header>
<ul class="b-list">
  {% for p in posts %}{% render "snippets/card", p: p %}{% else %}<li class="b-empty">{{ 'list.empty' | t }}</li>{% endfor %}
</ul>
`,

  "snippets/card.liquid": `<li class="b-card" data-wip="reveal">
  <a href="{{ p.url }}">
    {% if p.cover %}<span class="b-ph"><img src="{{ p.cover.src }}" width="{{ p.cover.width }}" height="{{ p.cover.height }}" alt="" loading="lazy"></span>{% endif %}
    <span class="b-meta">{{ p.category }} · <time datetime="{{ p.iso }}">{{ p.date }}</time>{% if p.series %} · {{ p.series }} {{ 'series.part' | t: p.series_no }}{% endif %}</span>
    <b>{{ p.title }}</b>
    {% if p.excerpt != "" %}<span class="b-ex">{{ p.excerpt }}</span>{% endif %}
  </a>
</li>
`,

  "post.liquid": `<header class="b-post-head">
  <p class="b-meta">{% if post.parent %}<a href="{{ post.parent.url }}">{{ post.parent.name }}</a> / {% endif %}{% if post.category %}<a href="{{ post.category.url }}">{{ post.category.name }}</a> · {% endif %}<time datetime="{{ post.iso }}">{{ post.date_long }}</time> · {{ 'read.min' | t: post.minutes }}</p>
  <h1>{{ post.title }}</h1>
</header>
<div class="b-body">{% content %}</div>
{% series %}
{% ad_end %}
<div class="b-actions">{% reactions %}<div class="b-save">{% save %}{% share %}</div></div>
{% follow %}
<nav class="b-pn" aria-label="{{ 'pn.label' | t }}">
  {% if post.older %}<a href="{{ post.older.url }}"><small>{{ 'pn.older' | t }}</small>{{ post.older.title }}</a>{% else %}<span></span>{% endif %}
  {% if post.newer %}<a class="next" href="{{ post.newer.url }}"><small>{{ 'pn.newer' | t }}</small>{{ post.newer.title }}</a>{% endif %}
</nav>
{% comments %}
`,

  "page.liquid": `<header class="b-post-head">
  {% if page.parent %}<p class="b-meta"><a href="{{ page.parent.url }}">{{ page.parent.title }}</a></p>{% endif %}
  <h1>{{ page.title }}</h1>
</header>
<div class="b-body">{% content %}</div>
{% if page.children.size > 0 %}<ul class="b-kids">{% for k in page.children %}<li><a href="{{ k.url }}">{{ k.title }}</a></li>{% endfor %}</ul>{% endif %}
`,

  "style.css": `/* 기본 견본 스킨. 공통 스타일(댓글·버튼·입력칸 등) 위에 덮는다. 색은 --b-accent(설정의 강조색) */
.b-wrap { --b-col: 720px; min-height: 100vh; display: flex; flex-direction: column; }
.b-head { position: sticky; top: 0; z-index: 20; display: flex; align-items: center; gap: 20px; height: 60px; padding: 0 max(16px, calc((100vw - 1040px) / 2)); background: color-mix(in srgb, var(--bg) 92%, transparent); backdrop-filter: blur(8px); border-bottom: 1px solid var(--line); transition: transform .25s ease; }
.b-head[data-hidden="true"] { transform: translateY(-100%); }
.b-logo { font-weight: 800; font-size: 19px; letter-spacing: -.03em; text-decoration: none; color: var(--fg); }
.b-logo img { height: 28px; width: auto; display: block; }
.b-nav { display: flex; gap: 18px; flex: 1; }
.b-nav a { color: var(--muted); text-decoration: none; font-size: 15px; padding: 18px 0; border-bottom: 2px solid transparent; }
.b-nav a[aria-current] { color: var(--fg); border-bottom-color: var(--b-accent, var(--accent)); font-weight: 600; }
.b-nav .b-kid { display: none; }
.b-tools { display: flex; align-items: center; gap: 6px; }
.b-theme { width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; }
.b-theme::before { content: ""; width: 16px; height: 16px; border-radius: 50%; border: 2px solid var(--fg); background: linear-gradient(90deg, var(--fg) 50%, transparent 50%); }
.b-menu-btn { display: none; }
.wip-account { display: flex; align-items: center; gap: 4px; }
.wip-ic { position: relative; width: 36px; height: 36px; display: grid; place-items: center; color: var(--muted); border-radius: 50%; }
.wip-ic:hover { background: var(--surface); color: var(--fg); }
.wip-badge { position: absolute; top: 2px; right: 0; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px; background: var(--accent); color: var(--bg); font-size: 10px; font-weight: 700; line-height: 16px; text-align: center; }
.wip-me { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; background: var(--fg); color: var(--bg); text-decoration: none; font-size: 13px; font-weight: 700; }
.wip-admin, .wip-login { font-size: 14px; color: var(--muted); text-decoration: none; padding: 0 8px; }
.wip-search { display: flex; gap: 6px; max-width: 360px; margin-top: 20px; }
.wip-search input { flex: 1; }
.wip-search button { width: 44px; border-radius: 999px; border: 1px solid var(--line); display: grid; place-items: center; }
.b-main { flex: 1; width: 100%; max-width: 1040px; margin: 0 auto; padding: 40px 16px 80px; }
.b-main .tskin-view > .post, .b-main .tskin-view > .page { max-width: none; }
.b-hero { max-width: var(--b-col); margin: 0 0 32px; }
.b-hero h1 { font-size: clamp(26px, 4vw, 36px); line-height: 1.25; margin: 0 0 10px; }
.b-hero p { color: var(--muted); margin: 0; font-size: 15px; }
.b-list { list-style: none; margin: 0; padding: 0; max-width: var(--b-col); border-top: 1px solid var(--line); }
.b-card { border-bottom: 1px solid var(--line); transition: opacity .5s ease, transform .5s ease; }
.wip-js .b-card:not(.in) { opacity: 0; transform: translateY(8px); }
.b-card a { display: grid; grid-template-columns: 1fr 120px; grid-template-areas: "meta ph" "t ph" "ex ph"; gap: 4px 20px; padding: 20px 0; text-decoration: none; color: inherit; }
.b-card a:hover b { text-decoration: underline; }
.b-card .b-ph { grid-area: ph; aspect-ratio: 1; border-radius: 10px; overflow: hidden; background: var(--surface); }
.b-card .b-ph img { width: 100%; height: 100%; object-fit: cover; display: block; }
.b-card .b-meta { grid-area: meta; }
.b-card b { grid-area: t; font-size: 19px; line-height: 1.4; }
.b-card .b-ex { grid-area: ex; color: var(--muted); font-size: 15px; }
.b-card a:not(:has(.b-ph)) { grid-template-columns: 1fr; grid-template-areas: "meta" "t" "ex"; }
.b-cards { max-width: none; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr)); gap: 28px 20px; border: 0; }
.b-cards .b-card { border: 0; }
.b-cards .b-card a { grid-template-columns: 1fr; grid-template-areas: "ph" "meta" "t" "ex"; padding: 0; }
.b-cards .b-card .b-ph { aspect-ratio: 4 / 3; }
.b-meta { font-size: 13px; color: var(--muted); }
.b-meta a { color: inherit; }
.b-list-head { max-width: var(--b-col); margin-bottom: 24px; }
.b-list-head h1 { margin: 4px 0; font-size: 30px; }
.b-list-head p { margin: 0; color: var(--muted); font-size: 14px; }
.b-crumb { font-size: 13px; color: var(--muted); }
.b-empty { padding: 40px 0; color: var(--muted); }
.b-post-head { max-width: var(--b-col); margin: 0 auto 32px; }
.b-post-head h1 { font-size: clamp(28px, 4vw, 40px); line-height: 1.25; margin: 6px 0 0; }
.b-body, .b-actions, .b-pn { max-width: var(--b-col); margin-left: auto; margin-right: auto; }
.b-body .prose { font-size: 17px; line-height: 1.85; }
.tskin-post .serial-box, .tskin-post .follow, .tskin-post .comments { max-width: var(--b-col); margin-left: auto; margin-right: auto; }
.b-actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-top: 40px; }
.b-save { display: flex; gap: 8px; }
.b-pn { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 32px; padding-top: 20px; border-top: 1px solid var(--line); }
.b-pn a { display: grid; gap: 2px; text-decoration: none; font-weight: 600; }
.b-pn a.next { text-align: right; grid-column: 2; }
.b-pn small { color: var(--muted); font-weight: 400; font-size: 12px; }
.b-kids { max-width: var(--b-col); margin: 32px auto 0; }
.b-main .hb { max-width: none; }
.b-foot { display: flex; flex-wrap: wrap; gap: 8px 18px; padding: 28px max(16px, calc((100vw - 1040px) / 2)); border-top: 1px solid var(--line); font-size: 13px; color: var(--muted); }
.b-foot a { color: inherit; }
html[data-loading] .b-head::after { content: ""; position: absolute; left: 0; bottom: -1px; height: 2px; width: 40%; background: var(--b-accent, var(--accent)); animation: b-load 1s ease-in-out infinite; }
@keyframes b-load { from { transform: translateX(-100%); } to { transform: translateX(260%); } }
img.is-loaded { animation: b-fade .4s ease; }
@keyframes b-fade { from { opacity: 0; } }
@media (max-width: 760px) {
  .b-head { gap: 10px; }
  .b-menu-btn { display: grid; gap: 5px; width: 36px; height: 36px; place-content: center; order: 3; }
  .b-menu-btn span { display: block; width: 18px; height: 2px; background: var(--fg); }
  .b-nav { display: none; position: absolute; top: 60px; left: 0; right: 0; flex-direction: column; gap: 0; padding: 8px 16px 16px; background: var(--bg); border-bottom: 1px solid var(--line); }
  .b-nav[data-open="true"] { display: flex; }
  .b-nav a { padding: 12px 0; border: 0; }
  .b-nav .b-kid { display: block; padding: 8px 0 8px 14px; font-size: 14px; }
  .b-tools { margin-left: auto; }
  .b-card a { grid-template-columns: 1fr 88px; }
}
@media (prefers-reduced-motion: reduce) { .b-card { transition: none; } .b-head { transition: none; } }
`,
};
