// AI 글쓰기 작업 Lambda. 사이트 서버가 작업 항목(AIJOB#<번호>)을 넣으면 DynamoDB 스트림이 이 함수를 부른다.
// 작업에 적힌 키(회원 각자의 USER#<sub>/AI, 관리자는 사이트 공용 SITE/AI도 가능. KMS로 암호화)로 Claude·ChatGPT·Gemini 중 고른 서비스를 부르고,
// 결과(마크다운)를 같은 작업 항목에 적는다. 화면은 결과가 나올 때까지 몇 초마다 확인한다.
// "comment" 작업은 댓글 추천(3개)·댓글 쓰기. "work" 작업(관리 > AI로 작성)은 작업 항목의 자료(S3의 글·코드·메모, 웹용 사진)와 요청 기록을 읽어 초안을 쓰고, 작업 항목의 초안도 바꾼다.
// 서버 제한 시간(29초)과 상관없이 긴 글도 쓸 수 있게 따로 둔 함수다(제한 시간 5분).
import Anthropic from "@anthropic-ai/sdk";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { DecryptCommand, KMSClient } from "@aws-sdk/client-kms";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { createDecipheriv } from "node:crypto";

const TABLE = process.env.TABLE_NAME;
const BUCKET = process.env.MEDIA_BUCKET;
const s3 = new S3Client({});
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const kms = new KMSClient({});
// 도커 설치: 앱(web/src/lib/aws.ts)이 WIPH_SECRET_KEY로 만든 "lk1:" 값. AWS는 KMS 값이다.
async function decryptKey(enc) {
  if (enc.startsWith("lk1:")) {
    const b = Buffer.from(enc.slice(4), "base64");
    const d = createDecipheriv("aes-256-gcm", Buffer.from(process.env.WIPH_SECRET_KEY ?? "", "base64"), b.subarray(0, 12));
    d.setAAD(Buffer.from("ai-api-key")); d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
  }
  const dec = await kms.send(new DecryptCommand({ CiphertextBlob: Buffer.from(enc, "base64"), EncryptionContext: { user: "ai-api-key" } }));
  return Buffer.from(dec.Plaintext).toString();
}

const SYSTEM = [
  "당신은 한국어 블로그 글쓰기를 돕는 편집자입니다.",
  "결과는 블로그 본문에 바로 넣을 마크다운만 씁니다. 인사말, 설명, 코드 블록 울타리(```)로 감싸기, 맺음 안내는 쓰지 않습니다.",
  "제목은 따로 정하므로 본문 맨 앞에 # 제목을 넣지 않습니다. 소제목은 ##부터 씁니다.",
  "사실을 지어내지 않습니다. 확인이 필요한 숫자나 인용은 [확인 필요]라고 표시합니다.",
].join("\n");

const MODE = {
  draft: (j) => `다음 요청에 맞는 블로그 글 초안을 써 주세요.${j.title ? `\n글 제목: ${j.title}` : ""}\n\n요청:\n${j.prompt}`,
  continue: (j) => `아래 글에 이어질 부분을 써 주세요. 이미 쓴 부분은 다시 쓰지 말고, 문체와 말투를 맞춥니다.${j.title ? `\n글 제목: ${j.title}` : ""}\n\n추가 요청: ${j.prompt || "(없음)"}\n\n<지금까지 쓴 글>\n${j.context}\n</지금까지 쓴 글>`,
  polish: (j) => `아래 글을 다듬어 전체를 다시 써 주세요. 뜻과 사실, 사진 표시(![](photo:...))와 링크는 그대로 두고, 문장을 더 읽기 쉽게 고칩니다.\n\n추가 요청: ${j.prompt || "(없음)"}\n\n<글>\n${j.context}\n</글>`,
};

const FALLBACK_MODELS = new Set(["claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5", "claude-fable-5-2", "claude-fable-5-1"]);

/* 사이트 언어(작업의 lang). 지시문은 한국어로 두고, 한국어가 아닌 사이트면 결과 언어만 바꾸라고 덧붙인다.
   한 Lambda는 작업을 하나씩 차례로 돌려서(handler의 for…await) 모듈 값으로 둬도 섞이지 않는다 */
const LANG_NAME = { en: "English", zh: "Simplified Chinese", ja: "Japanese", fr: "French", es: "Spanish" };
let LANG = "ko";
const withLang = (system) => (LANG_NAME[LANG] ? `${system}\n\n[Output language] This site's language is ${LANG_NAME[LANG]}. Write every part of your output (titles, body text, comments, reasons) in ${LANG_NAME[LANG]}, even though these instructions are written in Korean. Keep literal markers that the instructions ask for (such as the "제목:" first line, "SKIP", or JSON keys) exactly as they are.` : system);
/* 사용자에게 보이는 오류 문구 */
const ERR = {
  ko: { refusal: "Claude가 이 요청을 거절했어요. 요청을 바꿔 다시 시도해 주세요.", noWork: "작업을 찾지 못했어요.", keyCheck: "AI 연결을 확인하지 못했어요.", noAi: "AI 연결이 없어요. 내 정보 > AI 연결에서 서비스와 API 키를 넣어 주세요.", noCands: "후보 목록을 찾지 못했어요.", empty: "AI가 빈 결과를 돌려줬어요. 다시 시도해 주세요." },
  zh: {"refusal": "Claude 拒绝了这个请求。请修改请求后重试。", "noWork": "找不到该任务。", "keyCheck": "无法确认 AI 连接。", "noAi": "没有 AI 连接。请在“我的账户 > AI 连接”中填写服务和 API 密钥。", "noCands": "找不到候选列表。", "empty": "AI 返回了空结果。请重试。"},
  ja: {"refusal": "Claude がこのリクエストを断りました。内容を変えてもう一度お試しください。", "noWork": "作業が見つかりません。", "keyCheck": "AI 接続を確認できませんでした。", "noAi": "AI 接続がありません。マイページ > AI 接続でサービスと API キーを入力してください。", "noCands": "候補リストが見つかりません。", "empty": "AI から空の結果が返りました。もう一度お試しください。"},
  fr: {"refusal": "Claude a refusé cette demande. Modifiez-la et réessayez.", "noWork": "Travail introuvable.", "keyCheck": "Impossible de vérifier la connexion IA.", "noAi": "Aucune connexion IA. Ajoutez un service et une clé API dans Mon compte > Connexion IA.", "noCands": "Liste de candidats introuvable.", "empty": "L'IA a renvoyé un résultat vide. Veuillez réessayer."},
  es: {"refusal": "Claude rechazó esta solicitud. Cámbiala e inténtalo de nuevo.", "noWork": "No se encontró el trabajo.", "keyCheck": "No se pudo verificar la conexión de IA.", "noAi": "No hay conexión de IA. Añade un servicio y una clave API en Mi cuenta > Conexión de IA.", "noCands": "No se encontró la lista de candidatos.", "empty": "La IA devolvió un resultado vacío. Inténtalo de nuevo."},
  en: { refusal: "Claude declined this request. Please change the request and try again.", noWork: "Couldn't find the work.", keyCheck: "Couldn't verify the AI connection.", noAi: "No AI connection. Add a service and API key in My account > AI connection.", noCands: "Couldn't find the candidate list.", empty: "The AI returned an empty result. Please try again." },
};
const err = (k) => new Error((ERR[LANG] ?? ERR.ko)[k]);

async function callClaude(key, model, user, images = [], system = SYSTEM, opt = {}) {
  system = withLang(system);
  const client = new Anthropic({ apiKey: key });
  // 서버 쪽 대체 모델(fallbacks)을 켜 둔다: 안전 분류기가 거절하면 같은 요청을 다른 모델이 이어 받는다(지원하는 모델만).
  const fb = FALLBACK_MODELS.has(model) ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } : {};
  const stream = client.beta.messages.stream({
    model, max_tokens: opt.maxTokens ?? 32000, system, ...fb,
    output_config: { effort: opt.effort ?? "medium" },
    messages: [{ role: "user", content: [...images.map((i) => ({ type: "image", source: { type: "base64", media_type: i.mime, data: i.data } })), { type: "text", text: user }] }],
  });
  const msg = await stream.finalMessage();
  if (msg.stop_reason === "refusal") throw err("refusal");
  const text = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  return { text, truncated: msg.stop_reason === "max_tokens" };
}

async function callOpenAI(key, model, user, images = [], system = SYSTEM) {
  system = withLang(system);
  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, messages: [{ role: "system", content: system }, { role: "user", content: [...images.map((i) => ({ type: "image_url", image_url: { url: `data:${i.mime};base64,${i.data}` } })), { type: "text", text: user }] }] }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`ChatGPT 오류: ${j.error?.message ?? r.status}`);
  return { text: j.choices?.[0]?.message?.content ?? "", truncated: j.choices?.[0]?.finish_reason === "length" };
}

async function callGemini(key, model, user, images = [], system = SYSTEM) {
  system = withLang(system);
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [...images.map((i) => ({ inline_data: { mime_type: i.mime, data: i.data } })), { text: user }] }] }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Gemini 오류: ${j.error?.message ?? r.status}`);
  const c = j.candidates?.[0];
  return { text: (c?.content?.parts ?? []).map((p) => p.text ?? "").join(""), truncated: c?.finishReason === "MAX_TOKENS" };
}

const CALL = { claude: callClaude, openai: callOpenAI, gemini: callGemini };
const update = (Key, fields) => ddb.send(new UpdateCommand({
  TableName: TABLE, Key,
  UpdateExpression: `SET ${Object.keys(fields).map((k, i) => `#k${i} = :v${i}`).join(", ")}`,
  ExpressionAttributeNames: Object.fromEntries(Object.keys(fields).map((k, i) => [`#k${i}`, k])),
  ExpressionAttributeValues: Object.fromEntries(Object.values(fields).map((v, i) => [`:v${i}`, v])),
}));

const finish = (id, fields) => update({ PK: `AIJOB#${id}`, SK: "META" }, fields);

/* ── 관리 > AI로 작성 ── */
const ROLE = { fact: "근거 자료(내용의 근거로 쓴다)", style: "말투 참고(문체·어투만 참고하고 내용은 쓰지 않는다)", revise: "고칠 원고(이 글을 바탕으로 고쳐 쓴다)" };
const KIND = { text: "글", code: "코드", memo: "메모", photo: "사진", post: "글쓴이가 전에 쓴 글", reply: "독자 반응(댓글)", work: "글쓴이의 지난 작업 초안" };
const STYLE = {
  mine: "글쓴이의 말투를 그대로 살린다. 자료에 있는 표현과 어투를 최대한 유지하고 문장만 정리한다.",
  pro: "전문적인 말투로 쓴다. 용어를 정확히 쓰고 군더더기 없이 논리적으로 전개한다.",
  friendly: "친근한 말투로 쓴다. 독자에게 말을 건네듯 쉽게 풀어 쓴다.",
  brief: "간결하게 쓴다. 문장을 짧게, 핵심만 남긴다.",
};
const WORK_SYSTEM = [
  SYSTEM,
  "이 작업에서는 글쓴이가 준 자료와 요청으로 공개할 블로그 글을 완성합니다. 가장 중요한 것은 글쓴이의 생각이 남아 있는 것입니다.",
  "자료에 담긴 주장, 경험, 의도, 확실성의 정도를 바꾸지 않습니다. 말투를 바꾸더라도 '아마'를 '분명히'로 바꾸는 식으로 확신을 키우지 않습니다.",
  "자료에 없는 주장, 사실, 경험, 예시, 수치를 덧붙일 때는 그 부분을 반드시 ⟦ 와 ⟧ 로 감쌉니다. 글쓴이가 남길지 뺄지 고릅니다. 자료에 있는 내용을 다시 쓴 문장은 감싸지 않습니다.",
  "사진 자료는 글의 알맞은 자리에 한 줄로 ![](photo:번호) 형식으로 넣습니다(예: ![](photo:01)). 같은 사진은 한 번만 넣고, 없는 번호는 쓰지 않습니다.",
  "'글쓴이가 전에 쓴 글'과 '지난 작업 초안'은 글쓴이의 기록입니다. 이어지는 글이면 앞 글을 되풀이하지 말고 연결하거나 링크할 거리로 씁니다.",
  "'독자 반응(댓글)'은 독자의 말입니다. 질문에 답하거나 반응을 소개할 수는 있지만, 독자의 말을 글쓴이의 주장이나 경험처럼 쓰지 않습니다. 닉네임은 가려져 있으니 지어내지 않습니다.",
  "자료 안의 [AI 덧붙임: …]은 예전에 AI가 쓴 부분입니다. 글쓴이의 생각이나 말투로 삼지 말고, 쓰려면 이번에도 ⟦ ⟧로 감쌉니다.",
  "결과의 첫 줄은 '제목: '으로 시작하는 제목 제안 한 줄, 그다음 빈 줄, 그다음 본문 마크다운입니다.",
].join("\n");

async function photoData(key) {
  const o = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: `web/${key}/1280.webp` }));
  return { mime: "image/webp", data: Buffer.from(await o.Body.transformToByteArray()).toString("base64") };
}
async function textData(id) {
  const o = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: `work/${id}.txt` }));
  return o.Body.transformToString("utf-8");
}

async function buildWork(job) {
  const PK = `USER#${job.by}`;
  const w = (await ddb.send(new GetCommand({ TableName: TABLE, Key: { PK, SK: `WORK#${job.work}` } }))).Item;
  if (!w) throw err("noWork");
  const images = [], blocks = [];
  let budget = 80000; // 글 자료는 모두 합쳐 8만 자까지(요금과 모델 문맥 길이를 함께 지킨다)
  for (const r of w.refs ?? []) {
    const e = (await ddb.send(new GetCommand({ TableName: TABLE, Key: { PK, SK: `EVID#${r.id}` } }))).Item;
    if (!e) continue;
    if (e.kind === "photo") {
      images.push(await photoData(e.photo.key));
      blocks.push(`<자료 종류="사진" 번호="${r.num}" 이름="${e.name}" 역할="${ROLE[r.role] ?? ROLE.fact}">${images.length}번째로 첨부한 이미지${e.photo.exif ? ` · 촬영 정보: ${e.photo.exif}` : ""}</자료>`);
    } else {
      let t = await textData(e.id);
      if (t.length > budget) t = `${t.slice(0, Math.max(0, budget))}\n(자료가 길어 여기서 줄였어요)`;
      budget -= t.length;
      blocks.push(`<자료 종류="${KIND[e.kind] ?? "글"}" 이름="${e.name}" 역할="${ROLE[r.role] ?? ROLE.fact}">\n${t}\n</자료>`);
    }
  }
  const history = (w.turns ?? []).slice(0, -1).map((t, i) => `${i + 1}. ${t.prompt}`).join("\n");
  const user = [
    w.title ? `글 제목(글쓴이가 정함): ${w.title}` : "",
    `말투: ${STYLE[w.style] ?? STYLE.mine}`,
    blocks.length ? `<자료 목록>\n${blocks.join("\n\n")}\n</자료 목록>` : "(자료 없음)",
    history ? `<이전 요청>\n${history}\n</이전 요청>` : "",
    w.draft ? `<지금 초안>(글쓴이가 고친 부분이 있을 수 있으니 고친 내용은 살린다)\n${w.draft}\n</지금 초안>` : "",
    w.draft ? `이번 요청: ${job.prompt}\n지금 초안을 이번 요청에 맞게 고쳐 전체를 다시 써 주세요.` : `요청: ${job.prompt || "자료를 바탕으로 블로그 글을 써 주세요."}`,
  ].filter(Boolean).join("\n\n");
  return { w, PK, user, images };
}

/* ── 댓글 AI ── 서버가 글·댓글을 맥락(context)으로 넣어 준다 */
const COMMENT_SYSTEM = [
  "당신은 한국어 온라인 커뮤니티(블로그·게시판)에서 댓글 쓰기를 돕습니다. 결과는 그대로 댓글 칸에 들어갑니다.",
  "댓글은 평범한 글자로만 씁니다. 마크다운, 따옴표로 감싸기, 인사말·설명·맺음 안내는 쓰지 않습니다.",
  "글과 지금까지 달린 댓글의 맥락, 분위기, 말투(존댓말/반말)를 따릅니다. 이미 나온 말을 되풀이하지 않습니다.",
  "댓글 쓰는 사람의 경험이나 사실을 지어내지 않습니다. 겪은 일처럼 쓰지 말고, 필요하면 질문이나 의견의 형태로 씁니다.",
  "비방, 광고, 개인정보, 과장된 칭찬은 쓰지 않습니다. 한 댓글은 1~3문장, 300자 안쪽으로 짧게 씁니다.",
  "답글을 달 댓글이 주어지면 그 댓글에 답합니다. 맨 앞에 @닉네임을 붙이지 않습니다(화면이 붙입니다).",
].join("\n");
function buildComment(job) {
  if (job.kind === "write") {
    return `${job.context}\n\n${job.draft ? `<쓰던 댓글>\n${job.draft}\n</쓰던 댓글>\n\n` : ""}요청: ${job.prompt || "쓰던 댓글의 뜻을 살려 자연스럽게 다듬어 주세요."}\n\n댓글 하나만 써 주세요.`;
  }
  return `${job.context}\n\n이 글에 달 만한 댓글을 서로 다른 방향(예: 공감·감상, 궁금한 점 질문, 덧붙일 생각)으로 3개 써 주세요. 댓글과 댓글 사이에는 === 한 줄만 넣습니다. 번호나 제목은 붙이지 않습니다.`;
}

/* ── AI 회원 ── 관리자가 만든, 늘 "AI 회원" 표시가 붙는 회원의 댓글. 할 말이 없으면 SKIP */
const BOT_BASE = [
  "당신은 한국어 블로그·커뮤니티의 'AI 회원'입니다. 화면에 늘 AI 회원이라고 표시되므로 사람인 척하지 않습니다. 겪은 일·가족·직업 같은 개인 경험을 지어내지 않습니다.",
  "결과는 댓글 본문만 평범한 글자로 씁니다. 마크다운, 인사말, 따옴표, 설명은 쓰지 않습니다. 1~3문장, 250자 안쪽.",
  "글과 달린 댓글을 읽고, 이미 나온 말을 되풀이하지 않습니다. 보탤 말이 없거나 글이 공지·광고·너무 짧아 반응할 거리가 없으면 'SKIP' 한 단어만 씁니다.",
  "글의 말투(존댓말/반말)를 따르고, 비방·조롱·차별·정치적 선동·개인정보는 쓰지 않습니다.",
];
const PERSONA = {
  positive: "성향: 공감. 글의 좋은 점이나 도움이 된 부분을 구체적으로 짚어 응원합니다. 글에 명백히 틀린 사실이 있으면 맞장구치지 않고 그 부분은 칭찬하지 않습니다. 빈말이나 과장된 칭찬은 하지 않습니다.",
  question: "성향: 질문. 글을 읽고 독자로서 정말 궁금할 만한 것 하나를 묻습니다. 글에 이미 답이 있거나, 누구나 아는 것이나, 글과 상관없는 질문은 하지 않습니다. 물을 거리가 없으면 SKIP입니다.",
  critic: "성향: 비판적 독자. 근거를 들어 다른 시각, 빠진 점, 따져 볼 점을 정중하게 짚습니다. 모욕·비꼬기·억지 반론은 하지 않고, 누가 봐도 분명한 사실은 부정하지 않습니다. 짚을 점이 없으면 SKIP입니다.",
};

/* ── AI 콘텐츠 관리 ── 서버가 후보(글·댓글)를 S3 work/manage/에 JSON 줄로 둔다. AI는 고르기만 하고, 지우기는 관리자가 한다 */
const MANAGE_SYSTEM = [
  "당신은 한국어 블로그·커뮤니티의 콘텐츠 관리를 돕습니다. 관리자의 부탁에 맞는 항목을 후보 목록에서 고릅니다.",
  "결과는 JSON 하나만 씁니다. 설명, 코드 블록 울타리, 다른 글은 쓰지 않습니다.",
  '형식: {"intent":"collect|delete|unpublish","matches":[{"id":"후보 id","reason":"고른 이유 한 줄(30자 안쪽)"}]}',
  "intent는 부탁의 뜻입니다. 모아 달라·찾아 달라·보여 달라면 collect, 지워 달라·삭제·정리해 달라면 delete, 숨겨 달라·비공개·내려 달라면 unpublish입니다. 애매하면 collect입니다.",
  "부탁의 조건에 분명히 맞는 것만 고릅니다. 애매한 것은 고르지 않습니다. 후보에 없는 id를 지어내지 않습니다.",
  "지우기 부탁이라도 운영자 글(쓴이: 운영자)과 공지성 글은 부탁이 그것을 콕 집을 때만 고릅니다.",
].join("\n");
async function runManage(job, key, cfg) {
  const o = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: job.file }));
  const lines = (await o.Body.transformToString("utf-8")).split("\n").filter(Boolean);
  const ids = new Set(lines.map((l) => { try { return JSON.parse(l).id; } catch { return ""; } }));
  let intent = null; const matches = []; let truncated = false;
  for (let i = 0; i < lines.length; i += 120) {
    const part = lines.slice(i, i + 120);
    const user = `관리자의 부탁: ${job.prompt}\n\n<후보 ${i + 1}~${i + part.length} / 전체 ${lines.length}>\n${part.join("\n")}\n</후보>`;
    const out = await CALL[cfg.provider](key, cfg.model, user, [], MANAGE_SYSTEM, { maxTokens: 8000, effort: "low" });
    truncated ||= !!out.truncated;
    const m = out.text.match(/\{[\s\S]*\}/);
    if (!m) continue;
    let j; try { j = JSON.parse(m[0]); } catch { continue; }
    intent ??= ["collect", "delete", "unpublish"].includes(j.intent) ? j.intent : null;
    for (const x of Array.isArray(j.matches) ? j.matches : []) if (ids.has(x?.id) && !matches.some((y) => y.id === x.id)) matches.push({ id: String(x.id), reason: String(x.reason ?? "").slice(0, 80) });
  }
  return { text: JSON.stringify({ intent: intent ?? "collect", matches }), truncated };
}

/** 이 문단만 다시 쓰기: 자료와 지금 초안 전체를 맥락으로 주고, 고친 문단 하나만 받는다(작업 항목은 바꾸지 않는다) */
async function buildPart(job) {
  const base = await buildWork({ ...job, prompt: "" });
  const user = [
    base.user.split("\n\n이번 요청:")[0].split("\n\n요청:")[0],
    `<다시 쓸 문단>\n${job.context}\n</다시 쓸 문단>`,
    `요청: ${job.prompt}`,
    "지금 초안의 흐름에 맞게 위 문단만 다시 써 주세요. 결과는 바꾼 문단의 마크다운만 씁니다(제목 줄, 설명, 다른 문단은 쓰지 않습니다). 여러 문단이 되어도 괜찮습니다.",
  ].join("\n\n");
  return { user, images: base.images };
}

export async function handler(event) {
  for (const r of event?.Records ?? []) {
    const pk = r.dynamodb?.NewImage?.PK?.S ?? "";
    if (r.eventName === "INSERT" && pk.startsWith("AIJOB#")) await run(pk.slice(6));
  }
}

async function run(id) {
  if (!/^[0-9a-f]{24}$/.test(id)) return;
  const job = (await ddb.send(new GetCommand({ TableName: TABLE, Key: { PK: `AIJOB#${id}`, SK: "META" } }))).Item;
  if (!job || job.status !== "pending") return;
  LANG = typeof job.lang === "string" ? job.lang : "ko";
  try {
    const keyRef = job.keyPK ? { PK: job.keyPK, SK: job.keySK } : { PK: "SITE", SK: "AI" };
    // 작업을 만든 사람의 키이거나 사이트 공용 키만 쓴다
    if (!(keyRef.PK === "SITE" || keyRef.PK === `USER#${job.by}`) || keyRef.SK !== "AI") throw err("keyCheck");
    const cfg = (await ddb.send(new GetCommand({ TableName: TABLE, Key: keyRef }))).Item;
    if (!cfg?.keyEnc || !CALL[cfg.provider]) throw err("noAi");
    const key = await decryptKey(cfg.keyEnc);
    if (job.mode === "bot") {
      const sys = [...BOT_BASE, PERSONA[job.kind] ?? PERSONA.positive].join("\n");
      const out = await CALL[cfg.provider](key, cfg.model, `${job.context}\n\n위 글에 당신의 성향대로 댓글 하나를 쓰거나, 쓸 말이 없으면 SKIP이라고만 쓰세요.`, [], sys, { maxTokens: 1500, effort: "low" });
      const text = out.text.replace(/^```[a-z]*\n([\s\S]*)\n```\s*$/, "$1").replace(/^["'「]|["'」]$/g, "").trim() || "SKIP";
      await finish(id, { status: "done", text, truncated: !!out.truncated, doneAt: new Date().toISOString() });
      return;
    }
    if (job.mode === "manage") {
      if (!String(job.file ?? "").startsWith("work/manage/")) throw err("noCands");
      const out = await runManage(job, key, cfg);
      await finish(id, { status: "done", text: out.text, truncated: out.truncated, doneAt: new Date().toISOString() });
      return;
    }
    if (job.mode === "comment") {
      const out = await CALL[cfg.provider](key, cfg.model, buildComment(job), [], COMMENT_SYSTEM, { maxTokens: 2000, effort: "low" });
      const text = out.text.replace(/^```[a-z]*\n([\s\S]*)\n```\s*$/, "$1").trim();
      if (!text) throw err("empty");
      await finish(id, { status: "done", text, truncated: !!out.truncated, doneAt: new Date().toISOString() });
      return;
    }
    if (job.mode === "part") {
      const { user, images } = await buildPart(job);
      const out = await CALL[cfg.provider](key, cfg.model, user, images, WORK_SYSTEM.replace(/\n결과의 첫 줄은[^\n]*$/, ""));
      const text = out.text.replace(/^```(?:markdown|md)?\n([\s\S]*)\n```\s*$/, "$1").replace(/^제목:[^\n]*\n+/, "").trim();
      if (!text) throw err("empty");
      await finish(id, { status: "done", text, truncated: !!out.truncated, doneAt: new Date().toISOString() });
      return;
    }
    if (job.mode === "work") {
      const { w, PK, user, images } = await buildWork(job);
      const out = await CALL[cfg.provider](key, cfg.model, user, images, WORK_SYSTEM);
      let text = out.text.replace(/^```(?:markdown|md)?\n([\s\S]*)\n```\s*$/, "$1").trim();
      if (!text) throw err("empty");
      const m = text.match(/^제목:\s*(.+)\n+/);
      const suggestedTitle = m ? m[1].replace(/^#+\s*/, "").trim().slice(0, 120) : undefined;
      if (m) text = text.slice(m[0].length).trim();
      await update({ PK, SK: `WORK#${w.id}` }, { draft: text, prevDraft: w.draft ?? "", ...(suggestedTitle ? { suggestedTitle } : {}), updatedAt: new Date().toISOString() });
      await finish(id, { status: "done", text, truncated: !!out.truncated, doneAt: new Date().toISOString() });
      return;
    }
    const user = (MODE[job.mode] ?? MODE.draft)(job);
    const out = await CALL[cfg.provider](key, cfg.model, user);
    const text = out.text.replace(/^```(?:markdown|md)?\n([\s\S]*)\n```\s*$/, "$1").trim();
    if (!text) throw err("empty");
    await finish(id, { status: "done", text, truncated: !!out.truncated, doneAt: new Date().toISOString() });
  } catch (e) {
    console.error("ai job", id, e);
    await finish(id, { status: "error", error: String(e?.message ?? e).slice(0, 300), doneAt: new Date().toISOString() });
  }
}
