/* 닉네임 글자(서버·브라우저 공용). 라틴(악센트 포함)·한글·숫자·밑줄은 늘 쓸 수 있고,
   중국어 사이트는 한자, 일본어 사이트는 한자·히라가나·가타카나를 더 쓸 수 있다.
   @멘션 찾기는 사이트 언어를 바꾼 뒤에도 옛 닉네임을 찾도록 모든 글자를 받는다 */
import type { Lang } from "@/i18n/core";

const BASE = "\\p{Script=Latin}\\p{Script=Hangul}0-9_";
const EXTRA: Partial<Record<Lang, string>> = { zh: "\\p{Script=Han}", ja: "\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}ー" };
const ALL = BASE + "\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}ー";
const chars = (lang: Lang) => BASE + (EXTRA[lang] ?? "");

/** 닉네임에 쓸 수 있는 글자만 있는지(길이는 따로) */
export const nickCharsOk = (v: string, lang: Lang) => new RegExp(`^[${chars(lang)}]+$`, "u").test(v);
/** 2~12자 + 글자 규칙 */
export const nickOk = (v: string, lang: Lang) => new RegExp(`^[${chars(lang)}]{2,12}$`, "u").test(v);
/** 본문에서 @닉네임 찾기(g) */
export const mentionRe = () => new RegExp(`@([${ALL}]{2,12})`, "gu");
/** 본문을 @닉네임 앞뒤로 나누기(split용, 잡은 덩어리는 홀수 번째) */
export const mentionSplitRe = () => new RegExp(`(@[${ALL}]{2,12})`, "gu");
/** 입력 중인 @낱말(끝에 붙은 것). 한글 자모도 받는다 */
export const mentionTypingRe = () => new RegExp(`(^|\\s)@([${ALL}ㄱ-ㅎㅏ-ㅣ]{0,12})$`, "u"); // i18n-ok 자모 범위
/** 다 쓴 닉네임 모양인지 */
export const mentionComplete = (q: string) => new RegExp(`^[${ALL}]{2,12}$`, "u").test(q);
