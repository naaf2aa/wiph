/** 글 반응 종류(서버와 화면이 같이 쓴다) */
/** [id, 그림]. 이름은 사전 reaction.<id> */
export const REACTIONS = [["like", "👍"], ["love", "❤️"], ["wow", "😮"], ["think", "🤔"], ["thanks", "🙏"]] as const;
export type ReactionId = (typeof REACTIONS)[number][0];
export const isReaction = (v: unknown): v is ReactionId => REACTIONS.some(([k]) => k === v);
