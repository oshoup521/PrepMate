import React, { useState, useEffect, useRef, Suspense, lazy } from 'react';
import { useSearchParams, useNavigate, useLocation } from 'react-router-dom';
import RoleSelector from './RoleSelector';
import { ExperiencePicker, TailorPanel, EXPERIENCE_OPTIONS, experienceLabel } from './InterviewSetupDetails';
import ChatInterface from './ChatInterface';
import AnswerText from './AnswerText';
import { fenceCode, getLanguageLabel, decideAnswerMode } from '../utils/codeAnswer';

// The code editor is only loaded when a coding question comes up.
const CodeAnswerEditor = lazy(() => import('./CodeAnswerEditor'));
import InterviewSummary from './InterviewSummary';
import ConfettiEffect from './ConfettiEffect';
import { LoadingCard, Button } from './LoadingSpinner';
import StartInterviewConfirmModal from './StartInterviewConfirmModal';
import NoCreditsModal from './NoCreditsModal';
import AnswerReview from './AnswerReview';
import interviewService from '../services/interviewService';
import { showSuccessToast, showErrorToast } from '../utils/errorHandler';
import toast from 'react-hot-toast';
import { useQuestionTimer } from '../hooks/useQuestionTimer';
import { useAuth } from '../contexts/AuthContext';
import axios from '../utils/axiosConfig';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const RAZORPAY_KEY_ID = import.meta.env.VITE_RAZORPAY_KEY_ID;

const SESSION_PACKS = [
  { key: 'starter', label: 'Starter', sessions: 5,  price: 225, badge: null },
  { key: 'popular', label: 'Popular', sessions: 15, price: 525, badge: 'Most Popular' },
  { key: 'power',   label: 'Power',   sessions: 30, price: 900, badge: 'Best Deal' },
];

function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (document.getElementById('razorpay-script')) { resolve(true); return; }
    const script = document.createElement('script');
    script.id = 'razorpay-script';
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

const formatTime = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

// Build a "don't repeat these questions" context that stays under the 2000-char server cap.
// Keeps the most recent questions, truncates each, and hard-caps the final string.
const MAX_CONTEXT_CHARS = 1800; // leave headroom below 2000
const MAX_QUESTION_SNIPPET = 90;
const buildQuestionContext = (previousQuestions) => {
  if (!previousQuestions?.length) return undefined;
  const prefix = 'Previous questions asked: ';
  const suffix = '. Please ask a different question.';
  const budget = MAX_CONTEXT_CHARS - prefix.length - suffix.length;
  const snippets = [];
  let used = 0;
  // Walk from most recent backwards so newest questions are preserved
  for (let i = previousQuestions.length - 1; i >= 0; i--) {
    const q = (previousQuestions[i] || '').trim();
    if (!q) continue;
    const snippet = q.length > MAX_QUESTION_SNIPPET ? q.slice(0, MAX_QUESTION_SNIPPET) + '…' : q;
    const addLen = snippet.length + (snippets.length ? 2 : 0); // "; " separator
    if (used + addLen > budget) break;
    snippets.unshift(snippet);
    used += addLen;
  }
  if (!snippets.length) return undefined;
  return `${prefix}${snippets.join('; ')}${suffix}`;
};

const InterviewSession = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const sessionId = searchParams.get('sessionId');
  const { refreshUser, currentUser } = useAuth();

  // Coach navigation: role + difficulty passed via route state
  const coachRole = location.state?.role;
  const coachDifficulty = location.state?.difficulty;
  const hasCoachStart = !!coachRole && !!coachDifficulty && !sessionId;

  // Core state — start in 'loading' when coach auto-start is pending so the setup screen doesn't flash
  const [phase, setPhase] = useState(hasCoachStart ? 'loading' : 'setup'); // 'setup', 'loading', 'interview', 'completed'
  const [selectedRole, setSelectedRole] = useState(hasCoachStart ? coachRole : '');
  const [difficulty, setDifficulty] = useState(
    hasCoachStart
      ? (coachDifficulty === 'easy' ? 'beginner' : coachDifficulty === 'hard' ? 'advanced' : 'intermediate')
      : ''
  );
  // Optional setup: experience level and a pasted job description or resume.
  // The server keeps them on the session and uses them for every question and grade.
  const [experienceLevel, setExperienceLevel] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [resumeText, setResumeText] = useState('');
  const [currentSession, setCurrentSession] = useState(null);
  const [messages, setMessages] = useState([]);
  const [currentQuestion, setCurrentQuestion] = useState('');
  // Ideal-answer points generated with the question; sent to the grader so it
  // scores against what a strong answer should cover.
  const [currentAnswerKey, setCurrentAnswerKey] = useState('');
  // 'code' when the interviewer tagged the question as a coding one; '' when unknown
  const [currentAnswerType, setCurrentAnswerType] = useState('');
  // Which input the candidate sees: the chat box ('text') or the code editor ('code')
  const [answerMode, setAnswerMode] = useState('text');
  const [summary, setSummary] = useState(null);
  const [showConfetti, setShowConfetti] = useState(false);
  
  // Loading states
  const [isLoading, setIsLoading] = useState(false);
  const [isGeneratingQuestion, setIsGeneratingQuestion] = useState(false);
  const [isEndingInterview, setIsEndingInterview] = useState(false);

  // Upgrade modal (shown when free user hits 10-question limit)
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [loadingPack, setLoadingPack] = useState(null);

  // Start-session confirmation modal (prevents accidental quota burn)
  const [pendingStart, setPendingStart] = useState(null); // { role, apiDifficulty, fromCoach }
  const [showNoCredits, setShowNoCredits] = useState(false);

  // Per-question timing (resets each question)
  const { elapsed, isRunning: timerRunning, start: startTimer, stop: stopTimer } = useQuestionTimer();
  // Session-level timing (runs from first question to end of interview)
  const { elapsed: sessionElapsed, isRunning: sessionTimerRunning, start: startSessionTimer, stop: stopSessionTimer } = useQuestionTimer();
  const [questionTimings, setQuestionTimings] = useState([]); // seconds per answered question
  
  const chatContainerRef = useRef(null);
  const scrollAreaRef = useRef(null);
  const autoStartRef = useRef(false);
  // The current interview's id, readable right after it's created (state lags a render).
  const sessionIdRef = useRef(null);

  // A 402 when asking for the next question: the free interview reached its
  // limit, or there's no credit. Show the packs instead of a made-up question.
  const handleQuestionBlocked = (error) => {
    if (error?.status !== 402) return false;
    setMessages(prev => prev.filter(m => !(m.sender === 'ai' && m.isStreaming)));
    setCurrentQuestion('');
    if (error.code === 'NO_CREDITS') {
      setShowNoCredits(true);
      refreshUser();
    } else {
      setShowUpgradeModal(true);
    }
    return true;
  };

  // Scroll the scrollable chat area to the bottom
  const scrollToBottom = (delay = 80) => {
    setTimeout(() => {
      if (scrollAreaRef.current) {
        scrollAreaRef.current.scrollTo({ top: scrollAreaRef.current.scrollHeight, behavior: 'smooth' });
      }
    }, delay);
  };

  // Initialize session on mount
  useEffect(() => {
    if (sessionId) {
      loadExistingSession();
      return;
    }
    if (hasCoachStart && !autoStartRef.current) {
      autoStartRef.current = true;
      beginSession({
        role: coachRole,
        apiDifficulty: coachDifficulty,
        fromCoach: true,
      });
    }
  }, [sessionId]);

  // Auto-scroll chat when messages change
  useEffect(() => {
    scrollToBottom(100);
  }, [messages]);

  // Additional scroll trigger for question generation
  useEffect(() => {
    if (currentQuestion) {
      scrollToBottom(150);
    }
  }, [currentQuestion]);

  // Start timer whenever a new question appears; start session timer once
  useEffect(() => {
    if (currentQuestion && phase === 'interview') {
      startTimer();
      if (!sessionTimerRunning) startSessionTimer();
    }
  }, [currentQuestion]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadExistingSession = async () => {
    setIsLoading(true);
    try {
      const session = await interviewService.getSession(sessionId);
      
      if (session.completed) {
        // Show completed session
        setPhase('completed');
        setSummary(session.summary);
        setShowConfetti(true);
        return;
      }
      
      // Validate session data
      if (!session.role || session.role.trim().length < 2) {
        throw new Error('Invalid session data: role is missing or too short');
      }
      
      // Resume active session
      sessionIdRef.current = session.id;
      setCurrentSession(session);
      setSelectedRole(session.role);
      setExperienceLevel(session.experienceLevel || '');
      setJobDescription(session.jobDescription || '');
      setResumeText(session.resumeText || '');
      setDifficulty(session.difficulty === 'easy' ? 'beginner' : 
                   session.difficulty === 'hard' ? 'advanced' : 'intermediate');
      setPhase('interview');
      
      // Rebuild messages from session data
      const sessionMessages = [];
      // Always show greeting as the first message
      sessionMessages.push({
        sender: 'ai',
        text: `Hello! Welcome to your ${session.role} interview. Take a deep breath and be yourself — I'm here to have a great conversation with you. All the best!`,
        isGreeting: true,
      });
      if (session.questions && session.answers) {
        for (let i = 0; i < session.questions.length; i++) {
          sessionMessages.push({ sender: 'ai', text: session.questions[i] });
          if (session.answers[i]) {
            // Use stored evaluation data if available
            const storedEvaluation = session.evaluations && session.evaluations[i] ? session.evaluations[i] : null;
            sessionMessages.push({ 
              sender: 'user', 
              text: session.answers[i],
              evaluation: storedEvaluation
            });
          }
        }
      }
      setMessages(sessionMessages);
      
      // Set current question or generate new one
      const lastQuestionIndex = session.questions?.length - 1;
      const hasAnswerForLastQuestion = session.answers?.[lastQuestionIndex];
      
      if (!hasAnswerForLastQuestion && session.questions?.[lastQuestionIndex]) {
        setCurrentQuestion(session.questions[lastQuestionIndex]);
        setCurrentAnswerKey(''); setCurrentAnswerType('');
      } else if (!hasPurchased && (session.answers?.length ?? 0) >= MAX_QUESTIONS) {
        // A free interview that already reached its question limit: offer the packs
        // instead of asking an 11th question.
        setShowUpgradeModal(true);
      } else {
        // Generate new question using session data
        console.log('Generating new question for resumed session:', { role: session.role, difficulty: session.difficulty });
        await generateQuestionForSession(session.role, session.difficulty);
      }
      
      // Scroll to bottom after loading session
      scrollToBottom(300);
      showSuccessToast('Session resumed successfully!');
    } catch (error) {
      console.error('Failed to load session:', error);
      showErrorToast('Failed to load session');
      navigate('/dashboard');
    } finally {
      setIsLoading(false);
    }
  };

  const beginSession = async ({ role, apiDifficulty, fromCoach, setup = null }) => {
    if (currentUser && (currentUser.sessionCredits ?? 0) <= 0) {
      setShowNoCredits(true);
      if (fromCoach) setPhase('setup');
      return;
    }
    setIsLoading(true);
    try {
      const session = await interviewService.createSession(role, apiDifficulty, null, setup);
      sessionIdRef.current = session.id;
      setCurrentSession(session);
      setPhase('interview');
      // Show greeting before generating the first question — greeting is not scored
      setMessages([{
        sender: 'ai',
        text: `Hello! Welcome to your ${role} interview. Take a deep breath and be yourself — I'm here to have a great conversation with you. All the best!`,
        isGreeting: true,
      }]);
      if (fromCoach) {
        await generateQuestionForSession(role, apiDifficulty);
      } else {
        await generateQuestion();
      }
      scrollToBottom(300);
      showSuccessToast('Interview started! Good luck!');
    } catch (error) {
      console.error('Failed to start interview:', error);
      if (error?.response?.status === 402) {
        setShowNoCredits(true);
        refreshUser();
      } else {
        showErrorToast('Failed to start interview');
      }
      if (fromCoach) setPhase('setup');
    } finally {
      setIsLoading(false);
    }
  };

  const startNewSession = () => {
    if (!selectedRole) {
      toast.error('Please select a job role first');
      return;
    }
    if (!difficulty) {
      toast.error('Please select a difficulty level');
      return;
    }
    if (currentUser && (currentUser.sessionCredits ?? 0) <= 0) {
      setShowNoCredits(true);
      return;
    }
    const apiDifficulty = difficulty === 'beginner' ? 'easy' :
                         difficulty === 'advanced' ? 'hard' : 'medium';
    setPendingStart({
      role: selectedRole,
      apiDifficulty,
      fromCoach: false,
      setup: {
        experienceLevel: experienceLevel || undefined,
        jobDescription: jobDescription.trim() || undefined,
        resumeText: resumeText.trim() || undefined,
      },
    });
  };

  const confirmStart = () => {
    if (!pendingStart) return;
    const start = pendingStart;
    setPendingStart(null);
    beginSession(start);
  };

  const cancelStart = () => {
    const wasCoach = pendingStart?.fromCoach;
    setPendingStart(null);
    if (wasCoach) {
      navigate('/coaches');
    }
  };

  const generateQuestion = async ({ lastAnswer = null, lastScore = null, questionNumber = null } = {}) => {
    if (!selectedRole) {
      console.error('No role selected for question generation');
      return;
    }

    setIsGeneratingQuestion(true);

    // Add a placeholder message that will be filled by streaming tokens
    setMessages(prev => [...prev, { sender: 'ai', text: '', isStreaming: true }]);
    scrollToBottom(200);

    try {
      const apiDifficulty = difficulty === 'beginner' ? 'easy' :
                           difficulty === 'advanced' ? 'hard' : 'medium';

      const previousQuestions = messages.filter(m => m.sender === 'ai' && !m.isGreeting).map(m => m.text);
      const context = buildQuestionContext(previousQuestions);
      const qNum = questionNumber ?? (messages.filter(m => m.sender === 'ai' && !m.isGreeting).length + 1);

      await interviewService.generateQuestionStream(
        selectedRole,
        apiDifficulty,
        context,
        lastAnswer,
        lastScore,
        qNum,
        (token) => {
          setMessages(prev => {
            const lastIdx = prev.length - 1;
            if (lastIdx < 0 || prev[lastIdx].sender !== 'ai') return prev;
            const rawAccum = (prev[lastIdx]._raw || '') + token;
            // Only display content before the "---" context separator
            const displayText = rawAccum.split('\n---')[0];
            return prev.map((m, i) =>
              i === lastIdx ? { ...m, text: displayText, isStreaming: true, _raw: rawAccum } : m
            );
          });
          scrollToBottom(50);
        },
        (data) => {
          setMessages(prev => {
            const lastIdx = prev.length - 1;
            if (lastIdx < 0 || prev[lastIdx].sender !== 'ai') return prev;
            return prev.map((m, i) =>
              i === lastIdx ? { sender: 'ai', text: data.question } : m
            );
          });
          setCurrentQuestion(data.question);
          setCurrentAnswerKey(data.isFallback ? '' : (data.context || '')); setCurrentAnswerType(data.answerType || '');
        },
        (error) => {
          console.error('Question stream error:', error);
          if (handleQuestionBlocked(error)) return;
          const fallback = `Tell me about a challenging ${selectedRole} project you've worked on recently.`;
          setMessages(prev => {
            const lastIdx = prev.length - 1;
            if (lastIdx >= 0 && prev[lastIdx].isStreaming) {
              return prev.map((m, i) => i === lastIdx ? { sender: 'ai', text: fallback } : m);
            }
            return [...prev, { sender: 'ai', text: fallback }];
          });
          setCurrentQuestion(fallback); setCurrentAnswerKey(''); setCurrentAnswerType('');
        },
        { sessionId: sessionIdRef.current },
      );
    } catch (error) {
      console.error('Failed to generate question:', error);
      if (handleQuestionBlocked(error)) return;
      const questionNumber = messages.filter(m => m.sender === 'ai').length;
      const fallbackQuestion = `Question ${questionNumber}: Tell me about a challenging ${selectedRole || 'role'} project you've worked on recently.`;
      setMessages(prev => {
        const lastIdx = prev.length - 1;
        if (lastIdx >= 0 && prev[lastIdx].isStreaming) {
          return prev.map((m, i) => i === lastIdx ? { sender: 'ai', text: fallbackQuestion } : m);
        }
        return [...prev, { sender: 'ai', text: fallbackQuestion }];
      });
      setCurrentQuestion(fallbackQuestion); setCurrentAnswerKey(''); setCurrentAnswerType('');
      scrollToBottom(200);
    } finally {
      setIsGeneratingQuestion(false);
    }
  };

  const generateQuestionForSession = async (role, sessionDifficulty) => {
    if (!role || role.trim().length < 2) {
      console.error('Invalid role for question generation:', role);
      return;
    }

    setIsGeneratingQuestion(true);

    setMessages(prev => [...prev, { sender: 'ai', text: '', isStreaming: true }]);
    scrollToBottom(200);

    try {
      const apiDifficulty = sessionDifficulty || 'medium';

      const previousQuestions = messages.filter(m => m.sender === 'ai' && !m.isGreeting).map(m => m.text);
      const context = buildQuestionContext(previousQuestions);
      const qNum = messages.filter(m => m.sender === 'ai' && !m.isGreeting).length + 1;

      await interviewService.generateQuestionStream(
        role,
        apiDifficulty,
        context,
        null,
        null,
        qNum,
        (token) => {
          setMessages(prev => {
            const lastIdx = prev.length - 1;
            if (lastIdx < 0 || prev[lastIdx].sender !== 'ai') return prev;
            const rawAccum = (prev[lastIdx]._raw || '') + token;
            const displayText = rawAccum.split('\n---')[0];
            return prev.map((m, i) =>
              i === lastIdx ? { ...m, text: displayText, isStreaming: true, _raw: rawAccum } : m
            );
          });
          scrollToBottom(50);
        },
        (data) => {
          setMessages(prev => {
            const lastIdx = prev.length - 1;
            if (lastIdx < 0 || prev[lastIdx].sender !== 'ai') return prev;
            return prev.map((m, i) =>
              i === lastIdx ? { sender: 'ai', text: data.question } : m
            );
          });
          setCurrentQuestion(data.question);
          setCurrentAnswerKey(data.isFallback ? '' : (data.context || '')); setCurrentAnswerType(data.answerType || '');
        },
        (error) => {
          console.error('Question stream error:', error);
          if (handleQuestionBlocked(error)) return;
          showErrorToast('Failed to generate question. Please try again.');
          const fallback = `Tell me about a challenging ${role} project you've worked on recently.`;
          setMessages(prev => {
            const lastIdx = prev.length - 1;
            if (lastIdx >= 0 && prev[lastIdx].isStreaming) {
              return prev.map((m, i) => i === lastIdx ? { sender: 'ai', text: fallback } : m);
            }
            return [...prev, { sender: 'ai', text: fallback }];
          });
          setCurrentQuestion(fallback); setCurrentAnswerKey(''); setCurrentAnswerType('');
        },
        { sessionId: sessionIdRef.current },
      );
    } catch (error) {
      console.error('Failed to generate question:', error);
      if (handleQuestionBlocked(error)) return;
      showErrorToast('Failed to generate question. Please try again.');
      const fallbackQuestion = `Tell me about a challenging ${role} project you've worked on recently.`;
      setMessages(prev => {
        const lastIdx = prev.length - 1;
        if (lastIdx >= 0 && prev[lastIdx].isStreaming) {
          return prev.map((m, i) => i === lastIdx ? { sender: 'ai', text: fallbackQuestion } : m);
        }
        return [...prev, { sender: 'ai', text: fallbackQuestion }];
      });
      setCurrentQuestion(fallbackQuestion); setCurrentAnswerKey(''); setCurrentAnswerType('');
      scrollToBottom(200);
    } finally {
      setIsGeneratingQuestion(false);
    }
  };

  // Show the code editor for coding questions; the candidate can still switch.
  useEffect(() => {
    if (!currentQuestion) return;
    setAnswerMode(decideAnswerMode(currentQuestion, currentAnswerType));
  }, [currentQuestion, currentAnswerType]);

  const handleCodeAnswer = (code, languageId) =>
    handleAnswer(fenceCode(code, languageId), { answerType: 'code', language: getLanguageLabel(languageId) });

  const handleAnswer = async (answer, answerMeta = {}) => {
    if (!answer.trim() || !currentQuestion) return;

    const timeTaken = stopTimer();
    // Compute before any state update so the count is stable inside the closure
    const answeredCount = messages.filter(m => m.sender === 'user').length + 1;
    const isLastQuestion = sessionHasLimit && answeredCount >= MAX_QUESTIONS;
    // Index of the message we are about to push (stable closure snapshot)
    const newMsgIndex = messages.length;

    setMessages(prev => [...prev, { sender: 'user', text: answer, isEvaluating: true, timeTaken }]);
    setQuestionTimings(prev => [...prev, timeTaken]);
    scrollToBottom(150);
    setIsLoading(true);
    let savedSuccessfully = false;

    try {
      // Evaluate with streaming feedback (same for all questions including the 10th)
      let evaluation = null;
      try {
        evaluation = await new Promise((resolve, reject) => {
          interviewService.evaluateAnswerStream(
            currentQuestion,
            answer,
            selectedRole,
            difficulty === 'beginner' ? 'easy' : difficulty === 'advanced' ? 'hard' : 'medium',
            (token) => {
              setMessages(prev => prev.map((msg, index) => {
                if (index !== newMsgIndex) return msg;
                const raw = (msg._evalRaw || '') + token;
                const newlineIdx = raw.indexOf('\n');
                const feedbackSoFar = newlineIdx !== -1 ? raw.slice(newlineIdx + 1).split('\n---')[0] : '';
                return { ...msg, _evalRaw: raw, streamingFeedback: feedbackSoFar };
              }));
            },
            (data) => resolve(data),
            (error) => reject(error),
            currentAnswerKey,
            { ...answerMeta, sessionId: sessionIdRef.current },
          );
        });
      } catch (evalError) {
        // Never invent a score: an honest "not graded" beats a number made up from answer length.
        console.error('Failed to evaluate answer:', evalError);
        evaluation = {
          score: null,
          feedback: "I couldn't grade this answer right now because the AI service didn't respond. Your answer is saved.",
          improvement_areas: '',
          gradingFailed: true,
        };
      }

      // Update message with final evaluation
      setMessages(prev => prev.map((msg, index) =>
        index === newMsgIndex ? {
          ...msg,
          isEvaluating: false,
          streamingFeedback: undefined,
          _evalRaw: undefined,
          evaluation,
        } : msg
      ));
      scrollToBottom(100);

      await interviewService.addQuestionAnswer(currentSession.id, currentQuestion, answer, evaluation);
      savedSuccessfully = true;
      // The first saved answer uses one interview credit, so update the counter in the header.
      if (answeredCount === 1) refreshUser();

      if (!isLastQuestion) {
        await generateQuestion({
          lastAnswer: answer,
          lastScore: typeof evaluation?.score === 'number' ? evaluation.score : null,
          questionNumber: answeredCount + 1,
        });
      }
    } catch (error) {
      console.error('Failed to process answer:', error);
      if (error?.response?.status === 402 && error?.response?.data?.code === 'FREE_QUESTION_LIMIT') {
        // The free interview already has its 10 answers: offer the packs.
        setShowUpgradeModal(true);
      } else if (error?.response?.status === 402) {
        // No credit left to pay for this interview: offer the packs.
        setShowNoCredits(true);
        refreshUser();
      } else {
        showErrorToast('Failed to process your answer');
      }
      setMessages(prev => prev.map((msg, index) =>
        index === newMsgIndex ? { ...msg, isEvaluating: false } : msg
      ));
    } finally {
      setIsLoading(false);
    }

    // After evaluation is shown for the 10th answer, present the upgrade modal
    if (savedSuccessfully && isLastQuestion) {
      setShowUpgradeModal(true);
    }
  };

  const handleInSessionPurchase = async (packKey) => {
    if (!RAZORPAY_KEY_ID) {
      toast.error('Payment is not configured yet. Please try again later.');
      return;
    }
    setLoadingPack(packKey);
    try {
      const loaded = await loadRazorpayScript();
      if (!loaded) {
        toast.error('Failed to load payment gateway. Check your connection.');
        setLoadingPack(null);
        return;
      }

      const { data } = await axios.post(`${API_URL}/payment/create-order`, { pack: packKey });
      const { orderId, amount, currency, sessions, label } = data;

      const options = {
        key: RAZORPAY_KEY_ID,
        amount,
        currency,
        name: 'PrepMate',
        description: `${label} Pack — ${sessions} interview sessions`,
        order_id: orderId,
        handler: async (response) => {
          try {
            const res = await axios.post(`${API_URL}/payment/verify`, {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              pack: packKey,
            });
            await refreshUser();
            toast.success(`${res.data.sessionsAdded} sessions added — continuing your interview!`);
            setShowUpgradeModal(false);
            await generateQuestion();
          } catch {
            toast.error('Payment verification failed. Contact support if amount was deducted.');
          } finally {
            setLoadingPack(null);
          }
        },
        prefill: {
          name: currentUser?.name || '',
          email: currentUser?.email || '',
        },
        theme: { color: '#537D5D' },
        modal: { ondismiss: () => setLoadingPack(null) },
      };

      const rzp = new window.Razorpay(options);
      rzp.open();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Something went wrong. Please try again.');
      setLoadingPack(null);
    }
  };

  const endInterview = async () => {
    if (!currentSession) return;
    
    setIsEndingInterview(true);
    stopSessionTimer();
    try {
      const result = await interviewService.endSession(currentSession.id);
      setSummary(result.summary);
      setPhase('completed');
      setShowConfetti(true);
      refreshUser();
    } catch (error) {
      console.error('Failed to end interview:', error);
      showErrorToast('Failed to end interview');
    } finally {
      setIsEndingInterview(false);
    }
  };

  const resetInterview = () => {
    stopTimer();
    stopSessionTimer();
    setPhase('setup');
    setSelectedRole('');
    setDifficulty('');
    setCurrentSession(null);
    setMessages([]);
    setCurrentQuestion('');
    setCurrentAnswerKey(''); setCurrentAnswerType('');
    setSummary(null);
    setShowConfetti(false);
    setQuestionTimings([]);
    navigate('/interview');
  };

  const MAX_QUESTIONS = 10;
  // Free users (never purchased) are capped at MAX_QUESTIONS per session.
  // Once any pack is bought, totalSessionCredits exceeds the free default of 3.
  const hasPurchased = (currentUser?.totalSessionCredits ?? 3) > 3;
  const sessionHasLimit = !hasPurchased;

  // Render different phases
  if (phase === 'completed') {
    return (
      <div className="bg-light-bg dark:bg-dark-bg">
        {showConfetti && <ConfettiEffect />}
        <InterviewSummary summary={summary} onReset={resetInterview} questionTimings={questionTimings} />
      </div>
    );
  }

  if (phase === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-light-bg dark:bg-dark-bg px-4">
        <LoadingCard message="Preparing your interview..." className="max-w-sm w-full" />
      </div>
    );
  }

  if (phase === 'setup') {
    return (
      <>
        <NoCreditsModal
          open={showNoCredits}
          isFreeUser={(currentUser?.totalSessionCredits ?? 3) <= 3}
          onBuy={() => { setShowNoCredits(false); navigate('/upgrade'); }}
          onClose={() => setShowNoCredits(false)}
        />
        <StartInterviewConfirmModal
          open={!!pendingStart}
          credits={currentUser?.sessionCredits ?? 0}
          isFreeUser={(currentUser?.totalSessionCredits ?? 3) <= 3}
          onConfirm={confirmStart}
          onCancel={cancelStart}
        />
        <div className="min-h-screen bg-light-bg dark:bg-dark-bg">
          <div className="container-responsive py-6 sm:py-8">
          <div className="max-w-4xl mx-auto">
            <div className="text-center mb-6">
              <h1 className="text-2xl font-bold text-light-text dark:text-dark-text mb-2">
                Start Your <span className="gradient-text">Interview</span>
              </h1>
              <p className="text-light-text/70 dark:text-dark-text/70 text-sm">
                Pick your role and experience. Add a job description or resume if you want questions about a specific job.
              </p>
            </div>
            
            <div className="bg-white dark:bg-dark-muted rounded-xl border border-light-border dark:border-dark-border shadow-sm">
              <RoleSelector
                selectedRole={selectedRole}
                onRoleSelect={setSelectedRole}
                selectedDifficulty={difficulty}
                onDifficultySelect={setDifficulty}
                betweenRoleAndDifficulty={
                  <ExperiencePicker
                    value={experienceLevel}
                    onChange={(level) => {
                      setExperienceLevel(level);
                      // Suggest the matching difficulty; it can still be changed below.
                      const suggested = EXPERIENCE_OPTIONS.find(o => o.id === level)?.difficulty;
                      if (suggested) setDifficulty(suggested);
                    }}
                  />
                }
              />
              <div className="px-4 pb-6">
                <TailorPanel
                  jobDescription={jobDescription}
                  onJobDescription={setJobDescription}
                  resumeText={resumeText}
                  onResumeText={setResumeText}
                />
              </div>
              
              <div className="sticky bottom-0 sm:static px-4 pb-4 pt-4 text-center border-t border-light-border dark:border-dark-border bg-white/95 dark:bg-dark-muted/95 backdrop-blur rounded-b-xl" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
                <Button
                  onClick={startNewSession}
                  disabled={!selectedRole || !difficulty || isLoading}
                  className="w-full sm:w-auto inline-flex justify-center px-8 py-3 text-base font-semibold bg-forest hover:bg-forest-700 text-white rounded-xl shadow-sm transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isLoading ? (
                    <div className="flex items-center">
                      <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                      </svg>
                      Starting Interview...
                    </div>
                  ) : (
                    'Start Interview'
                  )}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
      </>
    );
  }

  // Interview phase
  // Real questions only: the greeting is an AI message but not a question.
  const questionCount = messages.filter(m => m.sender === 'ai' && !m.isGreeting).length;
  const answerCount = messages.filter(m => m.sender === 'user').length;

  return (
    <div className="interview-layout bg-gradient-to-br from-light-bg via-light-bg to-forest/5 dark:from-dark-bg dark:via-dark-bg dark:to-sage/5">

      {/* Summary generation overlay */}
      {isEndingInterview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center backdrop-blur-sm bg-black/50">
          <div className="bg-white dark:bg-dark-muted rounded-2xl shadow-2xl px-10 py-12 flex flex-col items-center gap-5 max-w-sm w-full mx-4 text-center">
            {/* Animated rings */}
            <div className="relative flex items-center justify-center">
              <span className="absolute inline-flex h-20 w-20 rounded-full bg-forest/20 dark:bg-sage/20 animate-ping" />
              <span className="relative flex h-16 w-16 items-center justify-center rounded-full bg-forest/10 dark:bg-sage/10">
                <svg
                  className="h-8 w-8 animate-spin text-forest dark:text-sage"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <circle
                    className="opacity-25"
                    cx="12" cy="12" r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                  />
                </svg>
              </span>
            </div>
            <div>
              <h2 className="text-xl font-bold text-light-text dark:text-dark-text">
                Generating Score Summary
              </h2>
              <p className="text-sm text-light-text/60 dark:text-dark-text/50 mt-1.5">
                Alex is reviewing your performance…
              </p>
            </div>
            {/* Animated dots */}
            <div className="flex gap-1.5">
              {[0, 1, 2].map(i => (
                <span
                  key={i}
                  className="h-2 w-2 rounded-full bg-forest dark:bg-sage animate-bounce"
                  style={{ animationDelay: `${i * 0.15}s` }}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      <NoCreditsModal
        open={showNoCredits}
        isFreeUser={(currentUser?.totalSessionCredits ?? 3) <= 3}
        onBuy={() => { setShowNoCredits(false); navigate('/upgrade'); }}
        onClose={() => setShowNoCredits(false)}
      />

      {/* Upgrade modal — shown when free user hits the 10-question cap */}
      {showUpgradeModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center backdrop-blur-sm bg-black/50 p-4"
          onClick={(e) => { if (e.target === e.currentTarget) { setShowUpgradeModal(false); endInterview(); } }}
        >
          <div className="bg-white dark:bg-dark-muted rounded-2xl shadow-2xl w-full max-w-md max-h-[90dvh] overflow-y-auto">

            {/* Top band */}
            <div className="bg-gradient-to-r from-forest/10 to-sage/10 dark:from-forest/20 dark:to-sage/20 px-6 py-5 text-center border-b border-forest/10 dark:border-forest/20">
              <div className="w-12 h-12 rounded-full bg-forest/10 dark:bg-forest/20 flex items-center justify-center mx-auto mb-3">
                <svg className="w-6 h-6 text-forest dark:text-sage" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z" />
                </svg>
              </div>
              <h2 className="text-lg font-bold text-light-text dark:text-dark-text">
                You've answered 10 questions!
              </h2>
              <p className="text-sm text-light-text/60 dark:text-dark-text/60 mt-1">
                Free interviews have up to 10 questions. Buy a pack to keep this interview going, with no restart needed.
              </p>
            </div>

            {/* How the math works — shown only to first-time buyers */}
            {(() => {
              const freeCredits = currentUser?.sessionCredits ?? 0;
              const isFirstBuyer = (currentUser?.totalSessionCredits ?? 3) <= 3;
              if (!isFirstBuyer) return null;
              return (
                <div className="mx-5 mt-4 px-4 py-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700/40 text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                  <span className="font-semibold">How this works:</span> Your {freeCredits} free interview{freeCredits !== 1 ? 's' : ''} count toward whichever pack you choose and are not added on top. You get exactly the number of interviews shown below, with no question limit.
                </div>
              );
            })()}

            {/* Pack options */}
            <div className="px-5 py-4 space-y-2.5">
              {SESSION_PACKS.map((pack) => {
                const freeCredits = currentUser?.sessionCredits ?? 0;
                const isFirstBuyer = (currentUser?.totalSessionCredits ?? 3) <= 3;
                // Net sessions after purchase (first buyers: max not add; repeat buyers: add)
                const netSessions = isFirstBuyer ? Math.max(freeCredits, pack.sessions) : freeCredits + pack.sessions;
                const addedNew = isFirstBuyer ? Math.max(0, pack.sessions - freeCredits) : pack.sessions;
                return (
                  <button
                    key={pack.key}
                    onClick={() => handleInSessionPurchase(pack.key)}
                    disabled={!!loadingPack}
                    className={`w-full flex items-center justify-between px-4 py-3.5 rounded-xl border transition-all duration-150 active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed ${
                      pack.key === 'popular'
                        ? 'border-forest bg-forest/5 dark:bg-forest/10 hover:bg-forest/10 dark:hover:bg-forest/20'
                        : 'border-light-border dark:border-dark-border hover:bg-light-bg dark:hover:bg-dark-bg'
                    }`}
                  >
                    <div className="text-left">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-light-text dark:text-dark-text">{pack.label}</span>
                        {pack.badge && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-forest text-white uppercase tracking-wide">
                            {pack.badge}
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-light-text/50 dark:text-dark-text/50">
                        {isFirstBuyer
                          ? `${freeCredits} free unlocked + ${addedNew} new = ${netSessions} interviews total`
                          : `${pack.sessions} interviews added · ${netSessions} total`
                        } · unlimited questions
                      </span>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {loadingPack === pack.key ? (
                        <svg className="w-4 h-4 animate-spin text-forest" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                        </svg>
                      ) : (
                        <span className="text-sm font-bold text-forest dark:text-sage">₹{pack.price}</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Footer */}
            <div className="px-5 pb-5 pt-1 text-center space-y-2">
              <p className="text-xs text-light-text/40 dark:text-dark-text/40">
                Credits stack · Secured by Razorpay · No subscription
              </p>
              <button
                onClick={() => { setShowUpgradeModal(false); endInterview(); }}
                className="text-xs text-light-text/40 dark:text-dark-text/40 hover:text-light-text dark:hover:text-dark-text underline underline-offset-2 transition-colors"
              >
                No thanks, end session and see my results
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Interview header */}
      <div className="flex-shrink-0 bg-white/95 dark:bg-dark-bg/95 backdrop-blur-md border-b border-light-border dark:border-dark-border z-40">
        <div className="container-responsive py-2.5 sm:py-3">
          <div className="max-w-4xl mx-auto">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 sm:w-10 sm:h-10 bg-gradient-to-br from-forest-700 to-forest rounded-xl flex items-center justify-center shadow-sm flex-shrink-0">
                <span className="text-white font-bold text-sm sm:text-base">A</span>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <h1 className="text-base sm:text-lg font-semibold text-light-text dark:text-dark-text truncate">
                    {selectedRole ? `${selectedRole} interview` : 'Interview with Alex'}
                  </h1>
                  {sessionHasLimit && (
                    <span className="hidden sm:inline-flex items-center rounded-full bg-sand-200 dark:bg-sand/15 px-2 py-0.5 text-[11px] font-semibold text-olive-800 dark:text-sand flex-shrink-0">
                      Free plan
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 text-xs text-light-text/60 dark:text-dark-text/60 mt-0.5">
                  <span className="inline-flex items-center gap-1.5">
                    <span className={`inline-block w-1.5 h-1.5 rounded-full ${
                      difficulty === 'beginner' ? 'bg-green-500' :
                      difficulty === 'intermediate' ? 'bg-amber-500' : 'bg-red-500'
                    }`}></span>
                    {difficulty.charAt(0).toUpperCase() + difficulty.slice(1)}
                  </span>
                  {experienceLevel && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{experienceLabel(experienceLevel)}</span>
                    </>
                  )}
                  {(jobDescription.trim() || resumeText.trim()) && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="hidden sm:inline">Tailored</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>Q{questionCount}{sessionHasLimit ? ` of ${MAX_QUESTIONS}` : ''}</span>
                  {sessionTimerRunning && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums" title="Total interview time">{formatTime(sessionElapsed)}</span>
                    </>
                  )}
                </div>
              </div>
              <Button
                onClick={endInterview}
                variant="outline"
                size="sm"
                disabled={isLoading || isEndingInterview}
                className="flex-shrink-0 border-red-300 text-red-600 hover:bg-red-50 dark:border-red-700/60 dark:text-red-400 dark:hover:bg-red-900/20 text-xs px-3"
              >
                <span className="sm:hidden">End</span>
                <span className="hidden sm:inline">End interview</span>
              </Button>
            </div>
            {sessionHasLimit && (
              <div className="mt-2.5">
                <div className="h-1 rounded-full bg-forest/10 dark:bg-sage/15 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={MAX_QUESTIONS} aria-valuenow={Math.min(answerCount, MAX_QUESTIONS)} aria-label="Questions answered">
                  <div
                    className="h-full rounded-full bg-forest dark:bg-sage transition-all duration-500"
                    style={{ width: `${Math.min(100, (answerCount / MAX_QUESTIONS) * 100)}%` }}
                  />
                </div>
                <p className="mt-1 text-[11px] text-light-text/50 dark:text-dark-text/50">
                  {Math.min(answerCount, MAX_QUESTIONS)} of {MAX_QUESTIONS} answered · free interviews have up to {MAX_QUESTIONS} questions
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Chat: questions on the left, your answers on the right, the review under each answer */}
      <div className="interview-chat-area" ref={scrollAreaRef}>
        <div className="container-responsive">
          <div className="max-w-4xl mx-auto py-4 sm:py-6">
            <div ref={chatContainerRef} className="sm:px-2 pb-4">
                {messages.length === 0 && (
                  <div className="text-center py-16">
                    <div className="w-14 h-14 bg-gradient-to-br from-forest-700 to-forest rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-md">
                      <span className="text-white font-bold text-xl">A</span>
                    </div>
                    <h3 className="text-lg font-semibold text-light-text dark:text-dark-text mb-1">
                      Alex is getting ready
                    </h3>
                    <p className="text-sm text-light-text/60 dark:text-dark-text/60">
                      Your first question will appear in a moment.
                    </p>
                  </div>
                )}

                {messages.map((message, index) => {
                  const nextMsg = messages[index + 1];
                  const isAnswered = message.sender === 'ai' && nextMsg && nextMsg.sender === 'user';
                  const isActiveQuestion =
                    message.sender === 'ai' &&
                    !message.isStreaming &&
                    !!message.text &&
                    !isAnswered &&
                    !message.isGreeting &&
                    index === messages.length - 1;
                  const answeredTime = isAnswered ? nextMsg.timeTaken : undefined;
                  // A new question starts a new block, with a little more space above it.
                  const gap = index === 0 ? '' : message.sender === 'ai' ? 'mt-8 sm:mt-10' : 'mt-3 sm:mt-4';
                  return (
                  <div key={index} className={`w-full ${gap}`}>
                    {message.sender === 'user' ? (
                      <>
                        <div className="flex justify-end">
                          <div className="max-w-[88%] sm:max-w-[75%]">
                            <div className="px-4 py-3 sm:px-5 sm:py-3.5 rounded-2xl rounded-tr-md bg-forest text-white dark:bg-sage/90 dark:text-forest-900 shadow-sm">
                              <AnswerText text={message.text} className="text-[15px] sm:text-base leading-relaxed text-left break-words" />
                            </div>
                            {!message.isEvaluating && !message.evaluation && (
                              <div className="mt-1.5 flex items-center justify-end gap-2 text-[11px] text-light-text/45 dark:text-dark-text/45">
                                <span>You</span>
                                {message.timeTaken !== undefined && (
                                  <span className="font-mono tabular-nums">{formatTime(message.timeTaken)}</span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                        {(message.isEvaluating || message.evaluation) && (
                          <div className="mt-3 sm:pl-11">
                            <AnswerReview
                              evaluating={message.isEvaluating}
                              streamingText={message.streamingFeedback}
                              evaluation={message.evaluation}
                              timeTaken={message.timeTaken}
                              formatTime={formatTime}
                            />
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="flex items-start gap-2.5 sm:gap-3">
                        <div className="hidden sm:flex w-8 h-8 rounded-xl items-center justify-center flex-shrink-0 bg-gradient-to-br from-forest-700 to-forest shadow-sm mt-6">
                          <span className="text-white font-bold text-sm">A</span>
                        </div>
                        <div className="min-w-0 max-w-full sm:max-w-[85%]">
                          <div className="flex items-center gap-2 mb-1.5">
                            <span className="text-xs font-semibold text-forest-700 dark:text-sage">Alex</span>
                            {isActiveQuestion && timerRunning && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono tabular-nums bg-forest-50 dark:bg-sage/10 text-forest-700 dark:text-sage">
                                <span className="inline-block w-1.5 h-1.5 rounded-full bg-forest animate-pulse" />
                                {formatTime(elapsed)}
                              </span>
                            )}
                            {answeredTime !== undefined && (
                              <span className="text-[11px] font-mono tabular-nums text-light-text/45 dark:text-dark-text/45">
                                answered in {formatTime(answeredTime)}
                              </span>
                            )}
                          </div>
                          <div className="px-4 py-3 sm:px-5 sm:py-4 rounded-2xl rounded-tl-md bg-white dark:bg-dark-muted border border-light-border dark:border-dark-border shadow-sm text-light-text dark:text-dark-text">
                            <p className="text-[15px] sm:text-base leading-relaxed whitespace-pre-wrap break-words">
                              {message.text || (message.isStreaming ? ' ' : '')}
                              {message.isStreaming && (
                                <span className="inline-block w-0.5 h-[1.1em] bg-forest dark:bg-sage ml-0.5 align-middle animate-pulse" />
                              )}
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                  );
                })}

                {isGeneratingQuestion && !messages.some(m => m.isStreaming) && (
                  <div className="flex items-start gap-2.5 sm:gap-3 mt-8">
                    <div className="hidden sm:flex w-8 h-8 rounded-xl bg-gradient-to-br from-forest-700 to-forest items-center justify-center flex-shrink-0 shadow-sm mt-6">
                      <span className="text-white font-bold text-sm">A</span>
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-forest-700 dark:text-sage mb-1.5">Alex</div>
                      <div className="bg-white dark:bg-dark-muted border border-light-border dark:border-dark-border px-4 py-3 rounded-2xl rounded-tl-md shadow-sm">
                        <div className="flex items-center gap-2">
                          <div className="flex gap-1" aria-hidden="true">
                            <div className="w-1.5 h-1.5 bg-forest-400 rounded-full animate-bounce"></div>
                            <div className="w-1.5 h-1.5 bg-forest-400 rounded-full animate-bounce" style={{ animationDelay: '0.15s' }}></div>
                            <div className="w-1.5 h-1.5 bg-forest-400 rounded-full animate-bounce" style={{ animationDelay: '0.3s' }}></div>
                          </div>
                          <span className="text-sm text-light-text/60 dark:text-dark-text/60">Writing the next question</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
            </div>
          </div>
        </div>
      </div>

      {/* Input Bar – sticks above virtual keyboard on mobile */}
      <div className="interview-input-bar bg-light-bg/95 dark:bg-dark-bg/95 backdrop-blur-xl border-t border-light-border dark:border-dark-border z-40">
        <div className="container-responsive py-2.5 sm:py-4">
          <div className="max-w-4xl mx-auto">
            {answerMode === 'code' ? (
              <Suspense fallback={<div className="text-sm text-light-text/60 dark:text-dark-text/60 py-6 text-center">Loading code editor...</div>}>
                <CodeAnswerEditor
                  onSubmit={handleCodeAnswer}
                  onSwitchToText={() => setAnswerMode('text')}
                  disabled={isLoading || isGeneratingQuestion || !currentQuestion || isEndingInterview}
                />
              </Suspense>
            ) : (
            <>
            <ChatInterface
              onSendMessage={(text) => handleAnswer(text)}
              disabled={isLoading || isGeneratingQuestion || !currentQuestion || isEndingInterview}
              placeholder={
                isEndingInterview
                  ? "Ending interview session..."
                  : isGeneratingQuestion 
                    ? "Please wait for the next question..."
                    : currentQuestion 
                      ? "Type your answer..."
                      : "Preparing interview..."
              }
            />
            {currentQuestion && !isEndingInterview && (
              <div className="mt-1.5 flex items-center justify-between gap-3">
                <span className="hidden sm:inline text-[11px] text-light-text/45 dark:text-dark-text/45">
                  Enter to send · Shift + Enter for a new line
                </span>
                <button
                  type="button"
                  onClick={() => setAnswerMode('code')}
                  className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-forest dark:text-sage hover:underline underline-offset-2"
                >
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                  </svg>
                  Answer with code
                </button>
              </div>
            )}
            </>
            )}
          </div>
        </div>
      </div>

      {/* End Interview Loader */}
      {isEndingInterview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-md">
          <div className="bg-white/95 dark:bg-dark-bg/95 backdrop-blur-xl rounded-3xl shadow-2xl p-10 mx-4 max-w-xs w-full border border-white/20 dark:border-white/10">
            <div className="text-center">
              {/* Bar loader */}
              <div className="flex items-end justify-center gap-1 h-10 mb-6">
                {[0, 1, 2, 3, 4].map(i => (
                  <div
                    key={i}
                    className="w-1.5 rounded-full bg-forest dark:bg-sage"
                    style={{
                      animation: 'barPulse 1.2s ease-in-out infinite',
                      animationDelay: `${i * 0.15}s`,
                    }}
                  />
                ))}
              </div>

              <h3 className="text-lg font-semibold text-light-text dark:text-dark-text mb-1">
                Generating Summary
              </h3>
              <p className="text-sm text-light-text/60 dark:text-dark-text/60">
                Analyzing your responses...
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default InterviewSession;
