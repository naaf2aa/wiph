// 게시판 글쓰기 칸의 처음 값(datetime-local, 사이트 시간대)
import { toLocalInput, type Zone } from "./zone";

export function formTimes(z: Zone) {
  const now = Date.now();
  return { minPub: toLocalInput(z, now), defaultPub: toLocalInput(z, now + 86400000), defaultExp: toLocalInput(z, now + 6 * 3600000) };
}
