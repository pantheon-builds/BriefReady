'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppStage, BriefState, CopyFormat, PetMode, StudioTab } from '@/types/brief';
import { extractBrief, ExtractApiError, pingHealth } from '@/lib/api';
import { nextId, SAMPLES, type SampleKey } from '@/lib/samples';
import {
  copyToClipboard,
  formatChecklistText,
  formatClientEmail,
  formatFullBriefMarkdown,
  formatFullBriefPlain,
  formatQuestionsReplyText,
} from '@/lib/formatters';
import Header from './Header';
import ParticleCanvas, { type ParticlePhase } from './ParticleCanvas';
import StageEntry from './StageEntry';
import StageLoading from './StageLoading';
import StageStudio from './StageStudio';
import CommandPalette, { type CommandItem } from './CommandPalette';
import PipCompanion from './PipCompanion';

function timeNowStamp(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

interface ToastState {
  msg: string;
  undo?: () => void;
}

export default function BriefReadyWorkspace() {
  const [stage, setStage] = useState<AppStage>('entry');
  const [inputText, setInputText] = useState<string>('');
  const [brief, setBrief] = useState<BriefState | null>(null);
  const [activeTab, setActiveTab] = useState<StudioTab>('brief');
  const [sourceCollapsed, setSourceCollapsed] = useState(false);
  const [usedFallback, setUsedFallback] = useState(false);
  const [hasSwept, setHasSwept] = useState(false);
  const [editedStamp, setEditedStamp] = useState('Edited just now');
  const [auditStamp, setAuditStamp] = useState('');

  const [isDark, setIsDark] = useState(false);
  const [isMac, setIsMac] = useState(false);
  const [winterEnabled, setWinterEnabled] = useState(true);

  const [validationHint, setValidationHint] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [particlePhase, setParticlePhase] = useState<ParticlePhase>('idle');
  const [burstTick, setBurstTick] = useState(0);
  const [isBursting, setIsBursting] = useState(false);
  const [loaderStep, setLoaderStep] = useState('Reading client message…');
  const [loaderElapsed, setLoaderElapsed] = useState('0.0');

  const [cmdOpen, setCmdOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [petMode, setPetMode] = useState<PetMode>('idle');
  const [petMessage, setPetMessage] = useState<string | null>(null);
  const [petTucked, setPetTucked] = useState(false);
  const [petErrorTick, setPetErrorTick] = useState(0);

  const [toastVisible, setToastVisible] = useState(false);
  const [justPromotedId, setJustPromotedId] = useState<string | null>(null);
  const [badgeBumpTick, setBadgeBumpTick] = useState(0);
  const [traceToggleTick, setTraceToggleTick] = useState(0);
  const [autoFocusId, setAutoFocusId] = useState<string | null>(null);

  const briefRef = useRef<BriefState | null>(null);
  briefRef.current = brief;
  const runIdRef = useRef(0);
  const activeTimersRef = useRef<Array<ReturnType<typeof setTimeout> | ReturnType<typeof setInterval>>>([]);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const petTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const themeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const petThemeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearAutoFocus = useCallback(() => setAutoFocusId(null), []);

  const cancelPendingRun = useCallback(() => {
    runIdRef.current += 1;
    activeTimersRef.current.forEach((t) => {
      clearTimeout(t as ReturnType<typeof setTimeout>);
      clearInterval(t as ReturnType<typeof setInterval>);
    });
    activeTimersRef.current = [];
  }, []);

  const showToast = useCallback((msg: string, undo?: () => void) => {
    setToast({ msg, undo });
    setToastVisible(true);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastVisible(false), undo ? 4200 : 2600);
  }, []);

  const updatePet = useCallback((mode: PetMode, msg: string | null, durationMs = 3200) => {
    setPetMode(mode);
    if (mode === 'error') setPetErrorTick((n) => n + 1);
    setPetMessage(msg);
    if (petTimerRef.current) clearTimeout(petTimerRef.current);
    if (msg && durationMs > 0) {
      petTimerRef.current = setTimeout(() => setPetMessage(null), durationMs);
    }
  }, []);

  useEffect(() => {
    pingHealth();
    setIsMac(/Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || ''));
    try {
      const saved = localStorage.getItem('briefready_theme');
      const dark = saved === 'dark';
      setIsDark(dark);
      document.documentElement.classList.toggle('dark', dark);
    } catch {
      // Ignore
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    };
    const introTimer = setTimeout(() => {
      if (runIdRef.current === 0) {
        updatePet('idle', 'Hi! I’m Pip — paste a client chat and I’ll verify every quote.', 4500);
      }
    }, 900);

    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(introTimer);
      window.removeEventListener('keydown', onKeyDown);
      cancelPendingRun();
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (petTimerRef.current) clearTimeout(petTimerRef.current);
      if (themeTimerRef.current) clearTimeout(themeTimerRef.current);
    };
  }, [cancelPendingRun, updatePet]);

  useEffect(() => {
    document.body.setAttribute('data-stage', stage);
  }, [stage]);

  useEffect(() => {
    document.body.classList.toggle('snow-off', !winterEnabled);
  }, [winterEnabled]);

  const toggleTheme = useCallback(() => {
    const html = document.documentElement;
    html.classList.add('theme-transitioning');
    if (themeTimerRef.current) clearTimeout(themeTimerRef.current);
    const next = !isDark;
    setIsDark(next);
    html.classList.toggle('dark', next);
    try {
      localStorage.setItem('briefready_theme', next ? 'dark' : 'light');
    } catch {
      // Ignore
    }
    if (petThemeTimerRef.current) clearTimeout(petThemeTimerRef.current);
    if (stage !== 'loading') {
      const nextMode: PetMode = next ? 'sleepy' : 'sunlit';
      const nextMsg = next ? 'Cozy dark mode… zzz' : 'Whoa, bright sunshine!';
      updatePet(nextMode, nextMsg, 4600);
      petThemeTimerRef.current = setTimeout(() => {
        setPetMode((curr) => (curr === nextMode ? 'idle' : curr));
      }, 4600);
    }
    themeTimerRef.current = setTimeout(() => {
      html.classList.remove('theme-transitioning');
    }, 460);
  }, [isDark, stage, updatePet]);

  const runVerification = useCallback(
    async (text: string, forceFallback = false) => {
      const trimmed = text.trim();
      if (trimmed.length < 10) {
        setValidationHint('Paste at least a sentence (10+ characters) so BriefReady can verify exact quotes.');
        updatePet('error', 'Need at least a full sentence (10+ chars)!', 3000);
        document.getElementById('entry-textarea')?.focus();
        return;
      }

      cancelPendingRun();
      const myRunId = runIdRef.current;

      setValidationHint(null);
      setErrorMessage(null);
      setHasSwept(false);
      setIsBursting(false);
      setParticlePhase('charge');
      setStage('loading');
      setLoaderStep('Reading client message…');
      setLoaderElapsed('0.0');
      updatePet('working', 'Checking every claim against exact quotes…', 0);

      const startTs = performance.now();
      const timerInterval = setInterval(() => {
        setLoaderElapsed(((performance.now() - startTs) / 1000).toFixed(1));
      }, 60);

      const phaseTimers = [
        setTimeout(() => setLoaderStep('Extracting requirements & gaps…'), 420),
        setTimeout(() => setLoaderStep('Verifying exact verbatim quotes…'), 1200),
        setTimeout(() => setLoaderStep('Building checklist & client questions…'), 3200),
        setTimeout(() => setLoaderStep('Still verifying — almost ready…'), 6500),
        setTimeout(() => setLoaderStep('Running final verification pass…'), 11500),
      ];  // Local UI development mode when backend URL is not configured yet
      activeTimersRef.current.push(timerInterval, ...phaseTimers);

      const clearPhaseTimers = () => {
        clearInterval(timerInterval);
        phaseTimers.forEach(clearTimeout);
      };

      try {
        const result = await extractBrief(trimmed, { forceFallback });
        clearPhaseTimers();
        if (runIdRef.current !== myRunId) return;

        setParticlePhase('burst');
        setIsBursting(true);
        setBurstTick((n) => n + 1);

        const revealTimer = setTimeout(() => {
          if (runIdRef.current !== myRunId) return;
          setIsBursting(false);
          setParticlePhase('idle');
          setBrief(result.brief);
          setUsedFallback(result.usedFallback);
          setActiveTab('brief');
          setSourceCollapsed(window.innerWidth < 1024);
          setEditedStamp('Edited just now');
          setAuditStamp('');
          setStage('studio');
          const sweepTimer = setTimeout(() => {
            if (runIdRef.current === myRunId) setHasSwept(true);
          }, 1200);
          activeTimersRef.current.push(sweepTimer);
          if (result.cleanedWhatsAppCount > 0) {
            showToast(`Cleaned ${result.cleanedWhatsAppCount} WhatsApp timestamp(s)`);
          }
          if (result.usedFallback || result.brief.status === 'fallback') {
            updatePet(
              'error',
              'Fallback mode — live verification unavailable. Please review manually.',
              4200
            );
          } else {
            updatePet(
              'happy',
              `${result.brief.confirmed.length} quotes verified · ${result.brief.questions.length} questions ready!`,
              3600
            );
          }
        }, 220);
        activeTimersRef.current.push(revealTimer);
      } catch (err) {
        clearPhaseTimers();
        if (runIdRef.current !== myRunId) return;
        setParticlePhase('idle');
        setStage('entry');
        const msg =
          err instanceof ExtractApiError ? err.message : 'Could not reach the extraction service';
        setErrorMessage(msg);
        updatePet('error', 'API timed out — hit Retry or Use fallback!', 4500);
      }
    },
    [cancelPendingRun, showToast, updatePet]
  );

  const handleCopy = useCallback(
    async (format: CopyFormat) => {
      if (!brief) return;
      let text = '';
      let label = 'Copied to clipboard';
      if (format === 'plain') {
        text = activeTab === 'checklist' ? formatChecklistText(brief) : formatFullBriefPlain(brief);
        label = activeTab === 'checklist' ? 'Copied deliverables checklist' : 'Copied WhatsApp/plain brief';
      } else if (format === 'markdown') {
        text = formatFullBriefMarkdown(brief);
        label = 'Copied Markdown brief';
      } else if (format === 'email') {
        text = formatClientEmail(brief);
        label = 'Copied client email draft';
      } else {
        text = formatQuestionsReplyText(brief);
        label = 'Copied WhatsApp questions';
      }
      const ok = await copyToClipboard(text);
      if (ok) {
        setAuditStamp(`Copied · ${timeNowStamp()}`);
        showToast(label);
        updatePet('happy', 'Copied! Ready to paste in WhatsApp.', 2600);
      } else {
        showToast('Copy failed — please select text manually');
      }
    },
    [activeTab, brief, showToast, updatePet]
  );

  const markEdited = useCallback(() => setEditedStamp(`Edited · ${timeNowStamp()}`), []);

  const mutateBrief = useCallback(
    (fn: (b: BriefState) => BriefState, undoLabel?: string) => {
      const current = briefRef.current;
      if (!current) return;
      const snapshot = structuredClone(current);
      const next = fn(current);
      setBrief(next);
      if (undoLabel) {
        showToast(undoLabel, () => setBrief(snapshot));
      }
      markEdited();
    },
    [markEdited, showToast]
  );

  const studioHandlers = {
    updateConfirmed: (id: string, text: string) => {
      if (!text.trim()) {
        setBrief((b) => (b ? { ...b, confirmed: b.confirmed.filter((i) => i.id !== id) } : b));
        return;
      }
      mutateBrief((b) => ({ ...b, confirmed: b.confirmed.map((i) => (i.id === id ? { ...i, text } : i)) }));
    },
    deleteConfirmed: (id: string) =>
      mutateBrief((b) => ({ ...b, confirmed: b.confirmed.filter((i) => i.id !== id) }), 'Item removed'),
    addConfirmed: () => {
      const id = nextId('c');
      setBrief((b) => (b ? { ...b, confirmed: [...b.confirmed, { id, text: '', quote: '' }] } : b));
      setAutoFocusId(id);
    },
    updateUnclear: (id: string, text: string) => {
      if (!text.trim()) {
        setBrief((b) => (b ? { ...b, unclear: b.unclear.filter((i) => i.id !== id) } : b));
        return;
      }
      mutateBrief((b) => ({ ...b, unclear: b.unclear.map((i) => (i.id === id ? { ...i, text } : i)) }));
    },
    deleteUnclear: (id: string) =>
      mutateBrief((b) => ({ ...b, unclear: b.unclear.filter((i) => i.id !== id) }), 'Item removed'),
    promoteUnclear: (id: string) => {
      setJustPromotedId(id);
      setTimeout(() => setJustPromotedId((cur) => (cur === id ? null : cur)), 900);
      mutateBrief((b) => {
        const target = b.unclear.find((i) => i.id === id);
        if (!target) return b;
        return {
          ...b,
          unclear: b.unclear.filter((i) => i.id !== id),
          confirmed: [...b.confirmed, { id: target.id, text: target.text, quote: target.quote_if_available }],
        };
      }, 'Moved to Confirmed');
    },
    askUnclear: (id: string) => {
      setBadgeBumpTick((n) => n + 1);
      mutateBrief((b) => {
        const target = b.unclear.find((i) => i.id === id);
        if (!target) return b;
        return {
          ...b,
          questions: [
            { id: nextId('q'), question: `Could you clarify: ${target.text}?`, priority: 'High' },
            ...b.questions,
          ],
        };
      }, 'Added to Questions tab');
    },
    addUnclear: () => {
      const id = nextId('u');
      setBrief((b) => (b ? { ...b, unclear: [...b.unclear, { id, text: '', quote_if_available: '' }] } : b));
      setAutoFocusId(id);
    },
    updateMissing: (id: string, decision: string) => {
      if (!decision.trim()) {
        setBrief((b) => (b ? { ...b, missing: b.missing.filter((i) => i.id !== id) } : b));
        return;
      }
      mutateBrief((b) => ({ ...b, missing: b.missing.map((i) => (i.id === id ? { ...i, decision } : i)) }));
    },
    deleteMissing: (id: string) =>
      mutateBrief((b) => ({ ...b, missing: b.missing.filter((i) => i.id !== id) }), 'Item removed'),
    resolveMissing: (id: string, answer: string) => {
      setJustPromotedId(id);
      setTimeout(() => setJustPromotedId((cur) => (cur === id ? null : cur)), 900);
      mutateBrief((b) => {
        const target = b.missing.find((i) => i.id === id);
        if (!target) return b;
        return {
          ...b,
          missing: b.missing.filter((i) => i.id !== id),
          confirmed: [...b.confirmed, { id: target.id, text: `${target.decision}: ${answer}`, quote: '' }],
        };
      }, 'Moved to Confirmed');
      updatePet('happy', 'Nice! One less missing decision.', 2600);
    },
    addMissing: () => {
      const id = nextId('m');
      setBrief((b) => (b ? { ...b, missing: [...b.missing, { id, decision: '' }] } : b));
      setAutoFocusId(id);
    },
    toggleChecklist: (id: string) =>
      mutateBrief((b) => ({
        ...b,
        checklist: b.checklist.map((i) =>
          i.id === id ? { ...i, status: i.status === 'done' ? 'pending' : 'done' } : i
        ),
      })),
    updateChecklist: (id: string, text: string) => {
      if (!text.trim()) {
        setBrief((b) => (b ? { ...b, checklist: b.checklist.filter((i) => i.id !== id) } : b));
        return;
      }
      mutateBrief((b) => ({ ...b, checklist: b.checklist.map((i) => (i.id === id ? { ...i, text } : i)) }));
    },
    moveChecklist: (idx: number, dir: -1 | 1) =>
      mutateBrief((b) => {
        const next = [...b.checklist];
        const swap = idx + dir;
        if (swap < 0 || swap >= next.length) return b;
        [next[idx], next[swap]] = [next[swap], next[idx]];
        return { ...b, checklist: next };
      }),
    reorderChecklist: (fromIdx: number, toIdx: number) =>
      mutateBrief((b) => {
        const arr = [...b.checklist];
        const [moved] = arr.splice(fromIdx, 1);
        if (!moved) return b;
        arr.splice(toIdx, 0, moved);
        return { ...b, checklist: arr };
      }),
    deleteChecklist: (id: string) =>
      mutateBrief((b) => ({ ...b, checklist: b.checklist.filter((i) => i.id !== id) }), 'Deliverable removed'),
    addChecklist: () => {
      const id = nextId('k');
      setBrief((b) => (b ? { ...b, checklist: [...b.checklist, { id, text: '', status: 'pending' }] } : b));
      setAutoFocusId(id);
    },
    toggleQuestionPriority: (id: string) =>
      mutateBrief((b) => ({
        ...b,
        questions: b.questions.map((q) =>
          q.id === id ? { ...q, priority: q.priority === 'High' ? 'Medium' : 'High' } : q
        ),
      })),
    updateQuestion: (id: string, question: string) => {
      if (!question.trim()) {
        setBrief((b) => (b ? { ...b, questions: b.questions.filter((q) => q.id !== id) } : b));
        return;
      }
      mutateBrief((b) => ({ ...b, questions: b.questions.map((q) => (q.id === id ? { ...q, question } : q)) }));
    },
    moveQuestion: (idx: number, dir: -1 | 1) =>
      mutateBrief((b) => {
        const next = [...b.questions];
        const swap = idx + dir;
        if (swap < 0 || swap >= next.length) return b;
        [next[idx], next[swap]] = [next[swap], next[idx]];
        return { ...b, questions: next };
      }),
    reorderQuestion: (fromIdx: number, toIdx: number) =>
      mutateBrief((b) => {
        const arr = [...b.questions];
        const [moved] = arr.splice(fromIdx, 1);
        if (!moved) return b;
        arr.splice(toIdx, 0, moved);
        return { ...b, questions: arr };
      }),
    deleteQuestion: (id: string) =>
      mutateBrief((b) => ({ ...b, questions: b.questions.filter((q) => q.id !== id) }), 'Question removed'),
    addQuestion: () => {
      const id = nextId('q');
      setBrief((b) => (b ? { ...b, questions: [...b.questions, { id, question: '', priority: 'High' }] } : b));
      setAutoFocusId(id);
    },
  };

  const commands: CommandItem[] = [
    ...(stage === 'studio' && brief
      ? [
        { id: 'copy-plain', label: 'Copy Full Brief (WhatsApp / Plain)', hint: 'Copy', run: () => handleCopy('plain') },
        { id: 'copy-qs', label: 'Copy Client Questions Reply', hint: 'WA', run: () => handleCopy('questions') },
        { id: 'copy-md', label: 'Copy Full Brief (Markdown)', hint: '.md', run: () => handleCopy('markdown') },
        { id: 'toggle-src', label: sourceCollapsed ? 'Show Client Message Pane' : 'Hide Client Message Pane', hint: 'Layout', run: () => setSourceCollapsed((v) => !v) },
        { id: 'inspect-trace', label: 'Inspect Verification Trace', hint: 'Audit', run: () => { setActiveTab('brief'); setTraceToggleTick((n) => n + 1); } },
        { id: 'tab-brief', label: 'Jump to Brief Tab', hint: 'Tab', run: () => setActiveTab('brief') },
        { id: 'tab-checklist', label: 'Jump to Checklist Tab', hint: 'Tab', run: () => setActiveTab('checklist') },
        { id: 'tab-questions', label: 'Jump to Questions Tab', hint: 'Tab', run: () => setActiveTab('questions') },
        {
          id: 'new-brief',
          label: 'Start a New Brief',
          hint: 'Reset',
          run: () => {
            cancelPendingRun();
            setInputText('');
            setStage('entry');
            setParticlePhase('idle');
            setErrorMessage(null);
            setValidationHint(null);
            updatePet('idle', null, 0);
          },
        },
      ]
      : []),
    { id: 'pet-toggle', label: petTucked ? 'Wake Pip Companion (/pet)' : 'Hide Pip Companion (/pet)', hint: 'Pet', run: () => setPetTucked((v) => !v) },
    { id: 'theme', label: 'Toggle Light / Dark Theme', hint: 'Theme', run: toggleTheme },
    ...(
      [
        ['demo', 'Load Sample: Playbook Demo Website'],
        ['hinglish', 'Load Sample: Hinglish WhatsApp'],
        ['agency', 'Load Sample: Vague Email'],
        ['landing', 'Load Sample: Landing Page DM'],
      ] as [SampleKey, string][]
    ).map(([k, label]) => ({
      id: `sample-${k}`,
      label,
      hint: 'Sample',
      run: () => {
        setInputText(SAMPLES[k].original_request);
        runVerification(SAMPLES[k].original_request);
      },
    })),
  ];

  return (
    <>
      <ParticleCanvas stage={stage} phase={particlePhase} burstTick={burstTick} />

      <Header
        stage={stage}
        isDark={isDark}
        isMac={isMac}
        onGoHome={() => {
          cancelPendingRun();
          setStage('entry');
          setParticlePhase('idle');
          updatePet('idle', null, 0);
        }}
        onNewBrief={() => {
          cancelPendingRun();
          setInputText('');
          setStage('entry');
          setParticlePhase('idle');
          setErrorMessage(null);
          setValidationHint(null);
          updatePet('idle', null, 0);
        }}
        winterEnabled={winterEnabled}
        onToggleWinter={() => setWinterEnabled((v) => !v)}
        onOpenCommands={() => setCmdOpen(true)}
        onToggleTheme={toggleTheme}
      />

      <main className="relative z-10 flex-1 min-h-0 flex flex-col lg:overflow-hidden">
        <StageEntry
          active={stage === 'entry'}
          winterEnabled={winterEnabled}
          inputText={inputText}
          isMac={isMac}
          validationHint={validationHint}
          errorMessage={errorMessage}
          onChangeText={(val) => {
            setInputText(val);
            if (val.trim().length >= 10) setValidationHint(null);
          }}
          onPasteClipboard={async () => {
            try {
              const clip = await navigator.clipboard.readText();
              if (clip?.trim()) {
                setInputText(clip.trim().slice(0, 8000));
                showToast('Pasted from clipboard');
                return;
              }
            } catch {
              // Fallback toast
            }
            showToast(`Press ${isMac ? '⌘V' : 'Ctrl+V'} to paste`);
          }}
          onSelectSample={(key) => {
            setInputText(SAMPLES[key].original_request);
            setValidationHint(null);
            setErrorMessage(null);
          }}
          onVerify={() => runVerification(inputText, false)}
          onUseFallback={() => runVerification(inputText, true)}
        />

        <StageLoading
          active={stage === 'loading'}
          stepText={loaderStep}
          elapsedSec={loaderElapsed}
          isBursting={isBursting}
        />

        <StageStudio
          active={stage === 'studio'}
          brief={brief}
          activeTab={activeTab}
          sourceCollapsed={sourceCollapsed}
          usedFallback={usedFallback}
          hasSwept={hasSwept}
          editedStamp={editedStamp}
          auditStamp={auditStamp}
          justPromotedId={justPromotedId}
          badgeBumpTick={badgeBumpTick}
          traceToggleTick={traceToggleTick}
          autoFocusId={autoFocusId}
          onClearAutoFocus={clearAutoFocus}
          onChangeTab={setActiveTab}
          onToggleSource={setSourceCollapsed}
          onUpdateTitle={(title) => mutateBrief((b) => ({ ...b, title }))}
          onCopy={handleCopy}
          onReverify={(newText) => {
            setInputText(newText);
            runVerification(newText, false);
          }}
          onRetryFallback={() => brief && runVerification(brief.original_request, false)}
          handlers={studioHandlers}
        />
      </main>

      <CommandPalette open={cmdOpen} commands={commands} onClose={() => setCmdOpen(false)} />

      <PipCompanion
        mode={petMode}
        message={petMessage}
        tucked={petTucked}
        errorTick={petErrorTick}
        onToggleTuck={(nextTucked) => {
          setPetTucked(nextTucked);
          if (!nextTucked) updatePet('happy', 'Back on watch!', 2400);
          else setPetMessage(null);
        }}
        onClickPip={() => {
          if (stage === 'studio' && brief) {
            updatePet(
              'happy',
              `${brief.confirmed.length} confirmed · ${brief.questions.length} client questions ready!`,
              3200
            );
          } else {
            updatePet('happy', 'Hi! I’m Pip — paste a client chat or hit Demo: Website!', 3200);
          }
        }}
      />

      <div
        id="toast"
        role="status"
        aria-live="polite"
        style={{ boxShadow: 'var(--shadow-float)' }}
        className={`toast-bar ${toastVisible ? 'visible' : ''} fixed bottom-5 left-1/2 z-50 px-4 py-2.5 rounded-full bg-[var(--ink)] text-[var(--bg)] text-[13px] font-medium flex items-center gap-3`}
      >
        <span>{toast?.msg || ''}</span>
        {toast?.undo && (
          <button
            type="button"
            onClick={() => {
              toast.undo?.();
              setToastVisible(false);
            }}
            className="underline font-semibold opacity-90 hover:opacity-100 cursor-pointer"
          >
            Undo
          </button>
        )}
      </div>
    </>
  );
}
