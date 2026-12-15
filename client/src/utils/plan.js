// One place for how the free plan works, so every screen says the same thing.
export const FREE_INTERVIEWS = 3;
export const FREE_QUESTIONS_PER_INTERVIEW = 10;
export const FREE_PLAN_LINE = `${FREE_INTERVIEWS} free interviews, ${FREE_QUESTIONS_PER_INTERVIEW} questions each`;

// Someone who has never bought a pack. Buying raises totalSessionCredits above the free 3.
export const isFreeUser = (user) => (user?.totalSessionCredits ?? FREE_INTERVIEWS) <= FREE_INTERVIEWS;

export const interviewsLeft = (user) => Math.max(0, user?.sessionCredits ?? 0);

export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Short counter text, e.g. "2 of 3 free left" or "12 interviews left".
export const creditsShortLabel = (user) => {
  const left = interviewsLeft(user);
  return isFreeUser(user) ? `${left} of ${FREE_INTERVIEWS} free left` : `${plural(left, 'interview')} left`;
};
