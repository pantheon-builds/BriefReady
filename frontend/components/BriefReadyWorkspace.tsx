'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppStage, BriefState, CopyFormat, PetMode, StudioTab, ProjectCategory, ClientMessage } from '@/types/brief';
import { PiiVault, previewMask } from '@/lib/piiShield';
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
} from '@/lib/formatters';
import Header from './Header';
import ParticleCanvas, { type ParticlePhase } from './ParticleCanvas';
import StageEntry from './StageEntry';
import StageLoading from './StageLoading';
import StageStudio from './StageStudio';
import CommandPalette, { type CommandItem } from './CommandPalette';
import PipCompanion from './PipCompanion';
import { Modal } from './Round3Tools';
import {ChatImport,HistoryDialog,PiiReveal,TeamExport} from './WorkspaceIntegrations';
import {sourceDisplay} from '@/lib/formatters';

function timeNowStamp(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

interface ToastState {
  msg: string;
  undo?: () => void;
}

export default function BriefReadyWorkspace() {
  const [stage, setStage] = useState<AppStage>('entry');
  const [integration,setIntegration]=useState<'import'|'history'|'share'|'reveal'|null>(null);
  const [importedChat,setImportedChat]=useState(false);
  const [inputText, setInputText] = useState<string>('');
  const [brief, setBrief] = useState<BriefState | null>(null);
  const [piiEnabled, setPiiEnabled] = useState(true);
  const piiVault = useRef(new PiiVault());
  const preview = useMemo(() => piiEnabled ? previewMask(inputText) : null, [inputText, piiEnabled]);
  const [userSenderName, setUserSenderName] = useState('');
  const [dirty, setDirty] = useState(false);
  const [discardAction,setDiscardAction]=useState<(()=>void)|null>(null);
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
      setWinterEnabled(localStorage.getItem('briefready_winter') !== 'off');
      setPetTucked(localStorage.getItem('briefready_pip') === 'tucked');
      setRecoveryAvailable(!!sessionStorage.getItem('briefready_masked_draft_v3'));
      const dark = saved === 'dark';
      setIsDark(dark);
      document.documentElement.classList.toggle('dark', dark);
    } catch {
      // Ignore
    }

    setWinterPreferenceReady(true);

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
    if (!winterPreferenceReady) return;
    document.body.classList.toggle('snow-off', !winterEnabled);
    try { localStorage.setItem('briefready_winter', winterEnabled ? 'on' : 'off'); } catch {}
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
    const onLeave = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, [dirty]);
  const clearDraft = useCallback(() => {
    piiVault.current.clear(); setImportedChat(false); setBrief(null); setInputText(''); setUserSenderName(''); setDirty(false);
    setRecoveryAvailable(false); setPiiEnabled(true);
    try { sessionStorage.removeItem('briefready_masked_draft_v3'); } catch {}
  }, []);
  const guardDiscard=(action:()=>void)=>{if(dirty)setDiscardAction(()=>action);else action();};
  const saveMaskedDraft = () => {
    if (!brief?.maskEnabled) { updatePet('error', 'Enable PII Shield and re-verify before saving a draft.'); return; }
    if (!window.confirm('Save the masked draft in this browser tab? Review for any personal details the shield missed.')) return;
    try { sessionStorage.setItem('briefready_masked_draft_v3', JSON.stringify(brief)); setRecoveryAvailable(true); setDirty(false); updatePet('happy', 'Masked draft saved in this tab.'); } catch { updatePet('error','Could not save the draft.'); }
  };
  const openSavedBrief=(saved:BriefState)=>guardDiscard(()=>{
    cancelPendingRun();piiVault.current.clear();setImportedChat(false);setIntegration(null);setBrief(saved);setInputText(saved.original_request);setUserSenderName('');setPiiEnabled(true);setStage('studio');setHasSwept(true);setDirty(false);setActiveTab('brief');setSourceCollapsed(window.innerWidth<1024);setUsedFallback(saved.status==='fallback');setErrorMessage(null);setValidationHint(null);setAuditStamp('');setEditedStamp('Restored just now');updatePet('happy','Encrypted brief restored.');
  });
  const restoreDraft = () => {
    try {
      const saved = JSON.parse(sessionStorage.getItem('briefready_masked_draft_v3') || 'null') as BriefState | null;
      if (!saved?.maskEnabled || typeof saved.original_request !== 'string' || !Array.isArray(saved.confirmed)) return;
      openSavedBrief(saved);
    } catch { updatePet('error','Saved draft could not be restored.'); }
  };
  const runVerification = useCallback(
    async (text: string, forceFallback = false, options: {messages?: ClientMessage[]; rubricOverride?: ProjectCategory} = {}) => {
      const trimmed = text.trim();
      if (stage === 'entry') piiVault.current.clear();
      if (trimmed.length > 8000 || (options.messages?.length || 0) > 20) { setValidationHint('Use at most 8,000 characters and 20 messages.'); setErrorMessage('Input exceeds the supported size.'); updatePet('error','Use at most 8,000 characters and 20 messages.'); return; }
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
        const masked = piiEnabled ? piiVault.current.mask(trimmed).text : trimmed;
        let messages = options.messages?.map(m => ({ ...m, sender:piiEnabled ? piiVault.current.mask(m.sender).text : m.sender, text: piiEnabled ? piiVault.current.mask(m.text).text : m.text, ...(m.speaker ? { speaker: piiEnabled ? piiVault.current.mask(m.speaker).text : m.speaker } : {}) }));
        const senderName = userSenderName.trim() ? (piiEnabled ? piiVault.current.mask(userSenderName.trim()).text : userSenderName.trim()) : undefined;
        if(stage==='entry'&&importedChat&&!forceFallback&&!messages){
          setLoaderStep('Parsing reviewed WhatsApp excerpt…');
          const parsed=await parseWhatsApp(masked,senderName);if(runIdRef.current!==myRunId)return;
          const speakers=new Set(parsed.messages.map(m=>m.speaker||m.sender));
          if(speakers.size>1&&!parsed.messages.some(m=>m.sender==='freelancer'))throw new ExtractApiError('Could not identify your messages. Enter your exact WhatsApp display name, or select a client-only excerpt.');
          messages=parsed.messages;
        }
        const result = await extractBrief(masked, { ...options, messages, forceFallback, maskEnabled: piiEnabled, userSenderName: senderName });
        clearPhaseTimers();
        if (runIdRef.current !== myRunId) return;

        setParticlePhase('burst');
        setIsBursting(true);
        setBurstTick((n) => n + 1);

        const revealTimer = setTimeout(() => {
          if (runIdRef.current !== myRunId) return;
          setIsBursting(false);
          setParticlePhase('idle');
          setBrief(result.brief);setImportedChat(false);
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
            showToast(`Detected ${result.cleanedWhatsAppCount} WhatsApp timestamp(s)`);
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
        const msg =
          err instanceof ExtractApiError ? err.message : 'Could not reach the extraction service';
        setErrorMessage(msg);
        updatePet('error', msg+' — retry or use fallback.', 4500); if(petTucked) showToast(msg);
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
      } else {
        text = formatQuestionsReplyText(brief);
        label = 'Copied WhatsApp questions';
      }
      if (customText !== undefined) text = customText;
      if (brief.maskEnabled || piiEnabled) text = piiVault.current.mask(text).text;
      const ok = await copyToClipboard(text);
      if (ok) {
        setAuditStamp(`Copied · ${timeNowStamp()}`);
        if (petTucked) showToast(label);
        updatePet('happy', 'Copied! Ready to paste in WhatsApp.', 2600);
      } else {
        if (petTucked) showToast('Copy failed — please select text manually');
        else updatePet('error','Copy failed — please select text manually');
      }
      return ok;
    },
    [activeTab, brief, showToast, updatePet, piiEnabled, petTucked]
  );

  const markEdited = useCallback(() => { setEditedStamp(`Edited · ${timeNowStamp()}`); setDirty(true); }, []);

  const mutateBrief = useCallback(
    (fn: (b: BriefState) => BriefState, undoLabel?: string) => {
      const current = briefRef.current;
      if (!current) return;
      const snapshot = structuredClone(current);
      const next = fn(current);
      // Never keep edited contact data unmasked in a shielded brief. Keep source spans untouched.
      const safe = (value: string) => current.maskEnabled ? piiVault.current.mask(value).text : value;
      const verifiedIds = new Set(verifiedClaims(next).map(i=>i.id));
      setBrief({ ...next, locallyEdited: true, title: safe(next.title), confirmed: next.confirmed.map(i=>({...i,text:safe(i.text)})), unclear: next.unclear.map(i=>({...i,text:safe(i.text)})), missing: next.missing.map(i=>({...i,decision:safe(i.decision)})), questions: next.questions.map(i=>({...i,question:safe(i.question)})), checklist: next.checklist.map(i=>({...i,text:safe(i.text), ...(i.linked_requirement_ids?.some(id=>!verifiedIds.has(id)) ? {verificationStatus:"to_be_confirmed" as const} : {})})) });
      if (undoLabel) {
        showToast(undoLabel, () => setBrief({...snapshot,locallyEdited:true}));
      }
      markEdited();
    },
    [markEdited, showToast]
  );

  const studioHandlers = {
    resolveConflict: (id: string, value: string) => mutateBrief(b => ({...b, conflicts: b.conflicts?.map(c=>c.id===id ? {...c,manualResolution: b.maskEnabled ? piiVault.current.mask(value).text : value}:c) }), 'Manual decision recorded; reconfirm with client'),
    addTemplate: (decision: string) => mutateBrief(b => b.missing.some(m=>m.decision===decision) ? b : ({...b,missing:[...b.missing,{id:nextId('m'),decision}],questions:[...b.questions,{id:nextId('q'),question:'Could you confirm: '+decision+'?',priority:'Medium'}]}), 'Added decision and question'),

    updateConfirmed: (id: string, text: string) => {
      if (!text.trim()) {
        mutateBrief(b=>({...b,confirmed:b.confirmed.filter(i=>i.id!==id)}));
        return;
      }
      mutateBrief((b) => ({ ...b, confirmed: b.confirmed.map((i) => (i.id === id ? { ...i, text, originalQuote: i.originalQuote || i.quote, quote: "", span: null, provenance: i.provenance === "user_added" ? "user_added" : "user_edited" } : i)) }));
    },
    deleteConfirmed: (id: string) =>
      mutateBrief((b) => ({ ...b, confirmed: b.confirmed.filter((i) => i.id !== id) }), 'Item removed'),
    addConfirmed: () => {
      const id = nextId('c');
      setBrief((b) => (b ? { ...b, locallyEdited:true, confirmed: [...b.confirmed, { id, text: '', quote: '', provenance: 'user_added' }] } : b));
      markEdited(); setAutoFocusId(id);
    },
    updateUnclear: (id: string, text: string) => {
      if (!text.trim()) {
        mutateBrief(b=>({...b,unclear:b.unclear.filter(i=>i.id!==id)}));
        return;
      }
      mutateBrief((b) => ({ ...b, unclear: b.unclear.map((i) => (i.id === id ? { ...i, text, originalQuote: i.originalQuote || i.quote_if_available, quote_if_available: "", span: null, provenance: "user_edited" } : i)) }));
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
          confirmed: [...b.confirmed, { id: target.id, text: target.text, quote: '', originalQuote: target.quote_if_available, provenance: 'user_edited' }],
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
      setBrief((b) => (b ? { ...b, locallyEdited:true, unclear: [...b.unclear, { id, text: '', quote_if_available: '' }] } : b));
      markEdited(); setAutoFocusId(id);
    },
    updateMissing: (id: string, decision: string) => {
      if (!decision.trim()) {
        mutateBrief(b=>({...b,missing:b.missing.filter(i=>i.id!==id)}));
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
          confirmed: [...b.confirmed, { id: target.id, text: `${target.decision}: ${answer}`, quote: '', provenance: 'user_added' }],
        };
      }, 'Moved to Confirmed');
      updatePet('happy', 'Nice! One less missing decision.', 2600);
    },
    addMissing: () => {
      const id = nextId('m');
      setBrief((b) => (b ? { ...b, locallyEdited:true, missing: [...b.missing, { id, decision: '' }] } : b));
      markEdited(); setAutoFocusId(id);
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
        mutateBrief(b=>({...b,checklist:b.checklist.filter(i=>i.id!==id)}));
        return;
      }
      mutateBrief((b) => ({ ...b, checklist: b.checklist.map((i) => (i.id === id ? { ...i, text, provenance: 'user_edited', linked_requirement_ids: [], verificationStatus: 'to_be_confirmed' } : i)) }));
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
      setBrief((b) => (b ? { ...b, locallyEdited:true, checklist: [...b.checklist, { id, text: '', status: 'pending', verificationStatus: 'to_be_confirmed', provenance: 'user_added' }] } : b));
      markEdited(); setAutoFocusId(id);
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
        mutateBrief(b=>({...b,questions:b.questions.filter(i=>i.id!==id)}));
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
      setBrief((b) => (b ? { ...b, locallyEdited:true, questions: [...b.questions, { id, question: '', priority: 'High' }] } : b));
      markEdited(); setAutoFocusId(id);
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
          run: () => guardDiscard(() => {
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
    { id: 'pii-toggle', label: 'Toggle PII Shield', hint: 'Privacy', run: () => { if(brief?.maskEnabled && stage==='studio') {updatePet('happy','Start a new brief to change masking.');return;} setPiiEnabled(v=>!v); } },
    { id: 'jump-conflicts', label: 'Jump to Conflicts', hint: 'Review', run: () => {setActiveTab('brief'); requestAnimationFrame(()=>document.getElementById('r3-conflicts')?.scrollIntoView({block:'start'}));} },
    { id: 'pet-toggle', label: petTucked ? 'Wake Pip Companion (/pet)' : 'Hide Pip Companion (/pet)', hint: 'Pet', run: () => setPetTucked(v=>{const next=!v;try{localStorage.setItem('briefready_pip',next?'tucked':'awake');}catch{}return next;}) },
    { id: 'theme', label: 'Toggle Light / Dark Theme', hint: 'Theme', run: toggleTheme },
    ...(
      [
        ['demo', 'Load Sample: Playbook Demo Website'],
        ['hinglish', 'Load Sample: Hinglish WhatsApp'],
        ['agency', 'Load Sample: Vague Email'],
        ['landing', 'Load Sample: Landing Page DM'],
        ['art_portrait','Load Sample: Art & Portrait'],
        ['photo_event','Load Sample: Photo / Event'],
        ['adversarial','Load Sample: Stress Test'],
      ] as [SampleKey, string][]
    ).map(([k, label]) => ({
      id: `sample-${k}`,
      label,
      hint: 'Sample',
      run: () => guardDiscard(() => {
        clearDraft(); setStage('entry'); setInputText(SAMPLES[k].original_request);setImportedChat(false);
      }),
    })),
  ];

  return (
    <>
      {discardAction && <Modal alert title="Discard unsaved edits?" onClose={()=>setDiscardAction(null)}><p className="text-sm">This action replaces the current draft. Your unsaved edits will be lost.</p><div className="flex gap-2 mt-3"><button className="r3-chip" autoFocus onClick={()=>setDiscardAction(null)}>Keep editing</button><button className="r3-chip" onClick={()=>{const action=discardAction;setDiscardAction(null);action();}}>Discard and continue</button></div></Modal>}
      <ParticleCanvas stage={stage} phase={particlePhase} burstTick={burstTick} />

      <Header
        stage={stage}
        isDark={isDark}
        isMac={isMac}
        onGoHome={() => guardDiscard(() => {
          cancelPendingRun(); clearDraft();
          setStage('entry');
          setParticlePhase('idle');
          updatePet('idle', null, 0);
        })}
        onNewBrief={() => guardDiscard(() => {
          cancelPendingRun();
          clearDraft();
          setStage('entry');
          setParticlePhase('idle');
          setErrorMessage(null);
          setValidationHint(null);
          updatePet('idle', null, 0);
        })}
        winterEnabled={winterEnabled}
        onToggleWinter={() => setWinterEnabled((v) => !v)}
        onOpenCommands={() => setCmdOpen(true)}
        onToggleTheme={toggleTheme}
      />

      <main className="relative z-10 flex-1 min-h-0 flex flex-col lg:overflow-hidden">
        <StageEntry
          active={stage === 'entry'}
          importedChat={importedChat} onImport={()=>setIntegration('import')} onHistory={()=>setIntegration('history')}
          winterEnabled={winterPreferenceReady && winterEnabled}
          inputText={inputText}
          piiEnabled={piiEnabled} maskedPreview={preview?.text} maskedCount={preview?.found || 0}
          onTogglePii={() => setPiiEnabled(v=>!v)}
          userSenderName={userSenderName} onSenderName={setUserSenderName}
          recoveryAvailable={recoveryAvailable} onRestoreDraft={restoreDraft}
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
                setInputText(clip.trim());setImportedChat(false);
                showToast('Pasted from clipboard');
                return;
              }
            } catch {
              // Fallback toast
            }
            showToast(`Press ${isMac ? '⌘V' : 'Ctrl+V'} to paste`);
          }}
          onSelectSample={(key) => {
            setInputText(SAMPLES[key].original_request);setImportedChat(false);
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
          piiEnabled={piiEnabled} onTogglePii={() => { if (brief?.maskEnabled) {updatePet('happy','Masking remains enabled for this verified draft. Start a new brief to change it.');return;} setPiiEnabled(v=>!v); }}
          onSaveDraft={saveMaskedDraft} onHistory={()=>setIntegration('history')} onShare={()=>setIntegration('share')} onReveal={()=>setIntegration('reveal')}
          onReverifyMessages={(messages, category) => guardDiscard(()=>{void runVerification(messages.map(m=>m.text).join('\n'),false,{messages,rubricOverride:category});})}
          onOverrideCategory={(category) => guardDiscard(()=>{if(brief) void runVerification(brief.original_request,false,{messages:brief.messages?.length?brief.messages:undefined,rubricOverride:category});})}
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
          onReverify={(newText) => guardDiscard(()=>{setInputText(newText); void runVerification(newText,false);})}
          onRetryFallback={() => guardDiscard(()=>{if(brief)void runVerification(brief.original_request,false,{messages:brief.messages?.length?brief.messages:undefined});})}
          handlers={studioHandlers}
        />
      </main>

      {integration==='import'&&<ChatImport onClose={()=>setIntegration(null)} onAccept={text=>{setInputText(text);setImportedChat(true);setValidationHint(null);setErrorMessage(null);setIntegration(null);}}/>}
      {integration==='history'&&<HistoryDialog brief={stage==='studio'?brief:null} onClose={()=>setIntegration(null)} onRestore={b=>{setIntegration(null);openSavedBrief(b)}}/>}
      {integration==='share'&&brief&&<TeamExport brief={brief} onClose={()=>setIntegration(null)}/>}
      {integration==='reveal'&&brief&&<PiiReveal source={sourceDisplay(brief).text} restore={s=>piiVault.current.restoreLocal(s)} onClose={()=>setIntegration(null)}/>}
      <CommandPalette open={cmdOpen} commands={commands} onClose={() => setCmdOpen(false)} />

      <PipCompanion
        mode={petMode}
        message={petMessage}
        tucked={petTucked}
        errorTick={petErrorTick}
        onToggleTuck={(nextTucked) => {
          setPetTucked(nextTucked);
          try {localStorage.setItem("briefready_pip", nextTucked?"tucked":"awake");} catch {}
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
