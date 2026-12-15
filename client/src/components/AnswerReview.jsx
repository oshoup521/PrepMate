import React from 'react';

const scoreTone = (score) => {
  if (typeof score !== 'number') return { chip: 'bg-gray-100 text-gray-700 dark:bg-gray-700/60 dark:text-gray-200', bar: 'bg-gray-300 dark:bg-gray-600', label: 'Not graded' };
  if (score >= 8) return { chip: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300', bar: 'bg-emerald-500', label: 'Strong' };
  if (score >= 6) return { chip: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300', bar: 'bg-amber-500', label: 'Good, with gaps' };
  if (score >= 4) return { chip: 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300', bar: 'bg-orange-500', label: 'Needs work' };
  return { chip: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300', bar: 'bg-red-500', label: 'Off track' };
};

const Spinner = () => (
  <svg className="animate-spin h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" aria-hidden="true">
    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
  </svg>
);

/**
 * The interviewer's review of one answer, shown in full: score, what was said
 * about the answer, and what to improve. Earlier versions clipped the feedback
 * to two lines and never showed the improvement tips.
 */
const AnswerReview = ({ evaluating, streamingText, evaluation, timeTaken, formatTime }) => {
  if (evaluating) {
    return (
      <div className="w-full rounded-xl border border-forest/15 dark:border-sage/20 bg-forest/[0.03] dark:bg-sage/[0.04] px-4 py-3 text-left">
        <div className="flex items-center gap-2 text-xs font-semibold text-forest dark:text-sage">
          <Spinner />
          Reviewing your answer
        </div>
        {streamingText ? (
          <p className="mt-2 text-sm leading-relaxed text-light-text/80 dark:text-dark-text/80 whitespace-pre-wrap">
            {streamingText}
            <span className="inline-block w-0.5 h-3.5 bg-forest dark:bg-sage ml-0.5 align-middle animate-pulse" />
          </p>
        ) : null}
      </div>
    );
  }

  if (!evaluation) return null;
  const { score, feedback } = evaluation;
  const rawImprove = Array.isArray(evaluation.improvement_areas)
    ? evaluation.improvement_areas.join('\n')
    : String(evaluation.improvement_areas || '');
  // The server sends this placeholder when the model gave no tips; don't show it as advice.
  const improve = /^no structured improvement areas/i.test(rawImprove.trim()) ? '' : rawImprove.trim();
  const tone = scoreTone(score);
  const hasScore = typeof score === 'number';

  return (
    <div className="w-full rounded-xl border border-light-border dark:border-dark-border bg-white dark:bg-dark-muted shadow-sm text-left overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3">
        <div className="flex items-center gap-2">
          <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${tone.chip}`}>
            {hasScore ? `${score}/10` : 'Not graded'}
          </span>
          {hasScore && <span className="text-xs font-medium text-light-text/60 dark:text-dark-text/60">{tone.label}</span>}
        </div>
        {timeTaken !== undefined && formatTime && (
          <span className="text-xs font-mono text-light-text/50 dark:text-dark-text/50">Answered in {formatTime(timeTaken)}</span>
        )}
      </div>
      {hasScore && (
        <div className="mx-4 mt-2 h-1 rounded-full bg-light-border dark:bg-dark-border overflow-hidden" aria-hidden="true">
          <div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${Math.max(0, Math.min(10, score)) * 10}%` }} />
        </div>
      )}
      <div className="px-4 py-3 space-y-3">
        {feedback && (
          <div>
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-light-text/50 dark:text-dark-text/50 mb-1">Feedback</h4>
            <p className="text-sm leading-relaxed text-light-text dark:text-dark-text whitespace-pre-wrap">{feedback}</p>
          </div>
        )}
        {improve && (
          <div className="rounded-lg bg-forest/[0.05] dark:bg-sage/[0.07] px-3 py-2.5">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-forest dark:text-sage mb-1">How to improve</h4>
            <p className="text-sm leading-relaxed text-light-text/90 dark:text-dark-text/90 whitespace-pre-wrap">
              {improve}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default AnswerReview;
