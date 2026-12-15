/**
 * How a candidate is expected to answer a question: in prose, or by writing code.
 *
 * The interviewer model tags each streamed question with a final
 * `ANSWER_TYPE: code|text` line in its (hidden) answer key. When the tag is
 * missing, a keyword check on the question text decides instead.
 */
export type AnswerType = 'text' | 'code';

const ANSWER_TYPE_LINE = /^\s*ANSWER_TYPE:\s*(code|text)\s*$/im;

// "write a function", "implement a method that...", "write a SQL query", "code a solution"
const CODING_QUESTION_PATTERNS: RegExp[] = [
  /\b(write|implement|code|create|complete|fix|refactor|optimi[sz]e)\b[^.?!\n]{0,60}\b(function|method|class|program|algorithm|script|query|snippet|component|hook|endpoint|solution|code)\b/i,
  /\bwrite\s+(some\s+|the\s+|a\s+)?(code|sql|pseudo-?code)\b/i,
];

export function looksLikeCodingQuestion(question: string | undefined | null): boolean {
  if (!question) return false;
  return CODING_QUESTION_PATTERNS.some(p => p.test(question));
}

/** Strip the ANSWER_TYPE tag from an answer key and decide the answer type. */
export function resolveAnswerType(
  question: string,
  rawContext: string | undefined | null,
): { context: string; answerType: AnswerType } {
  const context = rawContext ?? '';
  const match = context.match(ANSWER_TYPE_LINE);
  const cleaned = context.replace(ANSWER_TYPE_LINE, '').trim();
  if (match) {
    return { context: cleaned, answerType: match[1].toLowerCase() as AnswerType };
  }
  return { context: cleaned, answerType: looksLikeCodingQuestion(question) ? 'code' : 'text' };
}

/** Normalise an answer type sent by the client. Anything unknown is plain text. */
export function normalizeAnswerType(value: unknown): AnswerType {
  return value === 'code' ? 'code' : 'text';
}

/** Keep only a short, safe language label for prompts (e.g. "Python", "C++"). */
export function normalizeLanguage(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return /^[A-Za-z0-9+#. -]{1,30}$/.test(trimmed) ? trimmed : undefined;
}

/** Extra grading instructions when the candidate answered with code. */
export function buildCodeReviewBlock(answerType: AnswerType, language?: string): string {
  if (answerType !== 'code') return '';
  const lang = language ? ` in ${language}` : '';
  return `\n\nThe candidate answered with code${lang}, written in an editor without running it. Grade it the way a coding interviewer reviews code on a whiteboard:
- Correctness: does it solve the problem as asked, and would it work if run?
- Edge cases: empty or null input, single element, duplicates, very large input, invalid values.
- Complexity: state the time and space complexity you see, and whether a better approach exists.
- Readability: clear names and structure.
Don't take marks off for small syntax slips when the logic is clearly right. In the feedback, mention the complexity and the most important missed edge case, if any.`;
}
