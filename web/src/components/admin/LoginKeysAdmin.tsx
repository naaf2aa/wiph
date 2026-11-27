"use client";

import { useState, type ReactNode } from "react";

type P = "google" | "kakao" | "naver";
type St = Record<P, { on: boolean; source: "env" | "admin" | null; clientId: string; at?: string }>;
const NAME: Record<P, string> = { google: "Google", kakao: "카카오", naver: "네이버" };

/** 복사 단추가 붙은 값 */
function Copy({ v }: { v: string }) {
  const [ok, setOk] = useState(false);
  return (
    <span className="lk-copy">
      <code>{v}</code>
      <button type="button" className="btn quiet" onClick={() => navigator.clipboard?.writeText(v).then(() => { setOk(true); setTimeout(() => setOk(false), 1500); })}>{ok ? "복사함" : "복사"}</button>
    </span>
  );
}

/* 관리 > 로그인: 수단마다 ① 지금 상태 ② 차근차근 안내(접어 둠) ③ 키 넣기 ④ 시험 방법 */
export function LoginKeysAdmin({ init, site, callbacks }: { init: St; site: { name: string; url: string; privacy: string }; callbacks: Record<P, string> }) {
  const [st, setSt] = useState(init);
  const host = new URL(site.url).hostname;
  const guides: Record<P, { time: string; steps: ReactNode[]; idLabel: string; secretLabel: string; idPh: string }> = {
    google: {
      time: "15분쯤",
      idLabel: "클라이언트 ID", secretLabel: "클라이언트 보안 비밀번호", idPh: "123456789-abc….apps.googleusercontent.com",
      steps: [
        <>컴퓨터에서 <a href="https://console.cloud.google.com/" target="_blank" rel="noopener noreferrer">Google Cloud 콘솔</a>을 열고 내 Google 계정으로 로그인해요. 처음이면 약관 동의만 하면 돼요. <b>결제 정보는 넣지 않아도 돼요</b>(로그인 앱은 무료예요).</>,
        <>맨 위 왼쪽의 프로젝트 고르는 칸 → <b>새 프로젝트</b>를 눌러요. 이름은 아무거나(예: <b>{site.name}</b>) 넣고 <b>만들기</b>. 만든 뒤 위쪽 칸에서 그 프로젝트가 골라져 있는지 확인해요.</>,
        <>왼쪽 메뉴(☰) → <b>API 및 서비스</b> → <b>OAuth 동의 화면</b>으로 가요. &ldquo;Google 인증 플랫폼&rdquo; 화면이 나오면 <b>시작하기</b>를 눌러요.
          <ul>
            <li>앱 이름: <b>{site.name}</b> (로그인할 때 방문자에게 보여요)</li>
            <li>사용자 지원 이메일: 내 메일</li>
            <li>대상: <b>외부</b></li>
            <li>연락처 정보: 내 메일 → 정책 동의 → <b>만들기</b></li>
          </ul>
        </>,
        <>왼쪽의 <b>클라이언트</b> → <b>클라이언트 만들기</b>를 눌러요.
          <ul>
            <li>애플리케이션 유형: <b>웹 애플리케이션</b></li>
            <li>이름: 아무거나(예: 블로그)</li>
            <li><b>승인된 리디렉션 URI</b> → URI 추가 → 아래 주소를 그대로 붙여 넣어요.<br /><Copy v={callbacks.google} /></li>
            <li>&ldquo;승인된 자바스크립트 원본&rdquo;은 비워 둬요 → <b>만들기</b></li>
          </ul>
        </>,
        <>창에 나온 <b>클라이언트 ID</b>와 <b>클라이언트 보안 비밀번호</b>를 아래 칸에 붙여 넣고 저장해요. 창을 닫았다면 클라이언트 목록에서 이름을 누르면 다시 볼 수 있어요.</>,
        <>마지막으로 왼쪽의 <b>대상</b> → 게시 상태의 <b>앱 게시</b> → <b>확인</b>을 눌러 &ldquo;프로덕션&rdquo;으로 바꿔요. <b>이걸 안 하면 &ldquo;테스트 사용자&rdquo;로 등록한 사람만 로그인할 수 있어요.</b> 이 사이트는 이메일과 기본 정보만 받아서 Google 심사 없이 바로 게시돼요.</>,
        <>앱 로고는 올리지 않는 걸 권해요. 로고를 올리면 Google의 브랜드 인증 심사(며칠)를 거쳐야 해요.</>,
      ],
    },
    kakao: {
      time: "15분쯤",
      idLabel: "REST API 키", secretLabel: "Client Secret 코드", idPh: "영문·숫자 32자",
      steps: [
        <><a href="https://developers.kakao.com/" target="_blank" rel="noopener noreferrer">카카오 개발자 사이트</a>에 카카오 계정으로 로그인해요. 처음이면 개발자 등록(약관 동의, 이메일 확인)을 해요.</>,
        <>위쪽 <b>내 애플리케이션</b> → <b>애플리케이션 추가하기</b>. 앱 이름은 <b>{site.name}</b>, 회사명은 개인이면 내 이름을 넣어요.</>,
        <>만든 앱을 눌러 들어가서 <b>플랫폼</b>(앱 설정 아래) → <b>Web 플랫폼 등록</b> → 사이트 도메인에 아래 주소를 넣어요.<br /><Copy v={site.url} /></>,
        <><b>카카오 로그인</b>(제품 설정 아래) 메뉴에서
          <ul>
            <li>활성화 설정 <b>ON</b></li>
            <li><b>OpenID Connect 활성화 ON</b> (꼭 켜야 해요. 안 켜면 로그인이 실패해요)</li>
            <li><b>Redirect URI 등록</b> → 아래 주소를 넣어요.<br /><Copy v={callbacks.kakao} /></li>
          </ul>
        </>,
        <>같은 카카오 로그인 아래 <b>보안</b> → Client Secret <b>코드 생성</b> → 활성화 상태를 <b>사용함</b>으로 바꿔요.</>,
        <>동의항목은 따로 켜지 않아도 돼요. 이 사이트는 카카오 회원 번호만 받아요(이메일은 비즈 앱만 받을 수 있어서 받지 않아요).</>,
        <><b>앱 키</b>(앱 설정 아래)의 <b>REST API 키</b>와 방금 만든 <b>Client Secret 코드</b>를 아래 칸에 넣고 저장해요.</>,
        <>메뉴 이름과 위치는 카카오가 바꿀 수 있어요. 찾기 어려우면 왼쪽 메뉴에서 &ldquo;카카오 로그인&rdquo;, &ldquo;플랫폼&rdquo;, &ldquo;앱 키&rdquo;를 찾아요.</>,
      ],
    },
    naver: {
      time: "10분(검수는 며칠)",
      idLabel: "Client ID", secretLabel: "Client Secret", idPh: "네이버가 준 Client ID",
      steps: [
        <><a href="https://developers.naver.com/apps/" target="_blank" rel="noopener noreferrer">네이버 개발자 센터</a>에 네이버 아이디로 로그인 → <b>Application</b> → <b>애플리케이션 등록</b>.</>,
        <>애플리케이션 이름: <b>{site.name}</b>. 사용 API: <b>네이버 로그인</b>. 제공 정보는 필수로 고를 것이 없어요(이메일은 &ldquo;추가&rdquo;로 두면 돼요).</>,
        <>로그인 오픈 API 서비스 환경 → <b>PC 웹</b> 추가
          <ul>
            <li>서비스 URL: <Copy v={site.url} /></li>
            <li>네이버 로그인 Callback URL: <Copy v={callbacks.naver} /></li>
          </ul>
          → <b>등록하기</b>
        </>,
        <>나온 <b>Client ID</b>와 <b>Client Secret</b>을 아래 칸에 넣고 저장해요.</>,
        <>처음에는 &ldquo;개발 중&rdquo; 상태라 <b>멤버 관리</b>에 등록한 아이디만 로그인할 수 있어요. 모두가 쓰게 하려면 앱 화면의 <b>검수 요청</b>을 해요(개인정보처리방침 주소로 <Copy v={site.privacy} />를 넣어요). 보통 며칠 걸려요.</>,
      ],
    },
  };
  return (
    <div className="lk">
      {(["google", "kakao", "naver"] as P[]).map((p) => <Card key={p} p={p} st={st[p]} g={guides[p]} host={host} onSaved={setSt} />)}
      <section className="admin-box">
        <h2>잘 되는지 시험하기</h2>
        <ol className="lk-steps">
          <li>브라우저의 <b>시크릿 창(비공개 창)</b>을 열어요. 지금 창에서 시험하면 관리자 로그인이 풀려요.</li>
          <li>시크릿 창에서 <Copy v={`${site.url}/login`} /> 로 가서 새로 켠 로그인 단추를 눌러요.</li>
          <li>닉네임 정하는 화면이 나오면 성공이에요. 시험으로 만든 회원은 관리 &gt; 회원에서 지울 수 있어요.</li>
          <li><b>도메인을 바꾸면</b> 각 개발자 화면의 리디렉션(Callback) 주소도 새 주소로 바꿔야 해요. 이 화면에 늘 지금 주소가 나와요.</li>
        </ol>
      </section>
    </div>
  );
}

function Card({ p, st, g, host, onSaved }: { p: P; st: St[P]; g: { time: string; steps: ReactNode[]; idLabel: string; secretLabel: string; idPh: string }; host: string; onSaved: (s: St) => void }) {
  const [id, setId] = useState(st.clientId);
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ t: string; err?: boolean } | null>(null);
  const send = async (body: Record<string, unknown>, ok: string) => {
    setBusy(true); setMsg(null);
    const r = await fetch("/api/admin/login-keys", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ provider: p, ...body }) });
    const j = await r.json().catch(() => ({ error: "서버 응답을 읽지 못했어요." }));
    setBusy(false);
    if (!r.ok) { setMsg({ t: j.error ?? "저장하지 못했어요.", err: true }); return; }
    onSaved(j); setSecret(""); setMsg({ t: ok });
  };
  return (
    <section className="admin-box lk-card">
      <h2>{NAME[p]} 로그인 <span className={`state${st.on ? "" : " off"}`}>{st.on ? "켜짐" : "꺼짐"}</span></h2>
      {st.source === "env" ? (
        <p className="hint">설치 설정(Terraform)으로 켜져 있어요. 바꾸려면 설치 설정을 고쳐요.</p>
      ) : (
        <>
          <details className="lk-guide" open={!st.on}>
            <summary>{st.on ? "만드는 방법 다시 보기" : `${NAME[p]} 로그인 앱 만드는 방법`} <small className="hint">({g.time})</small></summary>
            <ol className="lk-steps">{g.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
          </details>
          <div className="form-row">
            <label className="field"><span>{g.idLabel}</span><input type="text" autoComplete="off" spellCheck={false} placeholder={g.idPh} value={id} onChange={(e) => setId(e.target.value.trim())} /></label>
            <label className="field"><span>{g.secretLabel}</span><input type="password" autoComplete="new-password" spellCheck={false} placeholder={st.on ? "바꿀 때만 넣어요" : "붙여 넣기"} value={secret} onChange={(e) => setSecret(e.target.value.trim())} /></label>
          </div>
          <p className="hint">시크릿은 암호화해서 저장하고, 저장한 뒤에는 화면에 다시 보여 주지 않아요. 이 사이트 주소: <b>{host}</b></p>
          <div className="btn-row">
            <button type="button" className="btn solid" disabled={busy || !id || (!st.on && !secret)} onClick={() => send({ clientId: id, secret }, `${NAME[p]} 로그인을 켰어요. 시크릿 창에서 시험해 보세요.`)}>{st.on ? "저장" : "저장하고 켜기"}</button>
            {st.on && <button type="button" className="btn quiet danger-text" disabled={busy} onClick={() => { if (confirm(`${NAME[p]} 로그인을 끌까요? 이미 가입한 회원은 패스키나 다른 수단으로 로그인해야 해요.`)) void send({ remove: true }, `${NAME[p]} 로그인을 껐어요.`); }}>끄기</button>}
          </div>
          {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.t}</p>}
        </>
      )}
    </section>
  );
}
