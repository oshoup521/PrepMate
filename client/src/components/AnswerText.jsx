import React from 'react';
import { getLanguageLabel, parseFencedCode } from '../utils/codeAnswer';

/**
 * Shows a candidate's answer: plain text as before, or a code answer
 * (stored as a fenced block) in a monospace block with its language.
 */
const AnswerText = ({ text, className = '', codeClassName = '' }) => {
  const fenced = parseFencedCode(text);

  if (!fenced) {
    return <p className={`whitespace-pre-wrap ${className}`}>{text}</p>;
  }

  return (
    <div className={`text-left ${codeClassName}`}>
      {fenced.language && (
        <div className="text-[11px] uppercase tracking-wide opacity-70 mb-1">
          {getLanguageLabel(fenced.language)}
        </div>
      )}
      <pre className="font-mono text-[13px] leading-relaxed whitespace-pre overflow-x-auto rounded-lg bg-black/20 dark:bg-black/30 px-3 py-2">
        <code>{fenced.code}</code>
      </pre>
    </div>
  );
};

export default AnswerText;
