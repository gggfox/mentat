import { v } from "convex/values";
import { Grade } from "./validators";

export const ReviewSource = { Mcp: "mcp" } as const;

export const reviewSourceValidator = v.literal(ReviewSource.Mcp);

export const MAX_ANSWER_TRANSCRIPT_LENGTH = 2000;

const GRADE_ORDER: readonly Grade[] = [Grade.Again, Grade.Hard, Grade.Good, Grade.Easy];

export function isEasier(grade: Grade, than: Grade): boolean {
  return GRADE_ORDER.indexOf(grade) > GRADE_ORDER.indexOf(than);
}
