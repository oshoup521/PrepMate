import React, { useState } from 'react';

export const MAX_SETUP_TEXT = 4000;

export const EXPERIENCE_OPTIONS = [
  {
    id: 'fresher',
    title: 'Fresher',
    description: 'Student or recent graduate',
    detail: 'DSA basics, CS fundamentals, your projects and an HR round',
    difficulty: 'beginner',
  },
  {
    id: 'junior',
    title: '1 to 3 years',
    description: 'Early in your career',
    detail: 'Practical, job-level questions and your recent work',
    difficulty: 'intermediate',
  },
  {
    id: 'experienced',
    title: '3+ years',
    description: 'Switching to a senior role',
    detail: 'Deep dives on your projects, system design and trade-offs',
    difficulty: 'advanced',
  },
];

export const experienceLabel = (id) => EXPERIENCE_OPTIONS.find(o => o.id === id)?.title || '';

/** Experience level picker, shown between the role and difficulty pickers. */
export const ExperiencePicker = ({ value, onChange }) => (
  <div>
    <h3 className="text-lg font-semibold text-light-text dark:text-dark-text mb-1">
      Your experience
    </h3>
    <p className="text-sm text-light-text/60 dark:text-dark-text/60 mb-4">
      Questions and grading follow this, like a real interview for your level.
    </p>
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3" role="radiogroup" aria-label="Your experience">
      {EXPERIENCE_OPTIONS.map(option => {
        const selected = value === option.id;
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(selected ? '' : option.id)}
            className={`relative text-left p-4 rounded-xl border-2 transition-all duration-200
              ${selected
                ? 'border-forest dark:border-sage bg-forest/5 dark:bg-sage/10 shadow-sm'
                : 'border-light-border dark:border-dark-border bg-white dark:bg-dark-muted hover:border-forest/50 dark:hover:border-sage/50'}`}
          >
            {selected && (
              <span className="absolute top-2.5 right-2.5 w-5 h-5 bg-forest dark:bg-sage rounded-full flex items-center justify-center">
                <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                </svg>
              </span>
            )}
            <span className={`block font-semibold text-sm ${selected ? 'text-forest dark:text-sage' : 'text-light-text dark:text-dark-text'}`}>
              {option.title}
            </span>
            <span className="block text-xs text-light-text/60 dark:text-dark-text/60 mt-0.5">{option.description}</span>
            <span className="block text-xs text-light-text/80 dark:text-dark-text/80 mt-2 pr-4">{option.detail}</span>
          </button>
        );
      })}
    </div>
  </div>
);

const TABS = [
  { id: 'jd', label: 'Job description', placeholder: 'Paste the job description: role, skills, responsibilities…' },
  { id: 'resume', label: 'Resume', placeholder: 'Paste your resume text: projects, experience, skills…' },
];

/** Optional JD / resume paste. Collapsed by default so setup stays quick. */
export const TailorPanel = ({ jobDescription, onJobDescription, resumeText, onResumeText }) => {
  const filled = !!(jobDescription.trim() || resumeText.trim());
  const [open, setOpen] = useState(filled);
  const [tab, setTab] = useState('jd');
  const value = tab === 'jd' ? jobDescription : resumeText;
  const setValue = tab === 'jd' ? onJobDescription : onResumeText;
  const current = TABS.find(t => t.id === tab);
  const count = value.length;

  return (
    <div className="rounded-xl border border-light-border dark:border-dark-border">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left"
      >
        <span>
          <span className="block font-semibold text-sm text-light-text dark:text-dark-text">
            Tailor to a job <span className="font-normal text-light-text/50 dark:text-dark-text/50">(optional)</span>
          </span>
          <span className="block text-xs text-light-text/60 dark:text-dark-text/60 mt-0.5">
            {filled
              ? [jobDescription.trim() && 'Job description added', resumeText.trim() && 'Resume added'].filter(Boolean).join(' · ')
              : 'Paste a job description or your resume, and questions will be about that job and your projects.'}
          </span>
        </span>
        <svg className={`w-4 h-4 flex-shrink-0 text-light-text/50 dark:text-dark-text/50 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open && (
        <div className="px-4 pb-4">
          <div className="flex gap-1 p-1 rounded-lg bg-light-bg dark:bg-dark-bg mb-3" role="tablist">
            {TABS.map(t => {
              const active = t.id === tab;
              const hasText = !!(t.id === 'jd' ? jobDescription : resumeText).trim();
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(t.id)}
                  className={`flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors
                    ${active ? 'bg-white dark:bg-dark-muted text-forest dark:text-sage shadow-sm' : 'text-light-text/70 dark:text-dark-text/70'}`}
                >
                  {t.label}{hasText ? ' ✓' : ''}
                </button>
              );
            })}
          </div>
          <label className="sr-only" htmlFor="tailor-text">{current.label}</label>
          <textarea
            id="tailor-text"
            value={value}
            onChange={e => setValue(e.target.value.slice(0, MAX_SETUP_TEXT))}
            placeholder={current.placeholder}
            rows={7}
            className="w-full rounded-lg border border-light-border dark:border-dark-border bg-white dark:bg-dark-bg px-3 py-2 text-base sm:text-sm text-light-text dark:text-dark-text placeholder:text-light-text/40 dark:placeholder:text-dark-text/40 focus:outline-none focus:ring-2 focus:ring-forest/40 dark:focus:ring-sage/40 resize-y"
          />
          <div className="mt-1 flex items-center justify-between text-[11px] text-light-text/50 dark:text-dark-text/50">
            <span>Only used for your interview. Plain text works best.</span>
            <span className={count >= MAX_SETUP_TEXT ? 'text-amber-600 dark:text-amber-400' : ''}>
              {count} / {MAX_SETUP_TEXT}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
