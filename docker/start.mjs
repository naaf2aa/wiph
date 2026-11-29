// 도커 컨테이너 시작점: 테이블을 준비하고 앱(Next.js 단독 서버)과 작업 도우미를 함께 띄운다.
// 둘 중 하나가 멈추면 컨테이너를 끝내서 Docker가 다시 띄우게 한다(restart: unless-stopped).
import { spawn } from "node:child_process";
import { ensureTable } from "./worker/table.mjs";
import { ensureStorage } from "./worker/storage.mjs";
import { ensureSetupCode } from "./worker/setup-code.mjs";

await ensureStorage();
await ensureTable();
await ensureSetupCode();
const kids = [
  spawn(process.execPath, ["server.js"], { stdio: "inherit", env: { ...process.env, HOSTNAME: "0.0.0.0", PORT: process.env.PORT || "3000" } }),
  spawn(process.execPath, ["worker/worker.mjs"], { stdio: "inherit" }),
];
let ending = false;
const stop = (code) => { if (ending) return; ending = true; for (const k of kids) k.kill("SIGTERM"); setTimeout(() => process.exit(code), 8000).unref(); };
for (const k of kids) k.on("exit", (c) => { console.error(`[start] ${k.spawnargs[1]} exited (${c})`); stop(c ?? 1); });
for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => stop(0));
