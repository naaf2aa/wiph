"use client";

import { useRef, useState } from "react";

export type EPhoto = { key: string; w: number; h: number; cap?: string; exif?: string; showExif?: boolean };
export type EFile = { name: string; size: string; type: string; key: string };
type Uploading = { id: string; name: string; pct: number; state: "up" | "conv" | "fail"; msg?: string };

const thumb = (key: string) => (key.startsWith("media/") ? `/${key}/640.webp` : "");
const human = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);

export async function ask(body: Record<string, unknown>) {
  const r = await fetch("/api/admin/uploads", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return r.json() as Promise<{ id?: string; url?: string; fields?: Record<string, string>; key?: string; error?: string }>;
}
// S3에 바로 올리기(진행률 표시를 위해 XHR)
export function putToS3(url: string, fields: Record<string, string>, file: File, onPct: (n: number) => void): Promise<void> {
  return new Promise((ok, fail) => {
    const fd = new FormData();
    Object.entries(fields).forEach(([k, v]) => fd.append(k, v));
    fd.append("file", file);
    const x = new XMLHttpRequest();
    x.open("POST", url);
    x.upload.onprogress = (e) => { if (e.lengthComputable) onPct(Math.round((e.loaded / e.total) * 100)); };
    x.onload = () => (x.status >= 200 && x.status < 300 ? ok() : fail(new Error(`올리지 못했어요(${x.status}).`)));
    x.onerror = () => fail(new Error("네트워크 오류로 올리지 못했어요."));
    x.send(fd);
  });
}
// 브라우저가 HEIC 형식을 비워 두는 경우가 있어 확장자로 채운다
export const photoType = (f: File) => f.type || (/\.hei[cf]$/i.test(f.name) ? "image/heic" : "");
export const isPhoto = (f: File) => f.type.startsWith("image/") || /\.hei[cf]$/i.test(f.name);

export async function waitReady(id: string): Promise<{ w: number; h: number; exif: string }> {
  for (let i = 0; i < 80; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const r = await fetch(`/api/admin/uploads?id=${id}`).then((x) => x.json()).catch(() => null);
    if (r?.status === "ready") return { w: r.w, h: r.h, exif: r.exif };
    if (r?.status === "failed") throw new Error("사진을 바꾸지 못했어요. 다른 형식(JPEG)으로 다시 올려 주세요.");
  }
  throw new Error("사진 변환이 오래 걸려요. 잠시 뒤 다시 올려 주세요.");
}

/* 글쓰기의 사진·첨부 파일: 여러 장 올리기 → 웹용 변환 기다리기 → 본문에 넣기. 사진마다 설명, EXIF, 표지 */
export function MediaPanel({ photos, setPhotos, cover, setCover, files, setFiles, insert, removeFromBody, board, limitNote }: {
  board?: string; limitNote?: string;
  photos: Record<string, EPhoto>; setPhotos: (f: (p: Record<string, EPhoto>) => Record<string, EPhoto>) => void;
  cover?: EPhoto; setCover: (p?: EPhoto) => void;
  files: EFile[]; setFiles: (f: (x: EFile[]) => EFile[]) => void;
  insert: (line: string) => void; removeFromBody: (id: string) => void;
}) {
  const [ups, setUps] = useState<Uploading[]>([]);
  const upd = (id: string, f: Partial<Uploading>) => setUps((u) => u.map((x) => (x.id === id ? { ...x, ...f } : x)));

  // 사진 번호(01, 02…)는 여러 장을 동시에 올려도 겹치지 않게 여기서 바로 잡아 둔다
  const taken = useRef(new Set(Object.keys(photos)));
  const nextId = () => {
    let n = 1;
    while (taken.current.has(String(n).padStart(2, "0"))) n++;
    const id = String(n).padStart(2, "0");
    taken.current.add(id);
    return id;
  };

  const addPhotos = async (list: FileList | File[]) => {
    for (const file of Array.from(list)) {
      const tmp = `t${Math.random().toString(36).slice(2, 8)}`;
      setUps((u) => [...u, { id: tmp, name: file.name, pct: 0, state: "up" }]);
      try {
        const a = await ask({ kind: "photo", name: file.name, type: photoType(file), size: file.size, board });
        if (a.error || !a.url || !a.id) throw new Error(a.error ?? "올리기 준비를 하지 못했어요.");
        await putToS3(a.url, a.fields!, file, (pct) => upd(tmp, { pct }));
        upd(tmp, { state: "conv" });
        const r = await waitReady(a.id);
        const photo: EPhoto = { key: `media/${a.id}`, w: r.w, h: r.h, cap: "", exif: r.exif, showExif: !!r.exif };
        const pid = nextId();
        setPhotos((p) => ({ ...p, [pid]: photo }));
        insert(`![](photo:${pid})`);
        if (!cover && !board) setCover(photo);
        setUps((u) => u.filter((x) => x.id !== tmp));
      } catch (e) {
        upd(tmp, { state: "fail", msg: e instanceof Error ? e.message : "올리지 못했어요." });
      }
    }
  };

  const addFiles = async (list: FileList) => {
    for (const file of Array.from(list)) {
      const tmp = `f${Math.random().toString(36).slice(2, 8)}`;
      setUps((u) => [...u, { id: tmp, name: file.name, pct: 0, state: "up" }]);
      try {
        const a = await ask({ kind: "file", name: file.name, type: file.type || "application/octet-stream", size: file.size, board });
        if (a.error || !a.url || !a.key) throw new Error(a.error ?? "올리기 준비를 하지 못했어요.");
        await putToS3(a.url, a.fields!, file, (pct) => upd(tmp, { pct }));
        const ext = (file.name.split(".").pop() ?? "").toUpperCase().slice(0, 6) || "파일";
        setFiles((f) => [...f, { name: file.name, size: human(file.size), type: ext, key: a.key! }]);
        setUps((u) => u.filter((x) => x.id !== tmp));
      } catch (e) {
        upd(tmp, { state: "fail", msg: e instanceof Error ? e.message : "올리지 못했어요." });
      }
    }
  };

  const ids = Object.keys(photos).sort();
  return (
    <div className="field" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const imgs = Array.from(e.dataTransfer.files).filter(isPhoto); if (imgs.length) addPhotos(imgs); }}>
      <span>사진</span>
      <small className="hint">여러 장을 한꺼번에 고르거나 이 칸에 끌어다 놓아요. 원본은 비공개로 보관하고, 위치 정보를 지운 웹용 사진(긴 변 640·1280·2560px)을 만들어요. 아이폰 HEIC 사진도 그대로 올릴 수 있어요.{limitNote ? ` ${limitNote}` : ""}</small>
      <label className="btn quiet" style={{ justifySelf: "start", cursor: "pointer" }}>
        사진 고르기
        <input id="mpPhotoInput" type="file" accept="image/jpeg,image/png,image/webp,image/tiff,image/heic,image/heif,.heic,.heif" multiple hidden onChange={(e) => { if (e.target.files) addPhotos(e.target.files); e.target.value = ""; }} />
      </label>
      {ups.length > 0 && (
        <ul className="uploads">
          {ups.map((u) => (
            <li key={u.id} className={u.state === "fail" ? "err" : ""}>
              <span>{u.name}</span>
              <span className="num">{u.state === "up" ? `올리는 중 ${u.pct}%` : u.state === "conv" ? "웹용으로 바꾸는 중…" : u.msg}</span>
              {u.state === "fail" && <button type="button" className="linkish" onClick={() => setUps((x) => x.filter((y) => y.id !== u.id))}>닫기</button>}
            </li>
          ))}
        </ul>
      )}
      {ids.length > 0 && (
        <div className="attach">
          {ids.map((id) => {
            const p = photos[id];
            const isCover = cover?.key === p.key;
            return (
              <div className="att" key={id}>
                {thumb(p.key) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={thumb(p.key)} alt="" width={p.w} height={p.h} />
                ) : <div className="ph-empty">{id}</div>}
                <div className="fields">
                  <code>photo:{id} · {p.w}×{p.h}</code>
                  <label className="field"><span>설명</span><input type="text" value={p.cap ?? ""} maxLength={120} placeholder="한 줄 설명 (비워 두면 표시하지 않아요)" onChange={(e) => setPhotos((x) => ({ ...x, [id]: { ...p, cap: e.target.value } }))} /></label>
                  <label className="field"><span>EXIF</span><input type="text" value={p.exif ?? ""} maxLength={120} placeholder="파일에서 읽은 촬영 정보" onChange={(e) => setPhotos((x) => ({ ...x, [id]: { ...p, exif: e.target.value } }))} /></label>
                  <div className="btn-row" style={{ alignItems: "center" }}>
                    <label className="check"><input type="checkbox" checked={!!p.showExif} onChange={(e) => setPhotos((x) => ({ ...x, [id]: { ...p, showExif: e.target.checked } }))} />EXIF 보이기</label>
                    {!board && <label className="check"><input type="radio" name="cover" checked={isCover} onChange={() => setCover(p)} />표지</label>}
                    <button type="button" className="linkish" onClick={() => insert(`![](photo:${id})`)}>본문에 넣기</button>
                    <button type="button" className="linkish" onClick={() => { taken.current.delete(id); setPhotos((x) => { const n = { ...x }; delete n[id]; return n; }); removeFromBody(id); if (isCover) setCover(undefined); }}>빼기</button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <span style={{ marginTop: 16 }}>첨부 파일</span>
      <small className="hint">PDF, 회로도, STL, 코드 묶음 등. {board ? "하나에 20MB까지" : "하나에 200MB까지"}, 글 아래 &ldquo;받기&rdquo;로 내려받아요.</small>
      <label className="btn quiet" style={{ justifySelf: "start", cursor: "pointer" }}>
        파일 고르기
        <input type="file" multiple hidden onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ""; }} />
      </label>
      {files.length > 0 && (
        <div className="files">
          {files.map((f) => (
            <div key={f.key}><span>{f.name}</span><span className="size num">{f.type} · {f.size}</span><button type="button" onClick={() => setFiles((x) => x.filter((y) => y.key !== f.key))}>빼기</button></div>
          ))}
        </div>
      )}
    </div>
  );
}
