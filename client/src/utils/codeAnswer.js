// Helpers for answering coding questions in a code editor.
//
// A code answer is stored and sent as a fenced block ("```python\n...\n```"),
// so the grader, the interview summary and session history all see which
// language it was written in, and the UI can show it as code.

export const CODE_LANGUAGES = [
  { id: 'python', label: 'Python' },
  { id: 'javascript', label: 'JavaScript' },
  { id: 'typescript', label: 'TypeScript' },
  { id: 'java', label: 'Java' },
  { id: 'cpp', label: 'C++' },
  { id: 'go', label: 'Go' },
  { id: 'sql', label: 'SQL' },
];

export const DEFAULT_CODE_LANGUAGE = 'python';
const LANGUAGE_STORAGE_KEY = 'prepmate.codeLanguage';

// The server accepts answers up to 5000 characters; leave room for the fence.
export const MAX_CODE_ANSWER_LENGTH = 4900;

export function getLanguageLabel(id) {
  return CODE_LANGUAGES.find(l => l.id === id)?.label || id;
}

export function loadPreferredLanguage() {
  try {
    const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (CODE_LANGUAGES.some(l => l.id === saved)) return saved;
  } catch {
    // localStorage can be unavailable (private mode); fall back to the default
  }
  return DEFAULT_CODE_LANGUAGE;
}

export function savePreferredLanguage(id) {
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, id);
  } catch {
    // ignore
  }
}

export function fenceCode(code, languageId) {
  return '```' + languageId + '\n' + code.replace(/\s+$/, '') + '\n```';
}

/** Returns { language, code } when text is a single fenced code block, else null. */
export function parseFencedCode(text) {
  if (typeof text !== 'string') return null;
  const match = text.match(/^```([\w+#.-]*)\n([\s\S]*?)\n?```\s*$/);
  if (!match) return null;
  return { language: match[1] || '', code: match[2] };
}

// Same checks the server uses (server/src/interview/answer-type.ts).
// A clear request to write code.
const CODING_QUESTION_PATTERNS = [
  /\b(write|implement|code|create|complete|fix|refactor|optimi[sz]e)\b[^.?!\n]{0,60}\b(function|method|class|program|algorithm|script|query|snippet|component|hook|endpoint|solution|code)\b/i,
  /\bwrite\s+(some\s+|the\s+|a\s+|your\s+)?(code|sql|pseudo-?code)\b/i,
  /(^|[.!?:]\s+|\b(can|could)\s+you\s+|\bplease\s+|\bnow\s+|\bgo ahead and\s+)(write|implement|code(\s+up)?)\b/i,
  /\bshow\s+(me\s+)?(the|your)\s+code\b/i,
];

// Wording that asks the candidate to talk through something, not write it.
const DISCUSSION_PATTERNS = [
  /\bhow\s+(would|do|did|will|can|should)\s+you\b/i,
  /\b(explain|describe|discuss|compare|walk\s+me\s+through|talk\s+(me\s+)?through|tell\s+me)\b/i,
  /\b(what|why|when)\s+(is|are|was|were|would|do|does|did|should)\b/i,
  /\b(approach|strategy|trade-?offs?|pros\s+and\s+cons)\b/i,
];

export function looksLikeCodingQuestion(question) {
  if (!question) return false;
  return CODING_QUESTION_PATTERNS.some(p => p.test(question));
}

/**
 * Whether to open the code editor. The question's wording decides; the AI's
 * tag only counts when the question doesn't read as a talk-it-through one.
 * Anything unclear gets the text box, which has an "Answer with code" switch.
 */
export function decideAnswerMode(question, taggedType) {
  if (looksLikeCodingQuestion(question)) return 'code';
  if (taggedType === 'code' && !DISCUSSION_PATTERNS.some(p => p.test(question || ''))) return 'code';
  return 'text';
}
