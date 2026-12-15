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

// Same check the server uses when the AI doesn't tag the question.
const CODING_QUESTION_PATTERNS = [
  /\b(write|implement|code|create|complete|fix|refactor|optimi[sz]e)\b[^.?!\n]{0,60}\b(function|method|class|program|algorithm|script|query|snippet|component|hook|endpoint|solution|code)\b/i,
  /\bwrite\s+(some\s+|the\s+|a\s+)?(code|sql|pseudo-?code)\b/i,
];

export function looksLikeCodingQuestion(question) {
  if (!question) return false;
  return CODING_QUESTION_PATTERNS.some(p => p.test(question));
}
