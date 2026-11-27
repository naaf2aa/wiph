// 서울 일출·일몰(SunCalc 방식, 대기 굴절 -0.833°). 한국천문연구원 값과 2~3분 차이.
// 화면 모드 "자동"에서 쓴다. 테마 깜빡임을 막는 인라인 스크립트(theme-script.ts)에도 같은 식이 들어 있다.
export const SEOUL = [37.5665, 126.978] as const;

export function sunTimes(date: Date, lat: number, lng: number) {
  const rad = Math.PI / 180, e = rad * 23.4397, J0 = 0.0009;
  const fromJ = (j: number) => new Date((j + 0.5 - 2440588) * 86400000);
  const lw = rad * -lng, phi = rad * lat, d = date.getTime() / 86400000 - 0.5 + 2440588 - 2451545;
  const n = Math.round(d - J0 - lw / (2 * Math.PI)), ds = J0 + lw / (2 * Math.PI) + n;
  const M = rad * (357.5291 + 0.98560028 * ds);
  const L = M + rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) + rad * 102.9372 + Math.PI;
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const Jnoon = 2451545 + ds + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
  const w = Math.acos((Math.sin(-0.833 * rad) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec)));
  const a = J0 + (w + lw) / (2 * Math.PI) + n;
  const Jset = 2451545 + a + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
  return { rise: fromJ(Jnoon - (Jset - Jnoon)), set: fromJ(Jset) };
}

export function seoulIsDay(now = new Date()): boolean {
  const k = new Date(now.getTime() + 9 * 3600000);
  const noon = new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate(), 3, 0));
  const s = sunTimes(noon, SEOUL[0], SEOUL[1]);
  return now >= s.rise && now < s.set;
}

/** <head>에 넣는 스크립트: 화면을 그리기 전에 data-theme을 정한다. */
export const THEME_SCRIPT = `(function(){try{var m=localStorage.getItem('themeMode');var t;if(m==='light'||m==='dark'){t=m}else{var now=new Date(),k=new Date(now.getTime()+324e5),noon=new Date(Date.UTC(k.getUTCFullYear(),k.getUTCMonth(),k.getUTCDate(),3,0));var s=(${sunTimes.toString()})(noon,${SEOUL[0]},${SEOUL[1]});t=(now>=s.rise&&now<s.set)?'light':'dark'}document.documentElement.dataset.theme=t}catch(e){}})();`;

/** 기본 스킨용: 사용자가 라이트·다크를 골랐을 때만 정하고, 자동이면 기기 설정(prefers-color-scheme)을 따른다. */
export const THEME_SCRIPT_SYSTEM = `(function(){try{var m=localStorage.getItem('themeMode');if(m==='light'||m==='dark')document.documentElement.dataset.theme=m}catch(e){}})();`;

export const kstDate = (iso: string) => {
  const k = new Date(Date.parse(iso) + 9 * 3600000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${k.getUTCFullYear()}.${pad(k.getUTCMonth() + 1)}.${pad(k.getUTCDate())}`;
};
