import type { Metadata } from "next";
import { enabledProviders } from "@/lib/auth/providers";
import { SITE_HOST } from "@/site";
import { adsLive, getAds } from "@/lib/ads";
import { getSite } from "@/lib/brand";
import { fmtLongDay } from "@/lib/zone";
import { getZone } from "@/lib/zone-server";
import { getT } from "@/i18n/server";
import { DOCKER } from "@/lib/aws";

export const metadata: Metadata = { title: "개인정보처리방침" };

// 사이트 이름·운영자·연락처·시행일은 관리 > 사이트(없으면 site.config.json), 로그인 수단은 켜진 것만 적는다.
// 내용을 바꾸면 시행일을 새로 적고 7일 전에 공지한다.
// 이 문서는 개인 블로그·소규모 커뮤니티용 기본 틀이다. 운영 형태에 맞는지 설치하는 사람이 직접 확인해야 한다.
export default async function PrivacyPage() {
  const tp = await getT("public");
  const z = await getZone();
  const providers = await enabledProviders();
  const sv = await getSite();
  const effective = fmtLongDay(sv.privacyEffective, z);
  const ads = adsLive(await getAds().catch(() => ({})));
  return (
    <article className="page privacy">
      <h1>개인정보처리방침</h1>
      <div className="post-meta"><span>시행일 {effective}</span></div>
      <div className="prose">
        <p>{sv.name}({SITE_HOST}, 이하 &ldquo;사이트&rdquo;)는 회원의 개인정보를 아래와 같이 처리해요.</p>
        <h2>1. 수집하는 정보</h2>
        <ul>
          <li>패스키로 가입할 때: 패스키의 공개 열쇠와 자격 증명 번호, 만든 기기 종류(예: iPhone). 지문·얼굴 같은 생체 정보는 기기 밖으로 나오지 않아 사이트가 받지 않아요.</li>
          {providers.map((p) => <li key={p}>{tp(`provider.${p}`)}로 가입할 때: {tp(`provider.${p}`)} 계정 고유 번호, 이메일 주소{p === "google" ? "" : "(제공에 동의한 경우)"}</li>)}
          <li>가입할 때 직접 정하는 것: 닉네임</li>
          <li>보안 설정(OTP)이나 패스키를 만들 때: 인증 앱용 비밀키(암호화해서 저장), 복구 코드(되돌릴 수 없는 형태로 저장)</li>
          <li>AI 글쓰기를 연결할 때(선택): 회원이 직접 넣은 AI 서비스 API 키(암호화해서 저장, 끝 4자리만 화면에 보여요)</li>
          <li>새 글을 메일로 받을 때(선택, 회원이 아니어도 돼요): 메일 주소</li>
          <li>새 글을 브라우저 알림(웹 푸시)으로 받을 때(선택): 브라우저가 만든 알림 받을 주소와 암호화 열쇠. 이것만으로는 누구인지 알 수 없고, 로그인한 채로 켜면 회원 번호와 연결해 답글·언급 알림도 보내요.</li>
          <li>읽기 목록을 쓸 때(회원): 저장한 글 목록(나에게만 보여요)</li>
          <li>쪽지를 주고받을 때(회원): 쪽지 내용과 보낸 시각. 주고받은 두 사람만 볼 수 있고, 운영진도 내용을 보지 않아요</li>
          <li>투표·반응을 남길 때(회원): 고른 항목(누가 무엇을 골랐는지는 공개하지 않아요)</li>
          <li>이용하면서 자동으로 생기는 것: 접속 기록(IP 주소, 접속 시각, 브라우저 정보), 로그인 유지를 위한 쿠키</li>
        </ul>
        <p>로그인 서비스 계정의 이름, 생년월일, 연락처, 프로필 사진은 받지 않아요.</p>
        <h2>2. 쓰는 목적</h2>
        <ul><li>회원 확인과 로그인 유지</li><li>글과 댓글의 작성자 표시(닉네임만 공개)</li><li>스팸, 부정 이용 방지와 신고 처리</li><li>서비스 변경과 공지 안내</li><li>신청한 사람에게 새 글과 답글 알림 보내기(메일, 브라우저 알림)</li></ul>
        <p>방문 통계는 쿠키나 IP 주소 없이 화면별 조회 수와 끝까지 읽은 수만 세요.</p>
        <h2>3. 보관 기간과 지우는 방법</h2>
        <ul>
          <li>회원 정보는 탈퇴할 때까지 보관해요. 탈퇴하면 바로 보이지 않게 하고 30일 뒤 지워요.</li>
          <li>로그인 세션은 30일이 지나면 자동으로 지워져요.</li>
          <li>AI 연결의 API 키는 내 정보에서 지우거나 탈퇴하면 바로 지워요.</li>
          <li>메일 구독 주소는 메일의 &lsquo;그만 받기&rsquo;를 누르면 바로 지워요. 확인 메일의 버튼을 누르지 않은 신청은 3일 뒤 지워요.</li>
          <li>브라우저 알림 구독은 알림을 끄거나 브라우저가 구독을 없애면 지워요.</li>
          <li>쪽지는 보낸 날부터 1년이 지나면 자동으로 지워요.</li>
          <li>접속 기록은 통신비밀보호법에 따라 3개월 보관한 뒤 지워요.</li>
        </ul>
        <h2>4. 다른 곳에 주는 정보</h2>
        <p>회원의 개인정보를 다른 회사나 사람에게 주지 않아요. 법령에 따라 수사기관이 요청하는 경우만 예외예요.</p>
        <h2>5. 처리를 맡기는 곳</h2>
        <ul>
          {DOCKER ? <>
            <li>사이트를 올린 서버(운영자가 고른 호스팅 업체 또는 운영자의 장비): 회원 정보, 글, 사진과 파일 저장, 사이트 전송</li>
            <li>메일 발송 업체(구독 메일을 켠 경우, 운영자가 연결한 메일 서버): 구독 확인·새 글 알림 메일 발송</li>
          </> : <li>Amazon Web Services({(process.env.AWS_REGION ?? "ap-northeast-2") === "ap-northeast-2" ? "서울 리전" : process.env.AWS_REGION}): 회원 정보, 글, 사진과 파일 저장, 사이트 전송, 구독 메일 발송(Amazon SES)</li>}
          <li>브라우저 회사의 알림 서버(Google, Apple, Mozilla, Microsoft 등 구독한 브라우저에 따라): 브라우저 알림 전달. 알림 내용(글 제목, 댓글 앞부분)만 거쳐 가요.</li>
          {ads && <li>Google(애드센스): 광고 표시</li>}
        </ul>
        <p>{DOCKER ? "회원 정보와 글, 사진은 모두 이 서버에 저장해요. 해외 전송망(CDN)에 복사하지 않아요." : "회원 정보와 글, 사진은 모두 이 리전에 저장해요. 사이트를 빠르게 보여 주려고 공개된 글과 사진만 해외 전송망(CloudFront)에 잠시 복사될 수 있어요."}</p>
        <p>AI 글쓰기를 쓰면, 쓰는 사람이 고른 글·자료·요청이 그 사람이 연결한 AI 서비스(Anthropic, OpenAI, Google 중 하나)로 보내져요. 댓글 AI(추천 받기, AI로 쓰기)를 쓰면 그 글과 이미 공개된 댓글(닉네임 포함)도 함께 보내져요. 비밀글은 보내지 않아요. 운영자가 AI 회원(늘 &lsquo;AI 회원&rsquo; 표시가 붙는 댓글 회원)을 켜면, 그 회원이 댓글을 쓰려고 공개된 글과 댓글(닉네임 포함)을 운영자가 연결한 AI 서비스로 보내요. 운영자가 콘텐츠 정리(AI 정리)를 쓰면 공개된 글과 댓글의 요약(닉네임 포함)이 운영자가 연결한 AI 서비스로 보내지고, 쪽지와 비밀글은 보내지 않아요. 이 전송은 쓰는 사람의 API 키로, 그 사람의 요청에 따라 이루어져요. 운영자의 관리 화면에서 쓰는 자료는 비공개 저장소({DOCKER ? "이 서버" : "위 AWS 리전"})에 두고, 지우면 함께 지워요.</p>
        {ads && <>
          <h2>광고와 쿠키</h2>
          <p>이 사이트는 Google 애드센스로 광고를 보여 줘요. Google과 광고 파트너는 쿠키를 써서 이 사이트와 다른 사이트 방문 기록을 바탕으로 광고를 고를 수 있어요. 맞춤 광고는 <a href="https://adssettings.google.com/" rel="noopener" target="_blank">Google 광고 설정</a>에서 끌 수 있어요. Google이 정보를 쓰는 방법은 <a href="https://policies.google.com/technologies/partner-sites" rel="noopener" target="_blank">Google 파트너 사이트 정책</a>에서 볼 수 있어요. 관리·내 정보·로그인 화면에는 광고를 넣지 않아요.</p>
        </>}
        <h2>6. 회원의 권리</h2>
        <p>내 정보 화면에서 언제든 정보를 확인하고, 닉네임을 바꾸고, 탈퇴할 수 있어요. 그 밖의 요청은 아래 연락처로 보내 주세요.</p>
        <h2>7. 사진의 위치 정보</h2>
        <p>사진을 올리면 사진 파일에 담긴 위치 정보(GPS)는 저장하기 전에 자동으로 지워요.</p>
        <h2>8. 개인정보 보호책임자</h2>
        <p>운영자: {sv.operator} · 이메일: <a href={`mailto:${sv.contact}`}>{sv.contact}</a></p>
        <p>개인정보에 관한 문의, 열람·정정·삭제 요청은 위 이메일로 보내 주세요. 받은 날부터 10일 안에 답할게요.</p>
        <h2>9. 방침의 변경</h2>
        <p>이 방침을 바꾸면 시행 7일 전에 사이트 공지로 알려요. 회원에게 불리한 변경은 30일 전에 알려요.</p>
        <p>이 방침은 {effective}부터 시행해요.</p>
      </div>
    </article>
  );
}
