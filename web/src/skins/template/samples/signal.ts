/* 견본 스킨 "시그널": 어두운 화면 위의 초록 신호. 첫 방문 부팅 인트로(타이핑·퍼센트), 스크롤 진행 막대,
   은은한 격자와 천천히 깜빡이는 신호 점, 화면에 들어오며 나타나는 글. 스크립트 없이 data-wip 속성과 CSS만으로 만든 예시 */
export const SIGNAL: Record<string, string> = {
  "skin.json": JSON.stringify({
    id: "signal", name: "시그널 견본", version: "1.1.5", author: "WIPH", core: "0.13.0",
    description: "어두운 화면에 초록 신호. 부팅 인트로와 스크롤 진행 막대 같은 움직임 예시.",
    settings: [
      { key: "signal", label: "신호 색", type: "color", default: "#3DFF7A" },
      { key: "intro", label: "첫 방문 인트로", type: "select", options: ["하루 한 번", "매번", "끄기"], default: "하루 한 번" },
      { key: "boot_text", label: "인트로 문구", type: "text", default: "SIGNAL ONLINE" },
      { key: "feature_first", label: "첫 글을 크게", type: "toggle", default: true },
    ],
    // 화면 문구 사전: 템플릿에서 {{ "키" | t }}
    strings: {
      ko: { menu: "메뉴", search: "검색", "menu.open": "메뉴 열기", privacy: "개인정보처리방침", latest: "최신 기록", "series.part": "{n}화", "pn.label": "이전·다음 글", "pn.older": "이전 글", "pn.newer": "다음 글" },
      en: { menu: "Menu", search: "Search", "menu.open": "Open menu", privacy: "Privacy policy", latest: "Latest", "series.part": "part {n}", "pn.label": "Previous and next posts", "pn.older": "Previous", "pn.newer": "Next" },
      zh: { menu: "菜单", search: "搜索", "menu.open": "打开菜单", privacy: "隐私政策", latest: "最新记录", "series.part": "第 {n} 篇", "pn.label": "上一篇和下一篇", "pn.older": "上一篇", "pn.newer": "下一篇" },
      ja: { menu: "メニュー", search: "検索", "menu.open": "メニューを開く", privacy: "プライバシーポリシー", latest: "最新の記録", "series.part": "第{n}話", "pn.label": "前後の記事", "pn.older": "前の記事", "pn.newer": "次の記事" },
      fr: { menu: "Menu", search: "Recherche", "menu.open": "Ouvrir le menu", privacy: "Politique de confidentialité", latest: "Dernières entrées", "series.part": "partie {n}", "pn.label": "Articles précédent et suivant", "pn.older": "Précédent", "pn.newer": "Suivant" },
      es: { menu: "Menú", search: "Buscar", "menu.open": "Abrir menú", privacy: "Política de privacidad", latest: "Lo último", "series.part": "parte {n}", "pn.label": "Entradas anterior y siguiente", "pn.older": "Anterior", "pn.newer": "Siguiente" },
    },
  }, null, 2),

  "layout.liquid": `<div class="s-root{% if settings.feature_first %} s-feature{% endif %}" style="--sig: {{ settings.signal }}">
  {% if settings.intro != "끄기" %}
  <div class="s-intro" id="boot" data-wip="intro" data-once="{% if settings.intro == '매번' %}always{% else %}day{% endif %}" data-min="2.4s" data-skip aria-hidden="true">
    <div class="s-boot">
      <p class="s-l1">&gt; {{ settings.boot_text }}</p>
      <p class="s-l2">&gt; {{ site.name }}</p>
      <p class="s-pct"></p>
    </div>
  </div>
  {% endif %}
  <div class="s-progress" data-wip="scroll" data-scope="page" aria-hidden="true"><span></span></div>
  <header class="s-head">
    <a class="s-logo" href="/">{% if site.logo.type == "image" %}<img src="{{ site.logo.src }}" alt="{{ site.name }}">{% else %}<span class="s-logo-dot" aria-hidden="true"></span>{{ site.logo.text }}{% endif %}</a>
    <nav class="s-nav" data-wip="nav" data-wip-menu aria-label="{{ 'menu' | t }}">{% for m in menu %}<a href="{{ m.href }}">{{ m.label }}{% if m.count %}<span class="s-n">{{ m.count }}</span>{% endif %}</a>{% for k in m.children %}<a class="s-kid" href="{{ k.href }}">{{ k.label }}{% if k.count %}<span class="s-n">{{ k.count }}</span>{% endif %}</a>{% endfor %}{% endfor %}</nav>
    <div class="s-tools">
      <a class="s-search" href="{{ site.search }}" aria-label="{{ 'search' | t }}"><span aria-hidden="true"></span></a>
      <button type="button" class="s-mode" data-wip="theme-toggle"><span class="s-mode-dot" aria-hidden="true"></span><span class="s-mode-t"></span></button>
      {% account %}
      <button class="s-menu" type="button" data-wip="menu-toggle" aria-label="{{ 'menu.open' | t }}"><span></span><span></span></button>
    </div>
  </header>
  <main class="s-main">{% content %}</main>
  <footer class="s-foot">
    <span class="s-foot-name">{{ site.name }}</span>
    <span>© {{ site.since }} {{ site.operator }}</span>
    <a href="{{ site.privacy }}">{{ 'privacy' | t }}</a><a href="{{ site.rss }}">RSS</a>
    {% for l in site.footer_links %}<a href="{{ l.href }}">{{ l.label }}</a>{% endfor %}
  </footer>
</div>
`,

  "home.liquid": `<section class="s-hero">
  <p class="s-kicker"><span class="s-pulse" aria-hidden="true"></span>{{ site.name }}</p>
  <h1>{{ page.description | default: site.name }}</h1>
  {% if notices.pinned %}<a class="s-notice" href="{{ notices.pinned.url }}"><span>NOTICE</span>{{ notices.pinned.title }}</a>{% endif %}
</section>
<div class="s-sec-head"><h2>{{ 'latest' | t }}</h2><span class="s-count">{{ page.count }}</span></div>
<div class="s-grid">
  {% for p in posts limit: 24 %}
  <a class="s-card" href="{{ p.url }}" data-wip="reveal">
    {% if p.cover %}<span class="s-ph"><img src="{{ p.cover.src }}" width="{{ p.cover.width }}" height="{{ p.cover.height }}" alt="" loading="lazy"></span>{% endif %}
    <span class="s-meta"><time datetime="{{ p.iso }}">{{ p.date }}</time><span>{{ p.category }}</span>{% if p.series %}<span>{{ p.series }} {{ 'series.part' | t: p.series_no }}</span>{% endif %}</span>
    <b>{{ p.title }}</b>
    {% if p.excerpt != "" %}<span class="s-ex">{{ p.excerpt }}</span>{% endif %}
  </a>
  {% endfor %}
</div>
`,

  "post.liquid": `<header class="s-post-head">
  <p class="s-meta">{% if post.category %}<a href="{{ post.category.url }}">{{ post.category.name }}</a>{% endif %}<time datetime="{{ post.iso }}">{{ post.date }}</time><span>{{ post.minutes }} MIN READ</span></p>
  <h1>{{ post.title }}</h1>
</header>
<div class="s-body">{% content %}</div>
{% series %}
<div class="s-acts">{% reactions %}<span class="s-acts-r">{% save %}{% share %}</span></div>
{% follow %}
<nav class="s-pn" aria-label="{{ 'pn.label' | t }}">
  {% if post.older %}<a href="{{ post.older.url }}"><small>PREV</small>{{ post.older.title }}</a>{% else %}<span></span>{% endif %}
  {% if post.newer %}<a class="next" href="{{ post.newer.url }}"><small>NEXT</small>{{ post.newer.title }}</a>{% endif %}
</nav>
{% comments %}
`,

  "style.css": `/* 시그널 견본. 신호 색 --sig(설정). 밝은 화면에서는 신호 색을 어둡게 섞은 --sig-ink로 글씨를 쓴다 */
@property --pct { syntax: "<integer>"; initial-value: 0; inherits: false; }
.s-root {
  --s-bg: #07090A; --s-panel: #0C1110; --s-fg: #DCE7E0; --s-mute: #7F9187; --s-line: #18211C;
  --sig-ink: var(--sig); --s-wide: 1120px; --s-col: 700px;
  --bg: var(--s-bg); --fg: var(--s-fg); --muted: var(--s-mute); --line: var(--s-line); --surface: var(--s-panel); --accent: var(--sig-ink); --hl: var(--sig-ink);
  min-height: 100vh; display: flex; flex-direction: column; background: var(--s-bg); color: var(--s-fg);
}
html:not([data-theme="light"]) body:has(.s-root) { background: #07090A; color-scheme: dark; }
html[data-theme="light"] .s-root, html[data-theme="light"] body:has(.s-root) {
  --s-bg: #F4F6F3; --s-panel: #E9EDE8; --s-fg: #101512; --s-mute: #58665D; --s-line: #D6DDD7;
  --sig-ink: color-mix(in oklab, var(--sig) 45%, #06351A); background: #F4F6F3; color-scheme: light;
}
@media (prefers-color-scheme: light) {
  html:not([data-theme]) .s-root, html:not([data-theme]) body:has(.s-root) {
    --s-bg: #F4F6F3; --s-panel: #E9EDE8; --s-fg: #101512; --s-mute: #58665D; --s-line: #D6DDD7;
    --sig-ink: color-mix(in oklab, var(--sig) 45%, #06351A); background: #F4F6F3; color-scheme: light;
  }
}
.s-root ::selection { background: var(--sig); color: #031208; }

/* 첫 방문 인트로 */
.s-intro { position: fixed; inset: 0; z-index: 100; display: grid; place-items: center; background: #030504; color: var(--sig); font-family: var(--font-mono); transition: opacity .6s ease, visibility .6s; }
.s-intro.done { opacity: 0; visibility: hidden; }
.s-boot { min-width: 26ch; }
.s-boot p { margin: 4px 0; white-space: nowrap; overflow: hidden; width: 0; }
.s-intro.playing .s-l1 { animation: s-type .7s steps(18) forwards; }
.s-intro.playing .s-l2 { animation: s-type .7s .7s steps(24) forwards; }
.s-intro.playing .s-pct { width: auto; animation: s-pct 1.6s .6s steps(100) forwards; counter-reset: pct var(--pct); }
.s-pct::after { content: "> LOADING " counter(pct) "%"; }
@keyframes s-type { to { width: 26ch; } }
@keyframes s-pct { to { --pct: 100; } }

/* 스크롤 진행 막대 */
.s-progress { position: fixed; top: 0; left: 0; right: 0; height: 2px; z-index: 60; pointer-events: none; }
.s-progress span { display: block; height: 100%; background: var(--sig); transform-origin: left; transform: scaleX(var(--progress, 0)); }
html[data-loading] .s-progress span { transform: scaleX(.8); transition: transform 2.4s cubic-bezier(.1, .7, .2, 1); }

/* 머리말 */
.s-head { position: sticky; top: 0; z-index: 40; display: flex; align-items: center; gap: 28px; height: 64px; padding: 0 max(20px, calc((100vw - var(--s-wide)) / 2)); background: color-mix(in srgb, var(--s-bg) 88%, transparent); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); border-bottom: 1px solid var(--s-line); }
.s-logo { display: inline-flex; align-items: center; gap: 10px; font-weight: 700; font-size: 16px; letter-spacing: -.01em; color: var(--s-fg); text-decoration: none; white-space: nowrap; }
.s-logo img { height: 26px; display: block; }
.s-logo-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--sig); box-shadow: 0 0 0 3px color-mix(in srgb, var(--sig) 18%, transparent); }
.s-nav { display: flex; gap: 22px; flex: 1; min-width: 0; }
.s-nav a { position: relative; display: inline-flex; align-items: baseline; gap: 4px; padding: 21px 0; color: var(--s-mute); text-decoration: none; font-size: 14.5px; white-space: nowrap; transition: color .15s; }
.s-nav a:hover { color: var(--s-fg); }
.s-nav a[aria-current] { color: var(--s-fg); }
.s-nav a[aria-current]::after { content: ""; position: absolute; left: 0; right: 0; bottom: -1px; height: 2px; background: var(--sig); }
.s-nav .s-kid { display: none; }
.s-main .tskin-view > .subnav { margin: 28px 0 4px; }
.s-main .tskin-view > .subnav a { background: transparent; border: 1px solid var(--s-line); color: var(--s-mute); font-size: 13.5px; }
.s-main .tskin-view > .subnav a:hover { color: var(--s-fg); background: transparent; border-color: color-mix(in oklab, var(--sig) 45%, var(--s-line)); }
.s-main .tskin-view > .subnav a[aria-current="page"] { background: var(--sig); border-color: var(--sig); color: #031208; font-weight: 600; }
.s-n { font-family: var(--font-mono); font-size: 10.5px; color: var(--s-mute); font-variant-numeric: tabular-nums; }
.s-tools { display: flex; align-items: center; gap: 6px; margin-left: auto; }
.s-mode { display: inline-flex; align-items: center; gap: 7px; height: 30px; padding: 0 11px; border: 1px solid var(--s-line); border-radius: 999px; font-family: var(--font-mono); font-size: 11px; letter-spacing: .08em; color: var(--s-mute); transition: border-color .15s, color .15s; }
.s-mode:hover { color: var(--s-fg); border-color: color-mix(in srgb, var(--sig) 50%, var(--s-line)); }
.s-mode-dot { width: 7px; height: 7px; border-radius: 50%; border: 1.5px solid currentColor; background: linear-gradient(90deg, currentColor 50%, transparent 50%); }
.s-mode-t::before { content: "AUTO"; }
.s-mode[data-mode="light"] .s-mode-t::before { content: "LIGHT"; }
.s-mode[data-mode="dark"] .s-mode-t::before { content: "DARK"; }
.s-search { width: 34px; height: 34px; display: grid; place-items: center; border-radius: 50%; color: var(--s-mute); }
.s-search:hover { color: var(--s-fg); background: var(--s-panel); }
.s-search span { position: relative; width: 12px; height: 12px; border: 1.6px solid currentColor; border-radius: 50%; transform: translate(-1px, -1px); }
.s-search span::after { content: ""; position: absolute; right: -5px; bottom: -4px; width: 6px; height: 1.6px; background: currentColor; transform: rotate(45deg); }
.s-menu { display: none; }
.wip-account { display: flex; align-items: center; gap: 2px; }
.wip-ic { position: relative; width: 34px; height: 34px; display: grid; place-items: center; color: var(--s-mute); border-radius: 50%; }
.wip-ic:hover { color: var(--s-fg); background: var(--s-panel); }
.wip-badge { position: absolute; top: 3px; right: 1px; min-width: 15px; height: 15px; padding: 0 4px; border-radius: 8px; background: var(--sig); color: #031208; font-size: 10px; font-weight: 700; line-height: 15px; text-align: center; }
.wip-me { width: 30px; height: 30px; margin-left: 4px; border-radius: 50%; display: grid; place-items: center; background: var(--s-panel); border: 1px solid var(--s-line); color: var(--s-fg); text-decoration: none; font-size: 12px; font-weight: 600; }
.wip-admin, .wip-login { padding: 0 8px; font-size: 13.5px; color: var(--s-mute); text-decoration: none; }
.wip-admin:hover, .wip-login:hover { color: var(--s-fg); }

/* 본문 기둥 */
.s-main { flex: 1; width: 100%; max-width: var(--s-wide); margin: 0 auto; padding: 0 20px 112px; }

/* 첫 화면 머리: 은은한 고정 격자 + 깜빡이는 신호 점 */
.s-hero { position: relative; padding: 88px 0 56px; isolation: isolate; }
.s-hero::before { content: ""; position: absolute; inset: 0 -20px; z-index: -1; background-image: linear-gradient(var(--s-line) 1px, transparent 1px), linear-gradient(90deg, var(--s-line) 1px, transparent 1px); background-size: 48px 48px; background-position: -1px -1px; -webkit-mask-image: radial-gradient(ellipse 70% 90% at 20% 30%, #000 20%, transparent 75%); mask-image: radial-gradient(ellipse 70% 90% at 20% 30%, #000 20%, transparent 75%); opacity: .7; }
.s-kicker { display: inline-flex; align-items: center; gap: 10px; margin: 0 0 22px; font-size: 13px; font-weight: 600; letter-spacing: .01em; color: var(--sig-ink); }
.s-pulse { position: relative; width: 7px; height: 7px; border-radius: 50%; background: var(--sig); }
.s-pulse::after { content: ""; position: absolute; inset: -5px; border-radius: 50%; border: 1px solid var(--sig); opacity: 0; animation: s-ping 2.8s ease-out infinite; }
@keyframes s-ping { 0% { transform: scale(.4); opacity: .8; } 70%, 100% { transform: scale(1.6); opacity: 0; } }
.s-hero h1 { margin: 0; max-width: 17em; font-size: clamp(34px, 5.2vw, 60px); line-height: 1.12; letter-spacing: -.035em; font-weight: 750; word-break: keep-all; text-wrap: balance; }
.s-notice { display: inline-flex; align-items: baseline; gap: 12px; margin-top: 32px; padding: 10px 0; border-top: 1px solid var(--s-line); border-bottom: 1px solid var(--s-line); color: var(--s-fg); text-decoration: none; font-size: 14.5px; max-width: 100%; }
.s-notice span { font-family: var(--font-mono); font-size: 11px; letter-spacing: .12em; color: var(--sig-ink); flex: none; }
.s-notice:hover { color: var(--sig-ink); }

/* 글 목록 */
.s-sec-head { display: flex; align-items: baseline; gap: 10px; margin: 8px 0 22px; padding-top: 18px; border-top: 1px solid var(--s-line); }
.s-sec-head h2 { margin: 0; font-size: 13.5px; font-weight: 600; letter-spacing: .02em; color: var(--s-mute); }
.s-count { font-family: var(--font-mono); font-size: 11px; color: var(--s-mute); }
.s-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr)); gap: 44px 28px; }
.s-card { display: grid; align-content: start; gap: 10px; text-decoration: none; color: inherit; transition: opacity .7s ease, transform .7s cubic-bezier(.2, .8, .2, 1); }
.wip-js .s-card:not(.in) { opacity: 0; transform: translateY(16px); }
.s-ph { position: relative; aspect-ratio: 16 / 10; border-radius: 6px; overflow: hidden; background: var(--s-panel); }
.s-ph::after { content: ""; position: absolute; inset: 0; border-radius: inherit; box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--s-fg) 8%, transparent); }
.s-ph img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform .6s cubic-bezier(.2, .8, .2, 1), filter .3s; }
.s-card:hover .s-ph img, .s-card:focus-visible .s-ph img { transform: scale(1.03); }
.s-meta { display: flex; flex-wrap: wrap; gap: 4px 14px; font-family: var(--font-mono); font-size: 11.5px; letter-spacing: .02em; color: var(--s-mute); }
.s-meta a { color: var(--sig-ink); text-decoration: none; }
.s-meta span, .s-meta a { font-family: var(--font-body); font-size: 12.5px; letter-spacing: 0; } /* 한글은 본문 글꼴, 날짜·숫자만 고정폭 */
.s-card b { font-size: 19px; line-height: 1.4; font-weight: 650; letter-spacing: -.015em; word-break: keep-all; transition: color .15s; }
.s-card:hover b { color: var(--sig-ink); }
.s-ex { color: var(--s-mute); font-size: 14.5px; line-height: 1.6; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
@media (min-width: 900px) {
  .s-feature .s-card:first-child { grid-column: span 2; }
  .s-feature .s-card:first-child .s-ph { aspect-ratio: 21 / 9; }
  .s-feature .s-card:first-child b { font-size: 26px; }
}

/* 글 화면 */
.s-post-head { max-width: var(--s-col); margin: 0 auto; padding: 72px 0 36px; }
.s-post-head .s-meta { margin: 0 0 18px; }
.s-post-head h1 { margin: 0; font-size: clamp(30px, 4.6vw, 48px); line-height: 1.2; letter-spacing: -.03em; font-weight: 750; word-break: keep-all; text-wrap: balance; }
.s-post-head::after { content: ""; display: block; width: 40px; height: 2px; margin-top: 28px; background: var(--sig); }
.s-body, .s-acts, .s-pn, .tskin-post .serial-box, .tskin-post .follow, .tskin-post .follow-toggle, .tskin-post .comments { max-width: var(--s-col); margin-left: auto; margin-right: auto; }
.s-body .prose { font-size: 17px; line-height: 1.9; }
.s-body .prose a { color: var(--sig-ink); text-decoration-color: color-mix(in srgb, var(--sig) 40%, transparent); }
.s-body .prose h2 { font-size: 21px; margin-top: 28px; }
.s-body .prose figure img { border-radius: 6px; }
.s-body .prose table { width: 100%; border-collapse: collapse; font-size: 15px; }
.s-body .prose th, .s-body .prose td { text-align: left; padding: 10px 12px 10px 0; border-bottom: 1px solid var(--s-line); }
.s-body .prose th { font-family: var(--font-mono); font-size: 11.5px; font-weight: 500; letter-spacing: .06em; color: var(--s-mute); text-transform: uppercase; }
.s-body .prose blockquote { margin: 0; padding-left: 16px; border-left: 2px solid var(--sig); color: var(--s-mute); }
.s-body .prose pre { border-radius: 6px; background: var(--s-panel); }
.s-acts { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-top: 48px; padding-top: 20px; border-top: 1px solid var(--s-line); }
.s-acts-r { display: flex; gap: 8px; }
.s-pn { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-top: 40px; }
.s-pn a { display: grid; gap: 6px; padding: 16px 0; border-top: 1px solid var(--s-line); text-decoration: none; font-weight: 600; line-height: 1.4; word-break: keep-all; }
.s-pn a:hover { color: var(--sig-ink); border-top-color: var(--sig); }
.s-pn a.next { grid-column: 2; text-align: right; }
.s-pn small { font-family: var(--font-mono); font-size: 11px; letter-spacing: .12em; font-weight: 400; color: var(--s-mute); }

/* 첫 화면 블록(관리 > 첫 화면에서 블록 배치를 고르면 코어 블록 화면이 들어온다) */
.s-main .hb { padding-top: 64px; }
.s-main .hb-title { letter-spacing: -.03em; }
.s-main .hb-head { border-bottom: 1px solid var(--s-fg); }
.s-main .hb-head h2 { font-size: 15px; }
.s-main .hb-ph { border-radius: 6px; }

/* 바닥글 */
.s-foot { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px 22px; padding: 32px max(20px, calc((100vw - var(--s-wide)) / 2)); border-top: 1px solid var(--s-line); font-size: 13px; color: var(--s-mute); }
.s-foot-name { font-weight: 700; color: var(--s-fg); margin-right: auto; }
.s-foot a { color: inherit; text-decoration: none; }
.s-foot a:hover { color: var(--s-fg); }

/* 휴대폰 */
@media (max-width: 860px) {
  .s-head { gap: 12px; height: 56px; }
  .s-menu { display: grid; gap: 5px; place-content: center; width: 34px; height: 34px; }
  .s-menu span { display: block; width: 16px; height: 1.5px; background: var(--s-fg); transition: transform .2s; }
  .s-menu[aria-expanded="true"] span:first-child { transform: translateY(3.25px) rotate(45deg); }
  .s-menu[aria-expanded="true"] span:last-child { transform: translateY(-3.25px) rotate(-45deg); }
  .s-mode-t { display: none; }
  .s-mode { width: 30px; padding: 0; justify-content: center; }
  .s-nav { display: none; position: fixed; top: 56px; left: 0; right: 0; flex-direction: column; gap: 0; padding: 8px 20px 20px; background: var(--s-bg); border-bottom: 1px solid var(--s-line); }
  .s-nav[data-open="true"] { display: flex; }
  .s-nav a { padding: 14px 0; font-size: 17px; border-bottom: 1px solid var(--s-line); }
  .s-nav .s-kid { display: flex; padding: 10px 0 10px 16px; font-size: 15px; }
  .s-nav a[aria-current]::after { top: 50%; bottom: auto; left: -12px; right: auto; width: 4px; height: 4px; border-radius: 50%; }
  .s-hero { padding: 48px 0 36px; }
  .s-post-head { padding-top: 44px; }
  .s-grid { gap: 36px; }
  .s-foot-name { width: 100%; }
}
@media (prefers-reduced-motion: reduce) {
  .s-card, .s-ph img { transition: none; }
  .wip-js .s-card:not(.in) { opacity: 1; transform: none; }
  .s-pulse::after { animation: none; }
}
`,
};
