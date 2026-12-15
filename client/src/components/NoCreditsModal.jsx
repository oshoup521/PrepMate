import React from 'react';

/**
 * Shown when someone tries to start (or keep answering in) an interview with
 * no interview credits left. Sends them to the packs page to pay.
 */
const NoCreditsModal = ({ open, isFreeUser = true, onBuy, onClose }) => {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center backdrop-blur-sm bg-black/50 p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="no-credits-title"
    >
      <div className="bg-white dark:bg-dark-muted rounded-2xl shadow-2xl w-full max-w-md max-h-[90dvh] overflow-y-auto">
        <div className="bg-gradient-to-r from-forest/10 to-sage/10 dark:from-forest/20 dark:to-sage/20 px-6 py-6 text-center border-b border-forest/10 dark:border-forest/20">
          <div className="w-12 h-12 rounded-full bg-forest/10 dark:bg-forest/20 flex items-center justify-center mx-auto mb-3">
            <svg className="w-6 h-6 text-forest dark:text-sage" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <h2 id="no-credits-title" className="text-lg font-bold text-light-text dark:text-dark-text">
            {isFreeUser ? "You've used your 3 free interviews" : "You're out of interview credits"}
          </h2>
          <p className="text-sm text-light-text/60 dark:text-dark-text/60 mt-1">
            {isFreeUser
              ? 'The free plan has 3 interviews with 10 questions each. Pick a pack to keep practising, with no question limit.'
              : 'Pick a pack to keep practising. Paid interviews have no question limit.'}
          </p>
        </div>
        <div className="px-6 py-5 flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-2.5 text-sm font-medium text-light-text dark:text-dark-text border border-light-border dark:border-dark-border rounded-lg hover:bg-light-bg dark:hover:bg-dark-bg transition-colors"
          >
            Not now
          </button>
          <button
            onClick={onBuy}
            className="flex-1 px-4 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-forest to-forest/90 hover:from-forest/90 hover:to-forest rounded-lg shadow-sm transition-all"
          >
            See packs
          </button>
        </div>
      </div>
    </div>
  );
};

export default NoCreditsModal;
