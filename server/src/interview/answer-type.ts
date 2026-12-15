/**
 * How a candidate is expected to answer a question: in prose, or by writing code.
 *
 * The interviewer model tags each streamed question with a final
 * `ANSWER_TYPE: code|text` line in its (hidden) answer key. The tag is only a
 * hint: the question's wording decides (see decideAnswerType).
 */
export type AnswerType = 'text' | 'code';

const ANSWER_TYPE_LINE = /^\s*ANSWER_TYPE:\s*(code|text)\s*$/im;

// A clear request to write code: "write a function", "implement a method that...",
// "write a SQL query", "can you code it up", "Implement LRU cache with O(1) get".
const CODING_QUESTION_PATTERNS: RegExp[] = [
  /\b(write|implement|code|create|complete|fix|refactor|optimi[sz]e)\b[^.?!\n]{0,60}\b(function|method|class|program|algorithm|script|query|snippet|component|hook|endpoint|solution|code)\b/i,
  /\bwrite\s+(some\s+|the\s+|a\s+|your\s+)?(code|sql|pseudo-?code)\b/i,
  // An order or a request to implement or code something, at the start of a sentence
  // or after "can/could you", "please", "now" or "go ahead and"
  /(^|[.!?:]\s+|\b(can|could)\s+you\s+|\bplease\s+|\bnow\s+|\bgo ahead and\s+)(write|implement|code(\s+up)?)\b/i,
  /\bshow\s+(me\s+)?(the|your)\s+code\b/i,
];

// Wording that asks the candidate to talk through something, not write it.
const DISCUSSION_PATTERNS: RegExp[] = [
  /\bhow\s+(would|do|did|will|can|should)\s+you\b/i,
  /\b(explain|describe|discuss|compare|walk\s+me\s+through|talk\s+(me\s+)?through|tell\s+me)\b/i,
  /\b(what|why|when)\s+(is|are|was|were|would|do|does|did|should)\b/i,
  /\b(approach|strategy|trade-?offs?|pros\s+and\s+cons)\b/i,
];

export function looksLikeCodingQuestion(question: string | undefined | null): boolean {
  if (!question) return false;
  return CODING_QUESTION_PATTERNS.some(p => p.test(question));
}

export function looksLikeDiscussionQuestion(question: string | undefined | null): boolean {
  if (!question) return false;
  return DISCUSSION_PATTERNS.some(p => p.test(question));
}

/**
 * Decide whether to open the code editor. The question's own wording wins:
 * a clear request to write code is code, and a "how would you approach..." or
 * "explain..." question is text even when the model tagged it as code (it
 * often does when a language is named). Unclear questions get the text box,
 * which has a one-tap switch to the editor.
 */
export function decideAnswerType(question: string | undefined | null, modelTag?: AnswerType | null): AnswerType {
  if (looksLikeCodingQuestion(question)) return 'code';
  if (modelTag === 'code' && !looksLikeDiscussionQuestion(question)) return 'code';
  return 'text';
}

/** Strip the ANSWER_TYPE tag from an answer key and decide the answer type. */
export function resolveAnswerType(
  question: string,
  rawContext: string | undefined | null,
): { context: string; answerType: AnswerType } {
  const context = rawContext ?? '';
  const match = context.match(ANSWER_TYPE_LINE);
  const cleaned = context.replace(ANSWER_TYPE_LINE, '').trim();
  const modelTag = match ? (match[1].toLowerCase() as AnswerType) : null;
  return { context: cleaned, answerType: decideAnswerType(question, modelTag) };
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
