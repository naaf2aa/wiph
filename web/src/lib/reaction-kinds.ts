/** 글 반응 종류(서버와 화면이 같이 쓴다) */
export const REACTIONS = [["like", "👍", "좋아요"], ["love", "❤️", "멋져요"], ["wow", "😮", "놀라워요"], ["think", "🤔", "궁금해요"], ["thanks", "🙏", "고마워요"]] as const;
export type ReactionId = (typeof REACTIONS)[number][0];
export const isReaction = (v: unknown): v is ReactionId => REACTIONS.some(([k]) => k === v);
