// 첫 실행: 저장소(Garage)를 준비한다. 노드 배치, 버킷, 앱 접근 키. 이미 되어 있으면 건너뛴다(매번 불러도 된다).
// Garage 관리 API v2: GARAGE_ADMIN_URL(기본 http://s3.garage:3903), GARAGE_ADMIN_TOKEN
const ADMIN = process.env.GARAGE_ADMIN_URL || "http://s3.garage:3903";
const TOKEN = process.env.GARAGE_ADMIN_TOKEN ?? "";
const BUCKET = process.env.MEDIA_BUCKET ?? "";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(method, path, body) {
  const r = await fetch(`${ADMIN}/v2/${path}`, { method, headers: { authorization: `Bearer ${TOKEN}`, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10_000) });
  const text = await r.text();
  const json = text ? JSON.parse(text) : {};
  if (!r.ok) { const e = new Error(`${path} ${r.status} ${json.code ?? ""} ${json.message ?? text}`.slice(0, 300)); e.status = r.status; e.code = json.code; throw e; }
  return json;
}

export async function ensureStorage() {
  if (!TOKEN || !BUCKET) throw new Error("GARAGE_ADMIN_TOKEN / MEDIA_BUCKET is not set");
  let status;
  for (let i = 0; ; i++) {
    try { status = await api("GET", "GetClusterStatus"); break; }
    catch (e) { if (i >= 30) throw e; console.log(`[start] waiting for storage (${e.message})`); await sleep(2000); }
  }
  // 1) 노드 하나에 자리 주기(처음 한 번). 용량 값은 배치 계산용이고 실제 쓸 수 있는 양을 막지 않는다
  const layout = await api("GET", "GetClusterLayout");
  if (!layout.roles?.length) {
    const node = status.nodes[0];
    const cap = Math.max(1, Math.floor((node.dataPartition?.available ?? 1e10) * 0.9));
    await api("POST", "UpdateClusterLayout", { roles: [{ id: node.id, zone: "local", capacity: cap, tags: [] }] });
    await api("POST", "ApplyClusterLayout", { version: (layout.version ?? 0) + 1 });
    console.log("[start] storage layout applied");
  }
  // 2) 앱 접근 키(앱과 DB가 같은 키를 쓴다)
  const id = process.env.AWS_ACCESS_KEY_ID, secret = process.env.AWS_SECRET_ACCESS_KEY;
  try { await api("GET", `GetKeyInfo?id=${encodeURIComponent(id)}`); }
  catch (e) {
    if (e.status !== 404 && e.status !== 400) throw e;
    await api("POST", "ImportKey", { accessKeyId: id, secretAccessKey: secret, name: "wiph-app" });
    console.log("[start] storage key imported");
  }
  // 3) 버킷과 권한
  let bucket;
  try { bucket = await api("GET", `GetBucketInfo?globalAlias=${encodeURIComponent(BUCKET)}`); }
  catch (e) {
    if (e.status !== 404) throw e;
    bucket = await api("POST", "CreateBucket", { globalAlias: BUCKET });
    console.log(`[start] bucket ${BUCKET} created`);
  }
  const has = (bucket.keys ?? []).some((k) => k.accessKeyId === id && k.permissions?.read && k.permissions?.write);
  if (!has) await api("POST", "AllowBucketKey", { bucketId: bucket.id, accessKeyId: id, permissions: { read: true, write: true, owner: true } });
}
