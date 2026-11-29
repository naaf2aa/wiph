// 도커 설치용 작업 도우미. 앱(Next.js)과 같은 컨테이너에서 따로 돈다(127.0.0.1:3001, 밖에서는 못 들어온다).
// AWS에서 Lambda·EventBridge가 하던 일을 맡는다. 함수 코드는 AWS와 같은 파일(infra/image, infra/ai)을 그대로 부른다.
//  - POST /image {key}: 사진 원본이 다 올라왔으면 변환한다(S3 알림 대신. 앱이 브라우저의 상태 확인 때 부른다)
//  - POST /ai {id}: AI 작업을 돌린다(DynamoDB 스트림 대신. 앱이 작업을 넣은 뒤 부른다)
//  - 예약 작업: 새 글 알림 5분마다, AI 회원 30분마다, 볼트 내보내기 매일 04시(컨테이너 TZ)
import { createServer } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { HeadObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { handler as imageHandler } from "./image/index.mjs";
import { handler as aiHandler } from "./ai/index.mjs";

const PORT = Number(process.env.WIPH_WORKER_PORT || 3001);
const APP = process.env.WIPH_APP_URL || "http://127.0.0.1:3000";
const KEY = process.env.CRON_KEY ?? "";
const BUCKET = process.env.MEDIA_BUCKET ?? "";
const s3 = new S3Client({});
const log = (...a) => console.log(new Date().toISOString(), "[worker]", ...a);

const okKey = (got) => { const a = Buffer.from(KEY), b = Buffer.from(got ?? ""); return a.length > 0 && a.length === b.length && timingSafeEqual(a, b); };

// 같은 일을 두 번 하지 않는다(브라우저가 몇 초마다 상태를 물어서 같은 사진이 여러 번 온다)
const busy = new Set();
const done = new Map(); // 키 → 끝난 시각(1시간 기억)
setInterval(() => { const cut = Date.now() - 3600_000; for (const [k, t] of done) if (t < cut) done.delete(k); }, 600_000).unref();
function once(id, fn) {
  if (busy.has(id) || done.has(id)) return false;
  busy.add(id);
  Promise.resolve().then(fn).catch((e) => log("failed", id, e?.message ?? e)).finally(() => { busy.delete(id); done.set(id, Date.now()); });
  return true;
}

async function exists(key) {
  try { await s3.send(new HeadObjectCommand({ Bucket: BUCKET, Key: key })); return true; } catch { return false; }
}

const jobs = {
  async image({ key }) {
    if (typeof key !== "string" || !/^originals\/[a-z0-9]+\/[^/]+$/.test(key)) return 400;
    if (busy.has(key) || done.has(key)) return 202;
    if (!(await exists(key))) return 202; // 아직 올라오는 중: 브라우저가 다시 물으면 그때 한다
    once(key, async () => { const t = Date.now(); await imageHandler({ Records: [{ s3: { bucket: { name: BUCKET }, object: { key: encodeURIComponent(key) } } }] }); log("image", key, `${Date.now() - t}ms`); });
    return 202;
  },
  async ai({ id }) {
    if (typeof id !== "string" || !/^[0-9a-f]{24}$/.test(id)) return 400;
    once(`ai:${id}`, async () => { const t = Date.now(); await aiHandler({ Records: [{ eventName: "INSERT", dynamodb: { NewImage: { PK: { S: `AIJOB#${id}` } } } }] }); log("ai", id, `${Date.now() - t}ms`); });
    return 202;
  },
};

createServer((req, res) => {
  const name = (req.url ?? "").slice(1);
  if (req.method === "GET" && name === "health") { res.writeHead(200).end("ok"); return; }
  if (req.method !== "POST" || !jobs[name]) { res.writeHead(404).end(); return; }
  if (!okKey(req.headers["x-cron-key"])) { res.writeHead(403).end(); return; }
  let body = "";
  req.on("data", (c) => { body += c; if (body.length > 10_000) req.destroy(); });
  req.on("end", async () => {
    let status = 400;
    try { status = await jobs[name](JSON.parse(body || "{}")); } catch (e) { log(name, e?.message ?? e); status = 500; }
    res.writeHead(status).end();
  });
}).listen(PORT, "127.0.0.1", () => log(`listening 127.0.0.1:${PORT}`));

// ── 예약 작업: 앱의 /api/cron/* 를 예약 작업 열쇠로 부른다(AWS의 EventBridge Scheduler와 같은 요청) ──
async function cron(path) {
  try {
    const r = await fetch(`${APP}/api/cron/${path}`, { method: "POST", headers: { "x-cron-key": KEY, "content-type": "application/json" }, body: "{}", signal: AbortSignal.timeout(280_000) });
    if (!r.ok) log("cron", path, r.status);
  } catch (e) { log("cron", path, e?.message ?? e); }
}
const every = (ms, path) => setInterval(() => cron(path), ms);
every(5 * 60_000, "broadcast");
every(30 * 60_000, "bots");
// 매일 04:00(컨테이너 시간대. TZ 환경 변수)
(function daily() {
  const now = new Date(), next = new Date(now);
  next.setHours(4, 0, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  setTimeout(() => { cron("export"); daily(); }, next - now);
})();
