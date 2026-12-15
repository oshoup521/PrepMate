import React from 'react';
import { Link } from 'react-router-dom';
import { FREE_INTERVIEWS, FREE_QUESTIONS_PER_INTERVIEW, isFreeUser, interviewsLeft } from '../utils/plan';

/** Plan summary for the dashboard: what's left and what the free plan includes. */
const PlanCard = ({ user, stacked = false }) => {
  if (!user) return null;
  const free = isFreeUser(user);
  const left = interviewsLeft(user);
  const out = left === 0;

  return (
    <div className={`card p-5 sm:p-6 flex flex-col gap-4 ${stacked ? '' : 'mb-8 sm:mb-10 sm:flex-row sm:items-center sm:gap-6'} ${
      out ? 'border-amber-300 dark:border-amber-700/60' : ''
    }`}>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <span className={`text-[11px] font-bold uppercase tracking-widest ${out ? 'text-amber-600 dark:text-amber-400' : 'text-forest dark:text-sage'}`}>
            {free ? 'Free plan' : 'Your interviews'}
          </span>
        </div>
        <p className="text-lg font-semibold text-light-text dark:text-dark-text">
          {free
            ? (out ? `You've used all ${FREE_INTERVIEWS} free interviews` : `${left} of ${FREE_INTERVIEWS} free interviews left`)
            : (out ? 'No interviews left' : `${left} interview${left === 1 ? '' : 's'} left`)}
        </p>
        <p className="text-sm text-light-text/60 dark:text-dark-text/60 mt-0.5">
          {free
            ? `Each free interview has up to ${FREE_QUESTIONS_PER_INTERVIEW} questions. One is used when you answer its first question.`
            : 'Paid interviews have no question limit. Credits never expire.'}
        </p>
        {free && (
          <div className="flex gap-1.5 mt-3" aria-hidden="true">
            {Array.from({ length: FREE_INTERVIEWS }).map((_, i) => (
              <span
                key={i}
                className={`h-1.5 w-10 rounded-full ${i < FREE_INTERVIEWS - left ? 'bg-light-border dark:bg-dark-border' : 'bg-forest dark:bg-sage'}`}
              />
            ))}
          </div>
        )}
      </div>
      <Link
        to="/upgrade"
        className={`inline-flex items-center justify-center rounded-xl px-5 py-2.5 text-sm font-semibold transition-colors flex-shrink-0 ${
          out || free
            ? 'bg-forest text-white hover:bg-forest-700 dark:bg-sage dark:text-forest-900 dark:hover:bg-sage-700'
            : 'border border-forest/30 dark:border-sage/30 text-forest dark:text-sage hover:bg-forest/5 dark:hover:bg-sage/10'
        }`}
      >
        {out ? 'See packs' : free ? 'Get more interviews' : 'Buy more'}
      </Link>
    </div>
  );
};

export default PlanCard;
