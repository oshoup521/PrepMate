import React, { useState, useEffect, useContext } from 'react';
import AuthContext from '../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import interviewService from '../services/interviewService';
import { LoadingPage, Button } from './LoadingSpinner';
import { showErrorToast } from '../utils/errorHandler';
import PlanCard from './PlanCard';
import NoCreditsModal from './NoCreditsModal';
import { interviewsLeft, isFreeUser } from '../utils/plan';

const Dashboard = () => {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [progressStats, setProgressStats] = useState({
    totalSessions: 0,
    completedSessions: 0,
    activeSessions: 0,
    inProgressSessions: 0,
    averageScore: null
  });
  const { currentUser, refreshUser } = useContext(AuthContext);
  const navigate = useNavigate();
  const [showPacks, setShowPacks] = useState(false);
  const [userChecked, setUserChecked] = useState(false);

  useEffect(() => {
    fetchDashboardData();
    // Fresh credit count, so the prompt below never runs on a stale cached user.
    Promise.resolve(refreshUser?.()).finally(() => setUserChecked(true));
  }, []);

  // No interviews left: show the packs once per sign-in session, e.g. right after
  // logging back in. "Not now" keeps it closed until the next session.
  useEffect(() => {
    if (!userChecked || !currentUser?.id) return;
    if (interviewsLeft(currentUser) > 0) return;
    const key = `packsPromptShown:${currentUser.id}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
    setShowPacks(true);
  }, [userChecked, currentUser]);

  const fetchDashboardData = async () => {
    try {
      setLoading(true);

      // Use allSettled so one failure doesn't block the other
      const [sessionsResult, progressResult] = await Promise.allSettled([
        interviewService.getUserSessions(),
        interviewService.getUserProgress()
      ]);

      if (sessionsResult.status === 'fulfilled') {
        setSessions(sessionsResult.value || []);
      } else {
        console.error('Failed to load sessions:', sessionsResult.reason);
        setSessions([]);
      }

      if (progressResult.status === 'fulfilled') {
        const progressData = progressResult.value;
        setProgressStats({
          totalSessions: Number(progressData?.totalSessions) || 0,
          completedSessions: Number(progressData?.completedSessions) || 0,
          activeSessions: Number(progressData?.activeSessions) || 0,
          inProgressSessions: Number(progressData?.inProgressSessions) || 0,
          averageScore: progressData?.averageScore != null ? Number(progressData.averageScore) : null
        });
      } else {
        console.error('Failed to load progress:', progressResult.reason);
      }

      if (sessionsResult.status === 'rejected' && progressResult.status === 'rejected') {
        showErrorToast('Failed to load dashboard data');
      }
    } catch (error) {
      console.error('Failed to fetch dashboard data:', error);
      showErrorToast('Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  };

  const handleStartInterview = () => {
    // With no interviews left, offer the packs here instead of the setup screen.
    if (currentUser && interviewsLeft(currentUser) === 0) {
      setShowPacks(true);
      return;
    }
    navigate('/interview');
  };

  const handleViewSession = (sessionId) => {
    navigate(`/session/${sessionId}`);
  };

  const handleContinueSession = (sessionId) => {
    navigate(`/interview?sessionId=${sessionId}`);
  };

  const formatDate = (dateString) => {
    if (!dateString) return '';
    return new Date(dateString).toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  const difficultyKey = (d) => {
    const v = (d || '').toLowerCase();
    if (v === 'beginner' || v === 'easy') return 'easy';
    if (v === 'advanced' || v === 'hard') return 'hard';
    return 'medium';
  };
  const difficultyLabel = (d) => {
    const v = (d || '').toLowerCase();
    if (!v) return 'Medium';
    return v.charAt(0).toUpperCase() + v.slice(1);
  };

  const getDifficultyColor = (difficulty) => {
    switch (difficulty?.toLowerCase()) {
      case 'easy': return 'bg-green-100 text-green-800 dark:bg-green-900/20 dark:text-green-300';
      case 'medium': return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/20 dark:text-yellow-300';
      case 'hard': return 'bg-red-100 text-red-800 dark:bg-red-900/20 dark:text-red-300';
      default: return 'bg-gray-100 text-gray-800 dark:bg-gray-900/20 dark:text-gray-300';
    }
  };

  const getScoreDisplay = (session) => {
    // Check multiple possible score locations
    let score = null;
    
    if (session.summary?.overallScore !== undefined && session.summary?.overallScore !== null) {
      score = session.summary.overallScore;
    } else if (session.summary?.score !== undefined && session.summary?.score !== null) {
      score = session.summary.score;
    }
    
    if (score !== null) {
      const numericScore = parseFloat(score);
      if (!isNaN(numericScore)) {
        return `${numericScore}/10`;
      }
    }
    
    // For completed sessions without scores, show a default
    if (session.completed && session.status === 'completed') {
      return 'Completed';
    }
    
    return 'N/A';
  };

  const getScoreColor = (score) => {
    const numericScore = parseFloat(score);
    if (isNaN(numericScore)) {
      return 'text-gray-600 dark:text-gray-400'; // Default color for N/A or non-numeric scores
    }
    if (numericScore >= 8) return 'text-green-600 dark:text-green-400';
    if (numericScore >= 6) return 'text-yellow-600 dark:text-yellow-400';
    return 'text-red-600 dark:text-red-400';
  };

  if (loading) {
    return <LoadingPage message="Loading your dashboard..." />;
  }

  const firstName = (currentUser?.name || '').trim().split(' ')[0] || 'there';
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const isInProgress = (s) => !s.completed && s.status !== 'completed';
  const resumable = sessions.find(isInProgress);
  const recent = sessions.slice(0, 6);
  const answeredCount = (s) => s.answers?.length ?? s.questions?.length ?? 0;
  const avg = progressStats.averageScore;
  const hasAvg = avg !== null && avg !== undefined && !isNaN(parseFloat(avg));

  const stats = [
    { label: 'Interviews', value: progressStats.totalSessions, icon: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z' },
    { label: 'Completed', value: progressStats.completedSessions, icon: 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z' },
    { label: 'In progress', value: progressStats.inProgressSessions, icon: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z' },
    { label: 'Average score', value: hasAvg ? `${parseFloat(avg).toFixed(1).replace(/\.0$/, '')}/10` : '–', icon: 'M13 7h8m0 0v8m0-8l-8 8-4-4-6 6', tone: hasAvg ? getScoreColor(avg) : '' },
  ];

  return (
    <div className="container-responsive py-6 sm:py-10">
      <NoCreditsModal
        open={showPacks}
        isFreeUser={isFreeUser(currentUser)}
        onBuy={() => { setShowPacks(false); navigate('/upgrade'); }}
        onClose={() => setShowPacks(false)}
      />
      {/* Greeting + main actions */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between mb-6 sm:mb-8">
        <div>
          <p className="text-sm font-medium text-forest dark:text-sage">{greeting}</p>
          <h1 className="text-2xl sm:text-3xl font-bold text-light-text dark:text-dark-text mt-0.5">
            Welcome back, {firstName}
          </h1>
          <p className="text-sm sm:text-base text-light-text/60 dark:text-dark-text/60 mt-1">
            Here is where your interview practice stands.
          </p>
        </div>
        <div className="flex gap-2 sm:gap-3">
          <Button variant="outline" size="md" onClick={() => navigate('/coaches')} className="flex-1 sm:flex-none">
            Browse coaches
          </Button>
          <Button
            onClick={handleStartInterview}
            variant="primary"
            size="md"
            className="flex-1 sm:flex-none shadow-sm"
            leftIcon={
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 6v12m6-6H6" />
              </svg>
            }
          >
            New interview
          </Button>
        </div>
      </div>

      {/* Resume the latest unfinished interview */}
      {resumable && (
        <div className="mb-6 sm:mb-8 rounded-2xl bg-gradient-to-r from-forest-700 to-forest text-white p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-4 shadow-md">
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-white/70">Pick up where you left off</p>
            <p className="text-lg font-semibold mt-1 truncate">{resumable.role}</p>
            <p className="text-sm text-white/75 mt-0.5">
              {difficultyLabel(resumable.difficulty)} · {answeredCount(resumable)} answered · started {formatDate(resumable.createdAt)}
            </p>
          </div>
          <button
            onClick={() => handleContinueSession(resumable.id)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-white text-forest-800 font-semibold text-sm px-5 py-2.5 hover:bg-sand-100 transition-colors flex-shrink-0"
          >
            Continue interview
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6 sm:mb-8">
        {stats.map((st) => (
          <div key={st.label} className="card p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs sm:text-sm font-medium text-light-text/60 dark:text-dark-text/60">{st.label}</span>
              <svg className="w-4 h-4 text-forest/60 dark:text-sage/60" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={st.icon} />
              </svg>
            </div>
            <div className={`mt-2 text-2xl sm:text-3xl font-bold tracking-tight ${st.tone || 'text-light-text dark:text-dark-text'}`}>
              {st.value}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-8 items-start">
        {/* Recent interviews */}
        <section className="lg:col-span-2 card overflow-hidden">
          <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-light-border dark:border-dark-border">
            <h2 className="text-base sm:text-lg font-semibold text-light-text dark:text-dark-text">Recent interviews</h2>
            {sessions.length > 0 && (
              <button onClick={() => navigate('/progress')} className="text-sm font-medium text-forest dark:text-sage hover:underline underline-offset-2">
                View all
              </button>
            )}
          </div>

          {sessions.length === 0 ? (
            <div className="text-center px-6 py-12">
              <div className="w-14 h-14 bg-forest/10 dark:bg-sage/10 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <svg className="w-7 h-7 text-forest dark:text-sage" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
                </svg>
              </div>
              <h3 className="font-semibold text-light-text dark:text-dark-text mb-1">No interviews yet</h3>
              <p className="text-sm text-light-text/60 dark:text-dark-text/60 mb-5 max-w-sm mx-auto">
                Pick a role and difficulty, answer up to 10 questions, and get feedback on every answer.
              </p>
              <Button onClick={handleStartInterview} variant="primary" size="md">Start your first interview</Button>
            </div>
          ) : (
            <ul className="divide-y divide-light-border dark:divide-dark-border">
              {recent.map((session) => {
                const inProgress = isInProgress(session);
                const scoreText = getScoreDisplay(session);
                const rawScore = session.summary?.overallScore ?? session.summary?.score;
                return (
                  <li key={session.id} className="px-4 sm:px-6 py-4 hover:bg-forest/[0.03] dark:hover:bg-sage/[0.04] transition-colors">
                    <div className="flex items-start sm:items-center gap-3 sm:gap-4">
                      <div className="hidden sm:flex w-10 h-10 rounded-xl bg-forest/10 dark:bg-sage/10 items-center justify-center flex-shrink-0 text-sm font-bold text-forest dark:text-sage">
                        {(session.role || '?').charAt(0).toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-light-text dark:text-dark-text truncate">{session.role}</p>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1 text-xs text-light-text/55 dark:text-dark-text/55">
                          <span>{formatDate(session.createdAt)}</span>
                          <span aria-hidden="true">·</span>
                          <span className={`status-badge ${getDifficultyColor(difficultyKey(session.difficulty))}`}>{difficultyLabel(session.difficulty)}</span>
                          <span className={`status-badge ${inProgress ? 'status-in-progress' : 'status-completed'}`}>
                            {inProgress ? 'In progress' : 'Completed'}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-col sm:flex-row items-end sm:items-center gap-2 sm:gap-4 flex-shrink-0">
                        <span className={`text-sm font-semibold ${rawScore != null ? getScoreColor(rawScore) : 'text-light-text/40 dark:text-dark-text/40'}`}>
                          {scoreText === 'N/A' ? '–' : scoreText}
                        </span>
                        {inProgress ? (
                          <Button variant="primary" size="sm" onClick={() => handleContinueSession(session.id)}>Continue</Button>
                        ) : (
                          <Button variant="ghost" size="sm" onClick={() => handleViewSession(session.id)}>View</Button>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Plan and shortcuts */}
        <aside className="space-y-6">
          <PlanCard user={currentUser} stacked />
          <div className="card p-2">
            {[
              { to: '/coaches', title: 'Interview coaches', desc: 'Ready-made interviews by role and company', icon: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z' },
              { to: '/progress', title: 'Progress', desc: 'Scores over time and weak areas', icon: 'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z' },
            ].map((l) => (
              <button
                key={l.to}
                onClick={() => navigate(l.to)}
                className="w-full flex items-center gap-3 rounded-lg px-3 py-3 text-left hover:bg-forest/5 dark:hover:bg-sage/10 transition-colors"
              >
                <span className="w-9 h-9 rounded-lg bg-forest/10 dark:bg-sage/10 flex items-center justify-center flex-shrink-0">
                  <svg className="w-5 h-5 text-forest dark:text-sage" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={l.icon} />
                  </svg>
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-medium text-light-text dark:text-dark-text">{l.title}</span>
                  <span className="block text-xs text-light-text/55 dark:text-dark-text/55 truncate">{l.desc}</span>
                </span>
                <svg className="w-4 h-4 text-light-text/30 dark:text-dark-text/30" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </button>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
};

export default Dashboard;
