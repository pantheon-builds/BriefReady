'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppStage, BriefState, CopyFormat, PetMode, StudioTab, ProjectCategory, ClientMessage } from '@/types/brief';
import { PiiVault, previewMask } from '@/lib/piiShield';
import { listHistory } from '@/lib/encryptedHistory';
import { extractBrief, ExtractApiError, pingHealth, parseWhatsApp } from '@/lib/api';
import { nextId, SAMPLES, type SampleKey } from '@/lib/samples';
import {
  copyToClipboard,
  verifiedClaims,
  formatChecklistText,
  formatClientEmail,
  formatFullBriefMarkdown,
  formatFullBriefPlain,
  formatQuestionsReplyText,
  sourceDisplay,
} from '@/lib/formatters';
import Header from './Header';
import ParticleCanvas, { type ParticlePhase } from './ParticleCanvas';
import StageEntry from './StageEntry';
import StageLoading from './StageLoading';
import StageStudio from './StageStudio';
import CommandPalette, { type CommandItem } from './CommandPalette';
import PipCompanion from './PipCompanion';
import { Modal } from './Round3Tools';
import { ChatImport, HistoryDialog, PiiReveal, TeamExport } from './WorkspaceIntegrations';

function timeNowStamp(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

interface ToastState {
  msg: string;
  undo?: () => void;
}

export default function BriefReadyWorkspace() {
  const [stage, setStage] = useState<AppStage>('entry');
  const [integration, setIntegration] = useState<'import' | 'history' | 'share' | 'reveal' | null>(null);
  const [importedChat, setImportedChat] = useState(false);
  const [inputText, setInputText] = useState<string>('');
  const [activeSample, setActiveSample] = useState<SampleKey | null>(null);
  const [savedCount, setSavedCount] = useState<number>(0);
  const [brief, setBrief] = useState<BriefState | null>(null);
  const [piiEnabled, setPiiEnabled] = useState(true);
  const piiVault = useRef(new PiiVault());
  const preview = useMemo(() => (piiEnabled ? previewMask(inputText) : null), [inputText, piiEnabled]);
  const entryMaskedCount = useMemo(() => {
    const existingTokens = (inputText.match(/\[(?:EMAIL|UPI|PHONE)_\d+\]/g) || []).length;
    return existingTokens + (preview?.found || 0);
  }, [inputText, preview]);
  const [userSenderName, setUserSenderName] = useState('');
  const [dirty, setDirty] = useState(false);
  const [discardAction, setDiscardAction] = useState<(() => void) | null>(null);
  const [recoveryAvailable, setRecoveryAvailable] = useState(false);
  const [activeTab, setActiveTab] = useState<StudioTab>('brief');
  const [sourceCollapsed, setSourceCollapsed] = useState(false);
  const [usedFallback, setUsedFallback] = useState(false);
  const [hasSwept, setHasSwept] = useState(false);
  const [editedStamp, setEditedStamp] = useState('Edited just now');
  const [auditStamp, setAuditStamp] = useState('');

  const [isDark, setIsDark] = useState(false);
  const [isMac, setIsMac] = useState(false);
  const [winterEnabled, setWinterEnabled] = useState(true);
  const [winterPreferenceReady, setWinterPreferenceReady] = useState(false);

  const [validationHint, setValidationHint] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [particlePhase, setParticlePhase] = useState<ParticlePhase>('idle');
  const [burstTick, setBurstTick] = useState(0);
  const [isBursting, setIsBursting] = useState(false);
  const [loaderStep, setLoaderStep] = useState('Reading client message…');
  const [loaderElapsed, setLoaderElapsed] = useState('0.0');

  const [cmdOpen, setCmdOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [petMode, setPetMode] = useState<PetMode>('idle');
  const [petMessage, setPetMessage] = useState<string | null>(null);
  const [petUndo, setPetUndo] = useState<(() => void) | null>(null);
  const [petTucked, setPetTucked] = useState(false);
  const petTuckedRef = useRef(false);
  petTuckedRef.current = petTucked;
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
  const promoteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearAutoFocus = useCallback(() => setAutoFocusId(null), []);

  const cancelPendingRun = useCallback(() => {
    runIdRef.current += 1;
    activeTimersRef.current.forEach((t) => {
      clearTimeout(t as ReturnType<typeof setTimeout>);
      clearInterval(t as ReturnType<typeof setInterval>);
    });
    activeTimersRef.current = [];
  }, []);

  const updatePet = useCallback((mode: PetMode, msg: string | null, durationMs = 3200, undo?: () => void) => {
    setPetMode(mode);
    if (mode === 'error') setPetErrorTick((n) => n + 1);
    setPetMessage(msg);
    setPetUndo(() => undo || null);
    if (petTimerRef.current) clearTimeout(petTimerRef.current);
    if (msg && durationMs > 0) {
      petTimerRef.current = setTimeout(() => {
        setPetMessage(null);
        setPetUndo(null);
      }, durationMs);
    }
  }, []);

  const showToast = useCallback(
    (msg: string, undo?: () => void) => {
      if (!petTuckedRef.current) {
        updatePet('happy', msg, undo ? 5200 : 3400, undo);
        return;
      }
      setToast({ msg, undo });
      setToastVisible(true);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => setToastVisible(false), undo ? 4200 : 2600);
    },
    [updatePet]
  );

  useEffect(() => {
    pingHealth();
    setIsMac(/Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || ''));
    try {
      const saved = localStorage.getItem('briefready_theme');
      setWinterEnabled(localStorage.getItem('briefready_winter') !== 'off');
      setPetTucked(localStorage.getItem('briefready_pip') === 'tucked');
      setRecoveryAvailable(!!sessionStorage.getItem('briefready_masked_draft_v3'));
      setSavedCount(listHistory().length);
      const dark = saved === 'dark';
      setIsDark(dark);
      document.documentElement.classList.toggle('dark', dark);
    } catch {
      // Ignore
    }

    setWinterPreferenceReady(true);

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        if (document.querySelector('dialog[open]')) return;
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
      if (petThemeTimerRef.current) clearTimeout(petThemeTimerRef.current);
      if (promoteTimerRef.current) clearTimeout(promoteTimerRef.current);
    };
  }, [cancelPendingRun, updatePet]);

  useEffect(() => {
    document.body.setAttribute('data-stage', stage);
  }, [stage]);


  useEffect(() => {
    if (!winterPreferenceReady) return;
    document.body.classList.toggle('snow-off', !winterEnabled);
    try {
      localStorage.setItem('briefready_winter', winterEnabled ? 'on' : 'off');
    } catch {}
  }, [winterEnabled, winterPreferenceReady]);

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

  useEffect(() => {
    if (!dirty) return;
    const onLeave = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, [dirty]);

  const clearDraft = useCallback(() => {
    piiVault.current.clear();
    setImportedChat(false);
    setBrief(null);
    setInputText('');
    setActiveSample(null);
    setUserSenderName('');
    setDirty(false);
    setRecoveryAvailable(false);
    setPiiEnabled(true);
    try {
      sessionStorage.removeItem('briefready_masked_draft_v3');
    } catch {}
  }, []);

  const guardDiscard = (action: () => void) => {
    if (dirty) setDiscardAction(() => action);
    else action();
  };

  const saveMaskedDraft = () => {
    if (!brief) return;
    const m = (s: string) => previewMask(s).text;
    const safeBrief: BriefState = brief.maskEnabled
      ? brief
      : {
          ...brief,
          maskEnabled: true,
          title: m(brief.title),
          original_request: m(brief.original_request),
          confirmed: brief.confirmed.map((i) => ({ ...i, text: m(i.text), quote: i.quote ? m(i.quote) : i.quote })),
          unclear: brief.unclear.map((i) => ({ ...i, text: m(i.text), quote_if_available: i.quote_if_available ? m(i.quote_if_available) : i.quote_if_available })),
          missing: brief.missing.map((i) => ({ ...i, decision: m(i.decision) })),
          checklist: brief.checklist.map((i) => ({ ...i, text: m(i.text) })),
          questions: brief.questions.map((i) => ({ ...i, question: m(i.question) })),
        };
    try {
      sessionStorage.setItem('briefready_masked_draft_v3', JSON.stringify(safeBrief));
      setRecoveryAvailable(true);
      setDirty(false);
      showToast('Draft saved in this tab (contacts hidden)');
      updatePet('happy', 'Draft saved in this tab.');
    } catch {
      updatePet('error', 'Could not save the draft.');
    }
  };

  const openSavedBrief = (saved: BriefState) =>
    guardDiscard(() => {
      cancelPendingRun();
      piiVault.current.clear();
      setImportedChat(false);
      setIntegration(null);
      setBrief(saved);
      setInputText(saved.original_request);
      setUserSenderName('');
      setPiiEnabled(true);
      setStage('studio');
      setHasSwept(true);
      setDirty(false);
      setActiveTab('brief');
      setSourceCollapsed(window.innerWidth < 1024);
      setUsedFallback(saved.status === 'fallback');
      setErrorMessage(null);
      setValidationHint(null);
      setAuditStamp('');
      setEditedStamp('Restored just now');
      updatePet('happy', 'Saved brief restored.');
    });

  const restoreDraft = () => {
    try {
      const saved = JSON.parse(sessionStorage.getItem('briefready_masked_draft_v3') || 'null') as BriefState | null;
      if (!saved?.maskEnabled || typeof saved.original_request !== 'string' || !Array.isArray(saved.confirmed)) return;
      openSavedBrief(saved);
    } catch {
      updatePet('error', 'Saved draft could not be restored.');
    }
  };

  const transformBriefPii = useCallback((b: BriefState, mode: 'mask' | 'restore'): { brief: BriefState; changed: number } => {
    let changed = 0;
    const apply = (s: string) => {
      if (!s) return s;
      if (mode === 'mask') {
        const res = piiVault.current.mask(s);
        changed += res.found;
        return res.text;
      }
      const next = piiVault.current.restoreLocal(s);
      if (next !== s) changed++;
      return next;
    };
    const nextMessages = b.messages?.map((m) => ({
      ...m,
      sender: apply(m.sender),
      text: apply(m.text),
      ...(m.speaker ? { speaker: apply(m.speaker) } : {}),
    }));
    const reanchorSpan = (
      span: BriefState['confirmed'][number]['span'],
      nextQuote: string
    ) => {
      if (!span || !nextQuote || !nextMessages) return span;
      const msg = nextMessages.find((m) => m.id === span.message_id);
      if (!msg) return span;
      if (msg.text.slice(span.utf16_start, span.utf16_end) === nextQuote) return span;
      const idx = msg.text.indexOf(nextQuote);
      if (idx < 0) return span;
      return { ...span, utf16_start: idx, utf16_end: idx + nextQuote.length };
    };
    const nextBrief: BriefState = {
      ...b,
      maskEnabled: mode === 'mask',
      title: apply(b.title),
      original_request: apply(b.original_request),
      messages: nextMessages,
      confirmed: b.confirmed.map((c) => {
        const nextQuote = apply(c.quote);
        return {
          ...c,
          text: apply(c.text),
          quote: nextQuote,
          span: reanchorSpan(c.span, nextQuote),
          ...(c.originalQuote ? { originalQuote: apply(c.originalQuote) } : {}),
        };
      }),
      unclear: b.unclear.map((u) => {
        const nextQuote = u.quote_if_available ? apply(u.quote_if_available) : u.quote_if_available;
        return {
          ...u,
          text: apply(u.text),
          ...(nextQuote ? { quote_if_available: nextQuote, span: reanchorSpan(u.span, nextQuote) } : {}),
        };
      }),
      missing: b.missing.map((m) => ({ ...m, decision: apply(m.decision) })),
      checklist: b.checklist.map((item) => ({ ...item, text: apply(item.text) })),
      questions: b.questions.map((q) => ({ ...q, question: apply(q.question) })),
      conflicts: b.conflicts?.map((c) => ({
        ...c,
        summary: apply(c.summary),
        statements: c.statements.map((st) => ({
          ...st,
          value: apply(st.value),
          quote: apply(st.quote),
        })),
        ...(c.manualResolution ? { manualResolution: apply(c.manualResolution) } : {}),
      })),
    };
    return { brief: nextBrief, changed };
  }, []);

  const togglePiiShield = useCallback(() => {
    const next = !piiEnabled;
    setPiiEnabled(next);
    if (next) {
      let totalMasked = 0;
      if (inputText) {
        const res = piiVault.current.mask(inputText);
        if (res.text !== inputText) setInputText(res.text);
        totalMasked += res.found;
      }
      if (brief) {
        const { brief: nextBrief, changed } = transformBriefPii(brief, 'mask');
        setBrief(nextBrief);
        totalMasked = Math.max(totalMasked, changed);
      }
      const existingTokens = ((brief ? sourceDisplay(brief).text : inputText).match(/\[(?:EMAIL|UPI|PHONE)_\d+\]/g) || []).length;
      const count = Math.max(totalMasked, existingTokens);
      showToast(
        count > 0
          ? `Hid ${count} contact detail${count === 1 ? '' : 's'} on your device`
          : 'Contact hiding ON — phone numbers, emails & UPI IDs stay private'
      );
    } else {
      let restored = 0;
      if (inputText) {
        const nextText = piiVault.current.restoreLocal(inputText);
        if (nextText !== inputText) {
          setInputText(nextText);
          restored += (inputText.match(/\[(?:EMAIL|UPI|PHONE)_\d+\]/g) || []).length;
        }
      }
      if (brief) {
        const srcBefore = sourceDisplay(brief).text;
        const { brief: nextBrief, changed } = transformBriefPii(brief, 'restore');
        if (changed > 0) {
          setBrief(nextBrief);
          restored = Math.max(restored, (srcBefore.match(/\[(?:EMAIL|UPI|PHONE)_\d+\]/g) || []).length);
        } else {
          setBrief({ ...brief, maskEnabled: false });
        }
      }
      showToast(
        restored > 0
          ? `Restored ${restored} original contact item${restored === 1 ? '' : 's'} locally`
          : 'Contact hiding turned off'
      );
    }
  }, [piiEnabled, inputText, brief, transformBriefPii, showToast]);

  const runVerification = useCallback(
    async (
      text: string,
      forceFallback = false,
      options: { messages?: ClientMessage[]; rubricOverride?: ProjectCategory } = {}
    ) => {
      const trimmed = text.trim();
      if (stage === 'entry' && piiVault.current.restoreLocal(trimmed) === trimmed) piiVault.current.clear();
      if (trimmed.length > 8000 || (options.messages?.length || 0) > 20) {
        setValidationHint('Use at most 8,000 characters and 20 messages.');
        setErrorMessage('Input exceeds the supported size.');
        updatePet('error', 'Use at most 8,000 characters and 20 messages.');
        return;
      }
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
      ];
      activeTimersRef.current.push(timerInterval, ...phaseTimers);

      const clearPhaseTimers = () => {
        clearInterval(timerInterval);
        phaseTimers.forEach(clearTimeout);
      };

      try {
        const masked = piiEnabled ? piiVault.current.mask(trimmed).text : trimmed;
        let messages = options.messages?.map((m) => ({
          ...m,
          sender: piiEnabled ? piiVault.current.mask(m.sender).text : m.sender,
          text: piiEnabled ? piiVault.current.mask(m.text).text : m.text,
          ...(m.speaker ? { speaker: piiEnabled ? piiVault.current.mask(m.speaker).text : m.speaker } : {}),
        }));
        const senderName = userSenderName.trim()
          ? piiEnabled
            ? piiVault.current.mask(userSenderName.trim()).text
            : userSenderName.trim()
          : undefined;
        if (stage === 'entry' && importedChat && !forceFallback && !messages) {
          setLoaderStep('Parsing reviewed WhatsApp excerpt…');
          const parsed = await parseWhatsApp(masked, senderName);
          if (runIdRef.current !== myRunId) return;
          const speakers = new Set(parsed.messages.map((m) => m.speaker || m.sender));
          if (speakers.size > 1 && !parsed.messages.some((m) => m.sender === 'freelancer')) {
            throw new ExtractApiError(
              'Could not tell which messages are yours. Enter your WhatsApp display name below the box, or keep only client messages.'
            );
          }
          messages = parsed.messages;
        }
        const result = await extractBrief(masked, {
          ...options,
          messages,
          forceFallback,
          maskEnabled: piiEnabled,
          userSenderName: senderName,
        });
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
          setImportedChat(false);
          setInputText(result.brief.original_request);
          setDirty(false);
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
          } else if (result.brief.status === 'partial') {
            const partialMsg =
              result.brief.message ||
              `${verifiedClaims(result.brief).length} quotes verified · ambiguous wording moved to Unclear.`;
            updatePet('happy', partialMsg, 4800);
          } else {
            updatePet(
              'happy',
              `${verifiedClaims(result.brief).length} quotes verified · ${result.brief.questions.length} questions ready!`,
              3600
            );
          }
        }, 220);
        activeTimersRef.current.push(revealTimer);
      } catch (err) {
        clearPhaseTimers();
        if (runIdRef.current !== myRunId) return;
        setParticlePhase('idle');
        setStage(briefRef.current ? 'studio' : 'entry');
        const msg = err instanceof ExtractApiError ? err.message : 'Could not reach the extraction service';
        setErrorMessage(msg);
        updatePet('error', msg + ' — retry or use fallback.', 4500);
        if (petTucked) showToast(msg);
      }
    },
    [cancelPendingRun, showToast, updatePet, piiEnabled, userSenderName, stage, petTucked, importedChat]
  );

  const handleCopy = useCallback(
    async (format: CopyFormat, customText?: string) => {
      if (!brief) return false;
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
      } else if (format === 'checklist') {
        text = formatChecklistText(brief);
        label = 'Copied deliverables checklist';
      } else {
        text = formatQuestionsReplyText(brief);
        label = 'Copied WhatsApp questions';
      }
      if (customText !== undefined) text = customText;
      if (piiEnabled) text = piiVault.current.mask(text).text;
      const ok = await copyToClipboard(text);
      if (ok) {
        setAuditStamp(`Copied · ${timeNowStamp()}`);
        if (petTucked) showToast(label);
        updatePet('happy', 'Copied! Ready to paste in WhatsApp.', 2600);
      } else {
        if (petTucked) showToast('Copy failed — please select text manually');
        else updatePet('error', 'Copy failed — please select text manually');
      }
      return ok;
    },
    [activeTab, brief, showToast, updatePet, piiEnabled, petTucked]
  );

  useEffect(() => {
    let claimIdx = -1;
    const onStudioKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('dialog[open]') || cmdOpen) return;
      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }
      if (stage !== 'studio' || !brief) return;
      const key = e.key.toLowerCase();
      if (key === 'c') {
        e.preventDefault();
        void handleCopy(activeTab === 'questions' ? 'questions' : 'plain');
      } else if (key === 'j' || key === 'k') {
        const rows = Array.from(document.querySelectorAll<HTMLElement>('#stage-studio [data-claim-id]'));
        if (!rows.length) return;
        e.preventDefault();
        claimIdx = key === 'j' ? (claimIdx + 1) % rows.length : (claimIdx - 1 + rows.length) % rows.length;
        const row = rows[claimIdx];
        row.scrollIntoView({ behavior: 'smooth', block: 'center' });
        row.classList.remove('ev-pulse');
        void row.offsetWidth;
        row.classList.add('ev-pulse');
      } else if (e.key === ' ') {
        const rows = Array.from(document.querySelectorAll<HTMLElement>('#stage-studio [data-claim-id]'));
        if (claimIdx >= 0 && claimIdx < rows.length) {
          const pinBtn = rows[claimIdx].querySelector<HTMLButtonElement>('.quote-chip');
          if (pinBtn) {
            e.preventDefault();
            pinBtn.click();
          }
        }
      }
    };
    window.addEventListener('keydown', onStudioKey);
    return () => window.removeEventListener('keydown', onStudioKey);
  }, [stage, brief, activeTab, cmdOpen, handleCopy]);

  const markEdited = useCallback(() => {
    setEditedStamp(`Edited · ${timeNowStamp()}`);
    setDirty(true);
  }, []);

  const mutateBrief = useCallback(
    (fn: (b: BriefState) => BriefState, undoLabel?: string) => {
      const current = briefRef.current;
      if (!current) return;
      const snapshot = structuredClone(current);
      const next = fn(current);
      // Never keep edited contact data unmasked in a shielded brief. Keep source spans untouched.
      const safe = (value: string) => (current.maskEnabled ? piiVault.current.mask(value).text : value);
      const verifiedIds = new Set(verifiedClaims(next).map((i) => i.id));
      setBrief({
        ...next,
        locallyEdited: true,
        title: safe(next.title),
        confirmed: next.confirmed.map((i) => ({ ...i, text: safe(i.text) })),
        unclear: next.unclear.map((i) => ({ ...i, text: safe(i.text) })),
        missing: next.missing.map((i) => ({ ...i, decision: safe(i.decision) })),
        questions: next.questions.map((i) => ({ ...i, question: safe(i.question) })),
        checklist: next.checklist.map((i) => ({
          ...i,
          text: safe(i.text),
          ...(i.linked_requirement_ids?.some((id) => !verifiedIds.has(id))
            ? { verificationStatus: 'to_be_confirmed' as const }
            : {}),
        })),
      });
      if (undoLabel) {
        showToast(undoLabel, () => setBrief({ ...snapshot, locallyEdited: true }));
      }
      markEdited();
    },
    [markEdited, showToast]
  );

  const studioHandlers = {
    resolveConflict: (id: string, value: string) =>
      mutateBrief(
        (b) => ({
          ...b,
          conflicts: b.conflicts?.map((c) =>
            c.id === id
              ? { ...c, manualResolution: b.maskEnabled ? piiVault.current.mask(value).text : value }
              : c
          ),
        }),
        'Choice saved · remember to confirm with client'
      ),
    addTemplate: (decision: string) => {
      const cur = briefRef.current;
      if (cur && cur.missing.some((m) => m.decision.trim().toLowerCase() === decision.trim().toLowerCase())) {
        updatePet('happy', 'That decision is already in your brief!', 2400);
        return;
      }
      mutateBrief(
        (b) => ({
          ...b,
          missing: [...b.missing, { id: nextId('m'), decision }],
          questions: [
            ...b.questions,
            { id: nextId('q'), question: 'Could you confirm: ' + decision + '?', priority: 'Medium' },
          ],
        }),
        'Added decision & question'
      );
    },
    updateConfirmed: (id: string, text: string) => {
      if (!text.trim()) {
        mutateBrief((b) => ({ ...b, confirmed: b.confirmed.filter((i) => i.id !== id) }));
        return;
      }
      mutateBrief((b) => ({
        ...b,
        confirmed: b.confirmed.map((i) =>
          i.id === id
            ? {
                ...i,
                text,
                originalQuote: i.originalQuote || i.quote,
                quote: '',
                span: null,
                provenance: i.provenance === 'user_added' ? 'user_added' : 'user_edited',
              }
            : i
        ),
      }));
    },
    deleteConfirmed: (id: string) =>
      mutateBrief((b) => ({ ...b, confirmed: b.confirmed.filter((i) => i.id !== id) }), 'Item removed'),
    addConfirmed: () => {
      const id = nextId('c');
      setBrief((b) =>
        b
          ? {
              ...b,
              locallyEdited: true,
              confirmed: [...b.confirmed, { id, text: '', quote: '', provenance: 'user_added' }],
            }
          : b
      );
      markEdited();
      setAutoFocusId(id);
    },
    updateUnclear: (id: string, text: string) => {
      if (!text.trim()) {
        mutateBrief((b) => ({ ...b, unclear: b.unclear.filter((i) => i.id !== id) }));
        return;
      }
      mutateBrief((b) => ({
        ...b,
        unclear: b.unclear.map((i) =>
          i.id === id
            ? {
                ...i,
                text,
                originalQuote: i.originalQuote || i.quote_if_available,
                quote_if_available: '',
                span: null,
                provenance: 'user_edited',
              }
            : i
        ),
      }));
    },
    deleteUnclear: (id: string) =>
      mutateBrief((b) => ({ ...b, unclear: b.unclear.filter((i) => i.id !== id) }), 'Item removed'),
    promoteUnclear: (id: string) => {
      setJustPromotedId(id);
      if (promoteTimerRef.current) clearTimeout(promoteTimerRef.current);
      promoteTimerRef.current = setTimeout(() => setJustPromotedId((cur) => (cur === id ? null : cur)), 900);
      mutateBrief((b) => {
        const target = b.unclear.find((i) => i.id === id);
        if (!target) return b;
        return {
          ...b,
          unclear: b.unclear.filter((i) => i.id !== id),
          confirmed: [
            ...b.confirmed,
            {
              id: target.id,
              text: target.text,
              quote: '',
              originalQuote: target.quote_if_available,
              provenance: 'user_edited',
            },
          ],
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
      setBrief((b) =>
        b ? { ...b, locallyEdited: true, unclear: [...b.unclear, { id, text: '', quote_if_available: '' }] } : b
      );
      markEdited();
      setAutoFocusId(id);
    },
    updateMissing: (id: string, decision: string) => {
      if (!decision.trim()) {
        mutateBrief((b) => ({ ...b, missing: b.missing.filter((i) => i.id !== id) }));
        return;
      }
      mutateBrief((b) => ({
        ...b,
        missing: b.missing.map((i) => (i.id === id ? { ...i, decision } : i)),
      }));
    },
    deleteMissing: (id: string) =>
      mutateBrief((b) => ({ ...b, missing: b.missing.filter((i) => i.id !== id) }), 'Item removed'),
    resolveMissing: (id: string, answer: string) => {
      setJustPromotedId(id);
      if (promoteTimerRef.current) clearTimeout(promoteTimerRef.current);
      promoteTimerRef.current = setTimeout(() => setJustPromotedId((cur) => (cur === id ? null : cur)), 900);
      mutateBrief((b) => {
        const target = b.missing.find((i) => i.id === id);
        if (!target) return b;
        return {
          ...b,
          missing: b.missing.filter((i) => i.id !== id),
          confirmed: [
            ...b.confirmed,
            { id: target.id, text: `${target.decision}: ${answer}`, quote: '', provenance: 'user_added' },
          ],
        };
      }, 'Moved to Confirmed');
      updatePet('happy', 'Nice! One less missing decision.', 2600);
    },
    addMissing: () => {
      const id = nextId('m');
      setBrief((b) => (b ? { ...b, locallyEdited: true, missing: [...b.missing, { id, decision: '' }] } : b));
      markEdited();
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
        mutateBrief((b) => ({ ...b, checklist: b.checklist.filter((i) => i.id !== id) }));
        return;
      }
      mutateBrief((b) => ({
        ...b,
        checklist: b.checklist.map((i) =>
          i.id === id
            ? {
                ...i,
                text,
                provenance: 'user_edited',
                linked_requirement_ids: [],
                verificationStatus: 'to_be_confirmed',
              }
            : i
        ),
      }));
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
      setBrief((b) =>
        b
          ? {
              ...b,
              locallyEdited: true,
              checklist: [
                ...b.checklist,
                { id, text: '', status: 'pending', verificationStatus: 'to_be_confirmed', provenance: 'user_added' },
              ],
            }
          : b
      );
      markEdited();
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
        mutateBrief((b) => ({ ...b, questions: b.questions.filter((i) => i.id !== id) }));
        return;
      }
      mutateBrief((b) => ({
        ...b,
        questions: b.questions.map((q) => (q.id === id ? { ...q, question } : q)),
      }));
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
      setBrief((b) =>
        b ? { ...b, locallyEdited: true, questions: [...b.questions, { id, question: '', priority: 'High' }] } : b
      );
      markEdited();
      setAutoFocusId(id);
    },
  };

  const commands: CommandItem[] = [
    ...(stage === 'studio' && brief
      ? [
          { id: 'copy-plain', label: 'Copy Full Brief (WhatsApp / Plain)', hint: 'Copy', run: () => handleCopy('plain') },
          { id: 'copy-qs', label: 'Copy Client Questions Reply', hint: 'WA', run: () => handleCopy('questions') },
          { id: 'copy-md', label: 'Copy Full Brief (Markdown)', hint: '.md', run: () => handleCopy('markdown') },
          {
            id: 'toggle-src',
            label: sourceCollapsed ? 'Show Client Message Pane' : 'Hide Client Message Pane',
            hint: 'Layout',
            run: () => setSourceCollapsed((v) => !v),
          },
          {
            id: 'inspect-trace',
            label: 'Check Exact Quotes',
            hint: 'Quotes',
            run: () => {
              setActiveTab('brief');
              setTraceToggleTick((n) => n + 1);
            },
          },
          { id: 'tab-brief', label: 'Jump to Brief Tab', hint: 'Tab', run: () => setActiveTab('brief') },
          { id: 'tab-checklist', label: 'Jump to Checklist Tab', hint: 'Tab', run: () => setActiveTab('checklist') },
          { id: 'tab-questions', label: 'Jump to Questions Tab', hint: 'Tab', run: () => setActiveTab('questions') },
          ...(brief.conflicts?.length
            ? [
                {
                  id: 'jump-conflicts',
                  label: 'Jump to Conflicts',
                  hint: 'Review',
                  run: () => {
                    setActiveTab('brief');
                    requestAnimationFrame(() => document.getElementById('r3-conflicts')?.scrollIntoView({ block: 'start' }));
                  },
                },
              ]
            : []),
          {
            id: 'new-brief',
            label: 'Start a New Brief',
            hint: 'Reset',
            run: () =>
              guardDiscard(() => {
                cancelPendingRun();
                clearDraft();
                setStage('entry');
                setParticlePhase('idle');
                setErrorMessage(null);
                setValidationHint(null);
                updatePet('idle', null, 0);
              }),
          },
        ]
      : []),
    {
      id: 'open-history',
      label: 'Open Saved Briefs',
      hint: 'Saved',
      run: () => setIntegration('history'),
    },
    {
      id: 'pii-toggle',
      label: 'Toggle Hide Contacts',
      hint: 'Privacy',
      run: togglePiiShield,
    },
    {
      id: 'pet-toggle',
      label: petTucked ? 'Wake Pip Companion' : 'Hide Pip Companion',
      hint: 'Pip',
      run: () =>
        setPetTucked((v) => {
          const next = !v;
          try {
            localStorage.setItem('briefready_pip', next ? 'tucked' : 'awake');
          } catch {}
          return next;
        }),
    },
    { id: 'shortcuts', label: 'Show Keyboard Shortcuts', hint: '?', run: () => setShortcutsOpen(true) },
    { id: 'theme', label: 'Toggle Light / Dark Theme', hint: 'Theme', run: toggleTheme },
    ...(
      [
        ['demo', 'Load Sample: Playbook Demo Website'],
        ['hinglish', 'Load Sample: Hinglish WhatsApp'],
        ['agency', 'Load Sample: Vague Email'],
        ['landing', 'Load Sample: Landing Page DM'],
        ['art_portrait', 'Load Sample: Art & Portrait'],
        ['photo_event', 'Load Sample: Photo / Event'],
        ['adversarial', 'Load Sample: Stress Test'],
      ] as [SampleKey, string][]
    ).map(([k, label]) => ({
      id: `sample-${k}`,
      label,
      hint: 'Sample',
      run: () =>
        guardDiscard(() => {
          clearDraft();
          setStage('entry');
          const rawSample = SAMPLES[k].original_request;
          setInputText(piiVault.current.mask(rawSample).text);
          setActiveSample(k);
          setImportedChat(false);
        }),
    })),
  ];

  return (
    <>
      {discardAction && (
        <Modal
          alert
          title="Discard unsaved edits?"
          subtitle="This replaces your current brief. Unsaved changes will be lost."
          onClose={() => setDiscardAction(null)}
        >
          <div className="r3-sheet-footer">
            <span />
            <div className="flex items-center gap-2">
              <button
                type="button"
                autoFocus
                onClick={() => setDiscardAction(null)}
                className="r3-press px-3 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] text-[12.5px] font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                Keep editing
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = discardAction;
                  setDiscardAction(null);
                  action();
                }}
                className="r3-press px-3.5 py-1.5 rounded-lg bg-[var(--missing)] text-white text-[12.5px] font-medium hover:opacity-90 cursor-pointer"
              >
                Discard &amp; continue
              </button>
            </div>
          </div>
        </Modal>
      )}
      <ParticleCanvas stage={stage} phase={particlePhase} burstTick={burstTick} />

      <Header
        stage={stage}
        isDark={isDark}
        isMac={isMac}
        onGoHome={() =>
          guardDiscard(() => {
            cancelPendingRun();
            clearDraft();
            setStage('entry');
            setParticlePhase('idle');
            updatePet('idle', null, 0);
          })
        }
        onNewBrief={() =>
          guardDiscard(() => {
            cancelPendingRun();
            clearDraft();
            setStage('entry');
            setParticlePhase('idle');
            setErrorMessage(null);
            setValidationHint(null);
            updatePet('idle', null, 0);
          })
        }
        winterEnabled={winterEnabled}
        onToggleWinter={() => setWinterEnabled((v) => !v)}
        savedCount={savedCount}
        onOpenCommands={() => setCmdOpen(true)}
        onOpenHistory={() => setIntegration('history')}
        onClearDraft={() => {
          clearDraft();
          showToast('Local tab draft cleared');
          updatePet('idle', 'Local draft cleared.', 2400);
        }}
        onToggleTheme={toggleTheme}
      />

      <main className="relative z-10 flex-1 min-h-0 flex flex-col lg:overflow-hidden">
        <StageEntry
          active={stage === 'entry'}
          importedChat={importedChat}
          onImport={() => setIntegration('import')}
          winterEnabled={winterPreferenceReady && winterEnabled}
          inputText={inputText}
          activeSample={activeSample}
          piiEnabled={piiEnabled}
          maskedPreview={preview?.text}
          maskedCount={entryMaskedCount}
          onTogglePii={togglePiiShield}
          userSenderName={userSenderName}
          onSenderName={setUserSenderName}
          recoveryAvailable={recoveryAvailable}
          onRestoreDraft={restoreDraft}
          onDismissDraft={() => {
            setRecoveryAvailable(false);
            try {
              sessionStorage.removeItem('briefready_masked_draft_v3');
            } catch {}
            showToast('Draft dismissed');
          }}
          isMac={isMac}
          validationHint={validationHint}
          errorMessage={errorMessage}
          onChangeText={(val) => {
            if (!val) piiVault.current.clear();
            setInputText(val);
            setActiveSample(null);
            if (val.trim().length >= 10) setValidationHint(null);
          }}
          onPasteText={(pasted, start, end) => {
            if (start === 0 && end === inputText.length) piiVault.current.clear();
            const res = piiVault.current.mask(pasted);
            const nextVal = (inputText.slice(0, start) + res.text + inputText.slice(end)).slice(0, 8000);
            setInputText(nextVal);
            setActiveSample(null);
            setImportedChat(false);
            if (nextVal.trim().length >= 10) setValidationHint(null);
            if (res.found > 0) {
              showToast(`Hid ${res.found} contact detail${res.found === 1 ? '' : 's'} on your device`);
            }
          }}
          onPasteClipboard={async () => {
            try {
              const clip = await navigator.clipboard.readText();
              if (clip?.trim()) {
                piiVault.current.clear();
                const rawClip = clip.trim();
                if (piiEnabled) {
                  const res = piiVault.current.mask(rawClip);
                  setInputText(res.text);
                  showToast(res.found > 0 ? `Pasted & hid ${res.found} contact detail${res.found === 1 ? '' : 's'}` : 'Pasted from clipboard');
                } else {
                  setInputText(rawClip);
                  showToast('Pasted from clipboard');
                }
                setActiveSample(null);
                setImportedChat(false);
                return;
              }
            } catch {
              // Fallback toast
            }
            showToast(`Press ${isMac ? '⌘V' : 'Ctrl+V'} to paste`);
          }}
          onSelectSample={(key) => {
            piiVault.current.clear();
            const rawSample = SAMPLES[key].original_request;
            setInputText(piiEnabled ? piiVault.current.mask(rawSample).text : rawSample);
            setActiveSample(key);
            setImportedChat(false);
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
          piiEnabled={piiEnabled}
          onTogglePii={togglePiiShield}
          onSaveDraft={saveMaskedDraft}
          onHistory={() => setIntegration('history')}
          onShare={() => setIntegration('share')}
          onReveal={() => setIntegration('reveal')}
          canReveal={(() => {
            if (!brief?.maskEnabled) return false;
            const src = sourceDisplay(brief).text;
            return piiVault.current.restoreLocal(src) !== src;
          })()}
          onReverifyMessages={(messages, category) =>
            guardDiscard(() => {
              void runVerification(messages.map((m) => m.text).join('\n'), false, {
                messages,
                rubricOverride: category,
              });
            })
          }
          onOverrideCategory={(category) =>
            guardDiscard(() => {
              if (brief)
                void runVerification(brief.original_request, false, {
                  messages: brief.messages?.length ? brief.messages : undefined,
                  rubricOverride: category,
                });
            })
          }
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
          onReverify={(newText) =>
            guardDiscard(() => {
              setInputText(newText);
              void runVerification(newText, false);
            })
          }
          onRetryFallback={() =>
            guardDiscard(() => {
              if (brief)
                void runVerification(brief.original_request, false, {
                  messages: brief.messages?.length ? brief.messages : undefined,
                });
            })
          }
          handlers={studioHandlers}
        />
      </main>

      {integration === 'import' && (
        <ChatImport
          senderName={userSenderName}
          onSenderName={setUserSenderName}
          onClose={() => setIntegration(null)}
          onAccept={(text) => {
            piiVault.current.clear();
            if (piiEnabled) {
              const res = piiVault.current.mask(text);
              setInputText(res.text);
              if (res.found > 0) {
                showToast(`Imported & hid ${res.found} contact detail${res.found === 1 ? '' : 's'} on your device`);
              }
            } else {
              setInputText(text);
            }
            setActiveSample(null);
            setImportedChat(true);
            setValidationHint(null);
            setErrorMessage(null);
            setIntegration(null);
          }}
        />
      )}
      {integration === 'history' && (
        <HistoryDialog
          brief={stage === 'studio' ? brief : null}
          onCountChange={setSavedCount}
          onClose={() => setIntegration(null)}
          onRestore={(b) => {
            setIntegration(null);
            openSavedBrief(b);
          }}
        />
      )}
      {integration === 'share' && brief && <TeamExport brief={brief} onClose={() => setIntegration(null)} />}
      {integration === 'reveal' && brief && (
        <PiiReveal
          source={sourceDisplay(brief).text}
          restore={(s) => piiVault.current.restoreLocal(s)}
          onClose={() => setIntegration(null)}
        />
      )}
      {shortcutsOpen && (
        <Modal
          title="Studio Keyboard Shortcuts"
          subtitle="Work faster without touching the mouse"
          onClose={() => setShortcutsOpen(false)}
        >
          <div className="r3-sheet-section space-y-2.5 text-[13px] text-[var(--ink-secondary)]">
            <div className="flex items-center justify-between gap-4">
              <span>Command palette</span>
              <kbd className="font-mono-code text-[11px] px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--ink)]">
                {isMac ? '⌘K' : 'Ctrl K'}
              </kbd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span>Next / previous claim</span>
              <kbd className="font-mono-code text-[11px] px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--ink)]">
                J / K
              </kbd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span>Copy active tab output</span>
              <kbd className="font-mono-code text-[11px] px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--ink)]">
                C
              </kbd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span>Toggle shortcuts sheet</span>
              <kbd className="font-mono-code text-[11px] px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--ink)]">
                ?
              </kbd>
            </div>
          </div>
        </Modal>
      )}
      <CommandPalette open={cmdOpen} commands={commands} onClose={() => setCmdOpen(false)} />

      <PipCompanion
        mode={petMode}
        message={petMessage}
        undo={petUndo}
        onDismissMessage={() => {
          setPetMessage(null);
          setPetUndo(null);
        }}
        tucked={petTucked}
        errorTick={petErrorTick}
        onToggleTuck={(nextTucked) => {
          setPetTucked(nextTucked);
          try {
            localStorage.setItem('briefready_pip', nextTucked ? 'tucked' : 'awake');
          } catch {}
          if (!nextTucked) updatePet('happy', 'Back on watch!', 2400);
          else setPetMessage(null);
        }}
        onClickPip={() => {
          if (stage === 'studio' && brief) {
            updatePet(
              'happy',
              `${verifiedClaims(brief).length} verified · ${brief.questions.length} client questions ready!`,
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
