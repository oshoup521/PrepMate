import React, { useEffect, useMemo, useState } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { keymap } from '@codemirror/view';
import { Prec } from '@codemirror/state';
import { python } from '@codemirror/lang-python';
import { javascript } from '@codemirror/lang-javascript';
import { java } from '@codemirror/lang-java';
import { cpp } from '@codemirror/lang-cpp';
import { go } from '@codemirror/lang-go';
import { sql } from '@codemirror/lang-sql';
import {
  CODE_LANGUAGES,
  MAX_CODE_ANSWER_LENGTH,
  loadPreferredLanguage,
  savePreferredLanguage,
} from '../utils/codeAnswer';

const languageExtension = (id) => {
  switch (id) {
    case 'python': return python();
    case 'javascript': return javascript();
    case 'typescript': return javascript({ typescript: true });
    case 'java': return java();
    case 'cpp': return cpp();
    case 'go': return go();
    case 'sql': return sql();
    default: return python();
  }
};

const useIsDark = () => {
  const [isDark, setIsDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    const observer = new MutationObserver(() =>
      setIsDark(document.documentElement.classList.contains('dark')));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);
  return isDark;
};

/**
 * Code editor shown instead of the chat box when the question asks for code.
 * Sends the code and its language; Ctrl/Cmd+Enter submits, Enter adds a line.
 */
const CodeAnswerEditor = ({ onSubmit, onSwitchToText, disabled }) => {
  // Phones have little room once the keyboard is open, so keep the editor shorter there.
  const [isSmallScreen] = useState(() => typeof window !== 'undefined' && window.matchMedia?.('(max-width: 640px)').matches);
  const [code, setCode] = useState('');
  const [language, setLanguage] = useState(loadPreferredLanguage);
  const isDark = useIsDark();

  const tooLong = code.length > MAX_CODE_ANSWER_LENGTH;
  const canSubmit = !disabled && code.trim().length > 0 && !tooLong;

  const submit = () => {
    if (!canSubmit) return false;
    onSubmit(code, language);
    setCode('');
    return true;
  };

  const extensions = useMemo(() => [
    languageExtension(language),
    Prec.highest(keymap.of([{ key: 'Mod-Enter', run: () => { submit(); return true; } }])),
  ], [language, code, disabled]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleLanguageChange = (e) => {
    setLanguage(e.target.value);
    savePreferredLanguage(e.target.value);
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          <label htmlFor="code-language" className="text-xs font-medium text-light-text/70 dark:text-dark-text/70">
            Language
          </label>
          <select
            id="code-language"
            value={language}
            onChange={handleLanguageChange}
            disabled={disabled}
            className="text-sm rounded-lg border border-light-border dark:border-dark-border bg-light-bg dark:bg-dark-bg text-light-text dark:text-dark-text px-2 py-1 focus:outline-none focus:ring-2 focus:ring-forest/20 dark:focus:ring-sage/20"
          >
            {CODE_LANGUAGES.map(l => (
              <option key={l.id} value={l.id}>{l.label}</option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={onSwitchToText}
          className="text-xs text-forest dark:text-sage hover:underline"
        >
          Answer in text instead
        </button>
      </div>

      <div className={`rounded-xl overflow-hidden border ${tooLong ? 'border-red-400' : 'border-light-border dark:border-dark-border'} ${disabled ? 'opacity-60' : ''}`}>
        <CodeMirror
          value={code}
          onChange={setCode}
          height={isSmallScreen ? '160px' : '220px'}
          theme={isDark ? 'dark' : 'light'}
          extensions={extensions}
          editable={!disabled}
          placeholder="Write your code here..."
          basicSetup={{ lineNumbers: true, foldGutter: false, highlightActiveLine: true, autocompletion: false }}
        />
      </div>

      <div className="flex items-center justify-between gap-3 mt-2">
        <span className={`text-xs ${tooLong ? 'text-red-500' : 'text-light-text/40 dark:text-dark-text/40'}`}>
          {code.length}/{MAX_CODE_ANSWER_LENGTH} · Ctrl+Enter to send
        </span>
        <button
          type="button"
          onClick={submit}
          disabled={!canSubmit}
          className={`min-h-[40px] rounded-xl font-medium px-4 sm:px-6 transition-all duration-200 ${
            canSubmit
              ? 'bg-gradient-to-r from-forest to-forest/90 hover:from-forest/90 hover:to-forest text-white hover:shadow-lg'
              : 'bg-gray-200 dark:bg-gray-700 text-gray-400 cursor-not-allowed'
          }`}
        >
          {disabled ? 'Please wait...' : 'Submit code'}
        </button>
      </div>
    </div>
  );
};

export default CodeAnswerEditor;
