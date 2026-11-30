import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Mic, PanelRightClose, PanelRightOpen, Plus, Send, Upload } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { LiveBoard } from "./components/LiveBoard";
import {
  FillBlanksView,
  FlashcardsView,
  PracticeQuizView,
  StudyNotesView,
} from "./components/StudyModes";
import { SourcesModal, type SourceTab } from "./components/SourcesModal";
import { SubjectSourcesBar } from "./components/SubjectSourcesBar";
import { TutorDock } from "./components/TutorDock";
import { getStarterLesson, STUDY_SUBJECTS, type SubjectMeta } from "./data/subjects";
import { exportLessonToPdf } from "./utils/exportBoardPdf";
import {
  playStreamingTts,
  prefetchTtsStream,
  warmUpAudioContext,
  type ActiveSpeechController,
} from "./utils/streamAudio";
import type {
  BoardStep,
  ChatMessage,
  ClozeItem,
  FlashcardBucket,
  FlashcardItem,
  KnowledgeSource,
  NoteSection,
  QuizQuestion,
  SketchStroke,
  StudyLesson,
  StudyMode,
} from "./types";

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((ev: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

interface SubjectWorkspaceSnapshot {
  lesson: StudyLesson;
  sources: KnowledgeSource[];
  messages: ChatMessage[];
  cardIndex: number;
  quizAnswers: Record<number, number>;
  renderedCount: number;
  sketches?: SketchStroke[];
}

const STORAGE_KEY_WORKSPACES = "lumen_workspaces_v2";
const STORAGE_KEY_CUSTOM_SUBJECTS = "lumen_custom_subjects_v1";

function createWelcomeMessage(subjectName: string, hasSources: boolean): ChatMessage {
  return {
    id: `welcome-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    role: "assistant",
    text: hasSources
      ? `Welcome back to ${subjectName}! I've got your saved notes and sources ready. Ask me anything, or ask for a diagram or practice question right from your notes.`
      : `Hey! I'm ready to teach ${subjectName} with you. Add your notes, lecture videos, multiple YouTube videos, or web links in the bar above—or ask me any question to start sketching on the sheet.`,
    timestamp: "Now",
  };
}

const MODE_ITEMS: { id: StudyMode; label: string; short: string }[] = [
  { id: "live-board", label: "Whiteboard", short: "Board" },
  { id: "notes", label: "Study Notes", short: "Notes" },
  { id: "flashcards", label: "Flashcards", short: "Cards" },
  { id: "quiz", label: "Practice Quiz", short: "Quiz" },
  { id: "cloze", label: "Fill Blanks", short: "Blanks" },
];

function loadSavedWorkspaces(): Record<string, SubjectWorkspaceSnapshot> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_WORKSPACES);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, SubjectWorkspaceSnapshot>;
  } catch {
    return {};
  }
}

function loadCustomSubjects(): SubjectMeta[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CUSTOM_SUBJECTS);
    if (!raw) return [];
    return JSON.parse(raw) as SubjectMeta[];
  } catch {
    return [];
  }
}

export default function App() {
  const [customSubjects, setCustomSubjects] = useState<SubjectMeta[]>(() =>
    loadCustomSubjects()
  );
  const allSubjects = useMemo(
    () => [...STUDY_SUBJECTS, ...customSubjects],
    [customSubjects]
  );

  const workspacesRef = useRef<Record<string, SubjectWorkspaceSnapshot>>(
    loadSavedWorkspaces()
  );

  const [subjectId, setSubjectId] = useState<string>("physics");
  const [activeMode, setActiveMode] = useState<StudyMode>("live-board");
  const [buddyOpen, setBuddyOpen] = useState(true);
  const [mobileShowTutor, setMobileShowTutor] = useState(false);

  const initialPhysics = workspacesRef.current["physics"];
  const [lesson, setLesson] = useState<StudyLesson>(
    () => initialPhysics?.lesson ?? getStarterLesson("physics")
  );
  const [sources, setSources] = useState<KnowledgeSource[]>(
    () => initialPhysics?.sources ?? []
  );
  const [sketches, setSketches] = useState<SketchStroke[]>(
    () => initialPhysics?.sketches ?? []
  );
  const [sourcesModalOpen, setSourcesModalOpen] = useState(false);
  const [sourcesModalTab, setSourcesModalTab] = useState<SourceTab>("files");
  const [isRebuildingFromBar, setIsRebuildingFromBar] = useState(false);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [isIngestingDrop, setIsIngestingDrop] = useState(false);
  const [isGeneratingMore, setIsGeneratingMore] = useState(false);
  const [focusAskInput, setFocusAskInput] = useState("");
  const dragCounterRef = useRef(0);

  // Whiteboard playback state
  const [renderedCount, setRenderedCount] = useState<number>(
    () => initialPhysics?.renderedCount ?? 1
  );
  const [isWriting, setIsWriting] = useState<boolean>(true);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [speed, setSpeed] = useState<number>(1.0);
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(true);
  const [cameraFollow, setCameraFollow] = useState<boolean>(true);

  // Active recall state
  const [cardIndex, setCardIndex] = useState(() => initialPhysics?.cardIndex ?? 0);
  const [cardFlipped, setCardFlipped] = useState(false);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>(
    () => initialPhysics?.quizAnswers ?? {}
  );
  const [boardAnswers, setBoardAnswers] = useState<Record<number, number>>({});

  // Chat & Voice state
  const [messages, setMessages] = useState<ChatMessage[]>(
    () =>
      initialPhysics?.messages ?? [
        createWelcomeMessage("Physics", Boolean(initialPhysics?.sources?.length)),
      ]
  );
  const [isThinking, setIsThinking] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [handsFreeLoop, setHandsFreeLoop] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeSpeechCtrlRef = useRef<ActiveSpeechController | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);
  const stepVoiceDoneRef = useRef<boolean>(false);
  const stepInkDoneRef = useRef<boolean>(false);
  const isWritingRef = useRef(isWriting);
  const isPausedRef = useRef(isPaused);
  const renderedCountRef = useRef(renderedCount);
  const lessonRef = useRef(lesson);
  const handsFreeRef = useRef(handsFreeLoop);
  const voiceEnabledRef = useRef(voiceEnabled);
  const speedRef = useRef(speed);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const silenceTimerRef = useRef<number | null>(null);
  const spokenBufferRef = useRef<string>("");

  isWritingRef.current = isWriting;
  isPausedRef.current = isPaused;
  renderedCountRef.current = renderedCount;
  lessonRef.current = lesson;
  handsFreeRef.current = handsFreeLoop;
  voiceEnabledRef.current = voiceEnabled;
  speedRef.current = speed;

  const subjectMeta =
    allSubjects.find((s) => s.id === subjectId) ?? allSubjects[0];

  // Persist current subject workspace smoothly
  useEffect(() => {
    const cleanSources = sources.map((s) => ({
      ...s,
      previewUrl: s.previewUrl?.startsWith("blob:") ? undefined : s.previewUrl,
    }));
    const cleanMessages = messages.slice(-100).map((m) => ({
      ...m,
      thumbUrl: m.thumbUrl?.startsWith("blob:") ? undefined : m.thumbUrl,
    }));

    workspacesRef.current[subjectId] = {
      lesson,
      sources: cleanSources,
      messages: cleanMessages,
      cardIndex,
      quizAnswers,
      renderedCount,
      sketches,
    };

    try {
      localStorage.setItem(
        STORAGE_KEY_WORKSPACES,
        JSON.stringify(workspacesRef.current)
      );
    } catch {
      // ignore storage quota errors gracefully
    }
  }, [subjectId, lesson, sources, messages, cardIndex, quizAnswers, renderedCount, sketches]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY_CUSTOM_SUBJECTS,
        JSON.stringify(customSubjects)
      );
    } catch {
      // ignore
    }
  }, [customSubjects]);

  const sourceCountsBySubject = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const [sid, snap] of Object.entries(workspacesRef.current)) {
      if (snap?.sources?.length) {
        counts[sid] = snap.sources.length;
      }
    }
    counts[subjectId] = sources.length;
    return counts;
  }, [subjectId, sources.length]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 3200);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  const stopAllSpeech = useCallback(() => {
    if (activeSpeechCtrlRef.current) {
      activeSpeechCtrlRef.current.stop();
      activeSpeechCtrlRef.current = null;
    }
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current.src = "";
      activeAudioRef.current = null;
    }
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const cleanForSpeech = useCallback((raw: string) => {
    return raw
      .replace(/[*_`#>~]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }, []);

  const speakText = useCallback(
    (text: string, onDone?: () => void) => {
      const cleanSpeech = cleanForSpeech(text);
      if (!voiceEnabledRef.current || !cleanSpeech) {
        onDone?.();
        return;
      }
      stopAllSpeech();
      warmUpAudioContext();

      let settled = false;
      const finishOnce = () => {
        if (settled) return;
        settled = true;
        activeSpeechCtrlRef.current = null;
        onDone?.();
      };

      const fallbackBrowserSpeech = () => {
        if (!("speechSynthesis" in window) || !voiceEnabledRef.current) {
          finishOnce();
          return;
        }
        const utter = new SpeechSynthesisUtterance(cleanSpeech);
        utter.rate = Math.min(1.35, 1.04 * speedRef.current);
        utter.pitch = 1.03;
        const voices = window.speechSynthesis.getVoices();
        const preferred =
          voices.find(
            (v) =>
              /Google|Natural|Aria|Samantha|Daniel/i.test(v.name) &&
              /en/i.test(v.lang)
          ) || voices.find((v) => /en/i.test(v.lang));
        if (preferred) utter.voice = preferred;
        utter.onend = () => finishOnce();
        utter.onerror = () => finishOnce();
        window.speechSynthesis.speak(utter);
      };

      const fallbackWavOrBrowser = async () => {
        if (!voiceEnabledRef.current) {
          finishOnce();
          return;
        }
        try {
          const resp = await fetch("/api/audio/tts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: cleanSpeech }),
          });
          if (!resp.ok || !voiceEnabledRef.current) {
            fallbackBrowserSpeech();
            return;
          }
          const data = (await resp.json()) as { audioBase64?: string; mimeType?: string };
          if (!data.audioBase64 || !voiceEnabledRef.current) {
            fallbackBrowserSpeech();
            return;
          }
          const audio = new Audio(
            `data:${data.mimeType || "audio/wav"};base64,${data.audioBase64}`
          );
          audio.playbackRate = Math.min(1.45, speedRef.current);
          activeAudioRef.current = audio;
          audio.onended = () => {
            activeAudioRef.current = null;
            finishOnce();
          };
          audio.onerror = () => {
            activeAudioRef.current = null;
            fallbackBrowserSpeech();
          };
          await audio.play().catch(() => fallbackBrowserSpeech());
        } catch {
          fallbackBrowserSpeech();
        }
      };

      activeSpeechCtrlRef.current = playStreamingTts(
        cleanSpeech,
        speedRef.current,
        finishOnce,
        () => {
          void fallbackWavOrBrowser();
        }
      );
    },
    [cleanForSpeech, stopAllSpeech]
  );

  const tryAdvanceBoardStep = useCallback(
    (justFinishedIndex: number) => {
      if (
        !isWritingRef.current ||
        isPausedRef.current ||
        !stepInkDoneRef.current ||
        !stepVoiceDoneRef.current
      ) {
        return;
      }
      const total = lessonRef.current.boardSteps.length;
      const nextCount = justFinishedIndex + 2;
      if (nextCount <= total) {
        window.setTimeout(() => {
          if (isWritingRef.current && !isPausedRef.current) {
            stepInkDoneRef.current = false;
            stepVoiceDoneRef.current = false;
            setRenderedCount(nextCount);
          }
        }, 60);
      } else {
        setIsWriting(false);
        if (handsFreeRef.current) {
          window.setTimeout(() => {
            startVoiceInputRef.current?.();
          }, 120);
        }
      }
    },
    []
  );

  useEffect(() => {
    if (!isWriting || renderedCount <= 0) return;
    const stepIdx = renderedCount - 1;
    const step = lesson.boardSteps[stepIdx];
    if (!step) return;

    stepInkDoneRef.current = false;
    stepVoiceDoneRef.current = !voiceEnabled || !step.voice;

    if (voiceEnabled && step.voice) {
      speakText(step.voice, () => {
        stepVoiceDoneRef.current = true;
        tryAdvanceBoardStep(stepIdx);
      });
      const upcomingVoice = lesson.boardSteps[stepIdx + 1]?.voice;
      if (upcomingVoice) {
        void prefetchTtsStream(cleanForSpeech(upcomingVoice));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renderedCount, isWriting]);

  const handleStepAnimationDone = useCallback(
    (stepIdx: number) => {
      stepInkDoneRef.current = true;
      tryAdvanceBoardStep(stepIdx);
    },
    [tryAdvanceBoardStep]
  );

  const handleSelectSubject = useCallback(
    (newId: string, customOverrideName?: string) => {
      stopAllSpeech();
      setSubjectId(newId);
      const saved = workspacesRef.current[newId];
      const meta = allSubjects.find((s) => s.id === newId);
      const displayName = customOverrideName || meta?.name || "your workspace";

      if (saved) {
        setLesson(saved.lesson);
        setSources(saved.sources || []);
        setMessages(
          saved.messages?.length
            ? saved.messages
            : [createWelcomeMessage(displayName, Boolean(saved.sources?.length))]
        );
        setCardIndex(saved.cardIndex ?? 0);
        setQuizAnswers(saved.quizAnswers ?? {});
        setRenderedCount(saved.renderedCount ?? 1);
        setSketches(saved.sketches || []);
        setIsWriting(false);
      } else {
        const starter = getStarterLesson(newId, displayName);
        setLesson(starter);
        setSources([]);
        setCardIndex(0);
        setQuizAnswers({});
        setRenderedCount(1);
        setSketches([]);
        setIsWriting(true);
        setMessages([createWelcomeMessage(displayName, false)]);
      }
      setCardFlipped(false);
      setBoardAnswers({});
      setIsPaused(false);
    },
    [allSubjects, stopAllSpeech]
  );

  const handleCreateCustomSubject = useCallback(
    (rawName: string) => {
      const cleanName = rawName.trim();
      if (!cleanName) return;
      const slug =
        cleanName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "") || `subject-${Date.now()}`;

      const existing = allSubjects.find(
        (s) => s.id === slug || s.name.toLowerCase() === cleanName.toLowerCase()
      );
      if (existing) {
        handleSelectSubject(existing.id);
        return;
      }

      const newSubj: SubjectMeta = {
        id: slug,
        name: cleanName,
        category: "Custom",
      };
      setCustomSubjects((prev) => [...prev, newSubj]);
      handleSelectSubject(newSubj.id, newSubj.name);
      showToast(`Created "${cleanName}" subject workspace!`);
    },
    [allSubjects, handleSelectSubject, showToast]
  );

  const buildBoardContext = useCallback(() => {
    const visible = lessonRef.current.boardSteps.slice(0, renderedCountRef.current);
    if (!visible.length) return undefined;

    const summaryLines = visible.slice(-8).map((s, offset) => {
      const idx = Math.max(0, visible.length - 8) + offset;
      switch (s.type) {
        case "heading":
          return `[Heading] ${s.text}`;
        case "bullet":
          return `[Points] ${s.items.join(" | ")}`;
        case "formula":
          return `[Formula] ${s.label || "Rule"}: ${s.equation}`;
        case "worked-example":
          return `[Worked Example] ${s.title}: ${s.given} -> ${s.answer}`;
        case "diagram":
          return `[Diagram] ${s.title}: ${(s.nodes || []).map((n) => n.label).join(", ")}`;
        case "table":
          return `[Table] ${s.headers.join(" | ")}`;
        case "callout":
          return `[Takeaway] ${s.text}`;
        case "question":
          return `[Question #${idx + 1}] ${s.prompt}`;
      }
    });

    let activeQuestion: {
      prompt: string;
      options: string[];
      hint?: string;
      sourceRef?: string;
      selectedOptionIndex?: number;
      selectedOptionText?: string;
    } | null = null;

    for (let i = visible.length - 1; i >= 0; i--) {
      const st = visible[i];
      if (st.type === "question") {
        const pickedIdx = boardAnswers[i];
        activeQuestion = {
          prompt: st.prompt,
          options: st.options || [],
          hint: st.hint,
          sourceRef: st.sourceRef,
          selectedOptionIndex: typeof pickedIdx === "number" ? pickedIdx : undefined,
          selectedOptionText:
            typeof pickedIdx === "number" ? st.options?.[pickedIdx] : undefined,
        };
        break;
      }
    }

    return {
      visibleSummary: summaryLines.join("\n"),
      activeQuestion,
    };
  }, [boardAnswers]);

  const handleSendMessage = useCallback(
    async (
      userText: string,
      attachment?: { name: string; mimeType: string; base64: string; previewUrl: string }
    ) => {
      warmUpAudioContext();
      stopAllSpeech();
      chatAbortRef.current?.abort();
      const abortController = new AbortController();
      chatAbortRef.current = abortController;

      setIsWriting(false);
      setIsPaused(false);

      const nowTime = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: "user",
        text: userText,
        thumbUrl: attachment?.previewUrl,
        timestamp: nowTime,
      };
      const aiMsgId = `a-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;

      setMessages((prev) => [...prev, userMsg]);
      setIsThinking(true);

      let streamReplyAdded = false;
      let replySpeechFinished = false;
      let boardStepsArrived: BoardStep[] | null = null;
      let replySpeechStarted = false;

      const updateOrInsertAssistantMsg = (text: string, sourceMatch?: string) => {
        setMessages((prev) => {
          const exists = prev.some((m) => m.id === aiMsgId);
          if (!exists) {
            return [
              ...prev,
              {
                id: aiMsgId,
                role: "assistant",
                text,
                sourceMatch: sourceMatch || undefined,
                timestamp: nowTime,
              },
            ];
          }
          return prev.map((m) =>
            m.id === aiMsgId
              ? {
                  ...m,
                  text,
                  sourceMatch: sourceMatch !== undefined ? sourceMatch || undefined : m.sourceMatch,
                }
              : m
          );
        });
      };

      const launchBoardStepsIfReady = () => {
        if (abortController.signal.aborted) return;
        if (!boardStepsArrived || boardStepsArrived.length === 0) return;
        if (replySpeechStarted && !replySpeechFinished && voiceEnabledRef.current) {
          return;
        }
        const stepsToAdd = boardStepsArrived;
        boardStepsArrived = null;

        if (activeMode !== "live-board") {
          setActiveMode("live-board");
        }
        if (window.innerWidth < 1024 && mobileShowTutor) {
          setMobileShowTutor(false);
        }
        const startAtCount = lessonRef.current.boardSteps.length + 1;
        setLesson((prev) => ({
          ...prev,
          boardSteps: [...prev.boardSteps, ...stepsToAdd],
        }));
        setIsPaused(false);
        setIsWriting(true);
        setRenderedCount(startAtCount);
      };

      try {
        const activeSourcesPayload = sources
          .filter((s) => s.enabled)
          .map((s) => ({
            title: s.title,
            kind: s.kind,
            extractedNotes: s.extractedNotes,
          }));

        const historyPayload = [...messages, userMsg]
          .slice(-24)
          .map((m) => ({ role: m.role, text: m.text }));

        const resp = await fetch("/api/tutor/chat-stream", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: abortController.signal,
          body: JSON.stringify({
            subjectName: subjectMeta.name,
            topicTitle: lesson.title,
            rawNotes: lesson.rawNotes,
            activeSources: activeSourcesPayload,
            conversationHistory: historyPayload,
            boardContext: buildBoardContext(),
            userMessage: userText,
            imageAttachment: attachment
              ? { mimeType: attachment.mimeType, base64: attachment.base64 }
              : undefined,
          }),
        });

        if (!resp.ok || !resp.body) {
          const errJson = await resp.json().catch(() => ({}));
          throw new Error(errJson?.error || "Lumen had trouble reaching the AI service.");
        }

        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let sseBuffer = "";
        let liveReplyText = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          sseBuffer += decoder.decode(value, { stream: true });

          const events = sseBuffer.split("\n\n");
          sseBuffer = events.pop() || "";

          for (const rawEv of events) {
            const line = rawEv
              .split("\n")
              .find((l) => l.startsWith("data:"));
            if (!line) continue;
            let ev: {
              type: string;
              delta?: string;
              chatReply?: string;
              sourceMatch?: string;
              newBoardSteps?: BoardStep[];
              error?: string;
            };
            try {
              ev = JSON.parse(line.slice(5).trim());
            } catch {
              continue;
            }

            if (ev.type === "error") {
              throw new Error(ev.error || "Could not stream response.");
            } else if (ev.type === "reply_delta" && ev.delta) {
              liveReplyText += ev.delta;
              streamReplyAdded = true;
              updateOrInsertAssistantMsg(liveReplyText.trimStart());
            } else if (ev.type === "reply_done") {
              const finalText = (ev.chatReply || liveReplyText || "Let's walk through this together!").trim();
              streamReplyAdded = true;
              updateOrInsertAssistantMsg(finalText, ev.sourceMatch || "");

              if (finalText) {
                replySpeechStarted = true;
                replySpeechFinished = false;
                speakText(finalText, () => {
                  replySpeechFinished = true;
                  if (boardStepsArrived && boardStepsArrived.length > 0) {
                    launchBoardStepsIfReady();
                  } else if (boardStepsArrived && boardStepsArrived.length === 0 && handsFreeRef.current) {
                    window.setTimeout(() => startVoiceInputRef.current?.(), 120);
                  }
                });
              } else {
                replySpeechFinished = true;
              }
            } else if (ev.type === "board_steps") {
              const newSteps = Array.isArray(ev.newBoardSteps) ? ev.newBoardSteps : [];
              boardStepsArrived = newSteps;
              if (newSteps.length > 0) {
                if (voiceEnabledRef.current && newSteps[0]?.voice) {
                  void prefetchTtsStream(cleanForSpeech(newSteps[0].voice));
                }
                launchBoardStepsIfReady();
              } else if (replySpeechFinished && handsFreeRef.current) {
                window.setTimeout(() => startVoiceInputRef.current?.(), 120);
              }
            }
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        const errText =
          err instanceof Error ? err.message : "Could not reach Lumen right now.";
        showToast(errText);
        if (!streamReplyAdded) {
          setMessages((prev) => [
            ...prev,
            {
              id: `err-${Date.now()}`,
              role: "assistant",
              text: errText,
              timestamp: "Now",
            },
          ]);
        }
      } finally {
        if (chatAbortRef.current === abortController) {
          chatAbortRef.current = null;
          setIsThinking(false);
        }
      }
    },
    [
      activeMode,
      buildBoardContext,
      cleanForSpeech,
      lesson.rawNotes,
      lesson.title,
      messages,
      mobileShowTutor,
      showToast,
      sources,
      speakText,
      stopAllSpeech,
      subjectMeta.name,
    ]
  );

  // Dual-Engine Voice Listening
  const stopVoiceListening = useCallback(() => {
    if (silenceTimerRef.current) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    setIsListening(false);
  }, []);

  const startGeminiMicRecorder = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: BlobPart[] = [];
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setIsListening(false);
        setLiveTranscript("");
        if (!chunks.length) return;

        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        const formData = new FormData();
        formData.append("audio", blob, "voice.webm");
        formData.append("topicHint", lessonRef.current.title);

        setIsThinking(true);
        try {
          const resp = await fetch("/api/audio/transcribe", {
            method: "POST",
            body: formData,
          });
          const data = await resp.json();
          if (resp.ok && data.transcript) {
            handleSendMessage(data.transcript);
          } else if (data?.error) {
            showToast(data.error);
          }
        } catch {
          showToast("Could not transcribe audio clip.");
        } finally {
          setIsThinking(false);
        }
      };

      setIsListening(true);
      setLiveTranscript("Listening via HD microphone... tap Talk again when done");
      recorder.start();
    } catch {
      setIsListening(false);
      showToast("Microphone permission is needed to talk to Lumen.");
    }
  }, [handleSendMessage, showToast]);

  const startVoiceInput = useCallback(() => {
    stopAllSpeech();
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;

    if (!SpeechRec) {
      startGeminiMicRecorder();
      return;
    }

    const rec = new SpeechRec();
    rec.lang = "en-US";
    rec.continuous = true;
    rec.interimResults = true;
    recognitionRef.current = rec;
    spokenBufferRef.current = "";

    let submitted = false;
    const finalizeSpeech = () => {
      if (submitted) return;
      submitted = true;
      const finalPrompt = spokenBufferRef.current.trim();
      stopVoiceListening();
      setLiveTranscript("");
      if (finalPrompt) {
        handleSendMessage(finalPrompt);
      }
    };

    rec.onstart = () => {
      setIsListening(true);
      setLiveTranscript("Listening... go ahead, I won't cut you off mid-sentence");
    };

    rec.onresult = (event) => {
      let finalStr = "";
      let interimStr = "";
      for (let i = 0; i < event.results.length; i++) {
        const piece = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalStr += piece + " ";
        } else {
          interimStr += piece;
        }
      }
      const combined = (finalStr + interimStr).trim();
      spokenBufferRef.current = combined;
      if (combined) {
        setLiveTranscript(`"${combined}"`);
      }

      if (silenceTimerRef.current) {
        window.clearTimeout(silenceTimerRef.current);
      }
      const isUtteranceFinal = Boolean(finalStr.trim()) && !interimStr.trim();
      const delayMs = isUtteranceFinal ? 750 : 1350;
      silenceTimerRef.current = window.setTimeout(() => {
        if (spokenBufferRef.current.trim()) {
          finalizeSpeech();
        }
      }, delayMs);
    };

    rec.onerror = (ev) => {
      if (ev.error === "network" || ev.error === "service-not-allowed") {
        stopVoiceListening();
        startGeminiMicRecorder();
        return;
      }
      if (ev.error !== "aborted" && ev.error !== "no-speech") {
        showToast(`Mic notice: ${ev.error}`);
      }
      stopVoiceListening();
      setLiveTranscript("");
    };

    rec.onend = () => {
      if (!submitted && spokenBufferRef.current.trim()) {
        finalizeSpeech();
      } else {
        setIsListening(false);
        setLiveTranscript("");
      }
    };

    try {
      rec.start();
    } catch {
      startGeminiMicRecorder();
    }
  }, [handleSendMessage, showToast, startGeminiMicRecorder, stopAllSpeech, stopVoiceListening]);

  const startVoiceInputRef = useRef<(() => void) | null>(null);
  startVoiceInputRef.current = startVoiceInput;

  const handleToggleTalk = () => {
    if (isListening) {
      const pending = spokenBufferRef.current.trim();
      stopVoiceListening();
      setLiveTranscript("");
      if (pending) {
        handleSendMessage(pending);
      }
    } else {
      startVoiceInput();
    }
  };

  // Multi-Source Knowledge Base Builders
  const combineSourcesText = (srcList: KnowledgeSource[], fallbackRaw: string) => {
    const active = srcList.filter((s) => s.enabled);
    if (!active.length) return fallbackRaw;
    return active
      .map(
        (s) =>
          `=== ${s.kind.toUpperCase()}: ${s.title}${s.url ? ` (${s.url})` : ""} ===\n${s.extractedNotes}`
      )
      .join("\n\n");
  };

  const handleSaveSourcesOnly = (updatedSources: KnowledgeSource[]) => {
    setSources(updatedSources);
    const combined = combineSourcesText(updatedSources, lesson.rawNotes);
    setLesson((prev) => ({ ...prev, rawNotes: combined }));
    const activeCount = updatedSources.filter((s) => s.enabled).length;
    setMessages((prev) => [
      ...prev,
      {
        id: `src-saved-${Date.now()}`,
        role: "assistant",
        text: `Got your ${activeCount} ${subjectMeta.name} source${activeCount === 1 ? "" : "s"}! Ask me anything from them, or ask me to draw a diagram or give you a source-based check question.`,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      },
    ]);
    showToast("Knowledge base updated! Lumen will use these sources right away.");
  };

  const handleBuildLessonFromSources = async (
    customTopicTitle: string,
    updatedSources: KnowledgeSource[]
  ) => {
    setSources(updatedSources);
    const combined = combineSourcesText(updatedSources, lesson.rawNotes);

    const resp = await fetch("/api/study/compile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subjectId,
        subjectName: subjectMeta.name,
        topicTitle: customTopicTitle,
        sourcesText: combined,
      }),
    });

    const data = await resp.json();
    if (!resp.ok) {
      throw new Error(data?.error || "Could not build lesson from sources.");
    }

    stopAllSpeech();
    setLesson(data.lesson as StudyLesson);
    setCardIndex(0);
    setCardFlipped(false);
    setQuizAnswers({});
    setActiveMode("live-board");
    setIsPaused(false);
    setIsWriting(true);
    setRenderedCount(1);
    setMessages((prev) => [
      ...prev,
      {
        id: `kb-${Date.now()}`,
        role: "assistant",
        text: `Awesome! I read through your ${updatedSources.filter((s) => s.enabled).length} ${subjectMeta.name} source(s) and built a whiteboard lesson with diagrams and practice questions for "${data.lesson.title}". Let's walk through it together!`,
        timestamp: "Now",
      },
    ]);
    showToast("Fresh whiteboard lesson & study kit built from your sources!");
  };

  const handleQuickAddUrl = async (rawInput: string) => {
    try {
      const foundUrls = Array.from(
        new Set((rawInput.match(/https?:\/\/[^\s,;"'<>]+/gi) || []).map((u) => u.trim()))
      );
      const isYt = (u: string) =>
        /^(https?:\/\/)?(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\//i.test(u);
      const ytUrls = foundUrls.filter(isYt).slice(0, 12);
      const otherUrls = foundUrls.filter((u) => !isYt(u));

      const addedList: KnowledgeSource[] = [];
      const nowLabel = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });

      if (ytUrls.length >= 2) {
        const resp = await fetch("/api/sources/ingest-youtube-batch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ urls: ytUrls, subjectName: subjectMeta.name }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          throw new Error(data?.error || "Could not read those YouTube videos.");
        }
        const incoming = (data.sources || []) as Array<
          Omit<KnowledgeSource, "id" | "enabled" | "addedAt">
        >;
        for (const src of incoming) {
          addedList.push({
            ...src,
            id: `src-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            enabled: true,
            addedAt: nowLabel,
          });
        }
      } else {
        const target = foundUrls[0] || rawInput.trim();
        const resp = await fetch("/api/sources/ingest-url", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: target, subjectName: subjectMeta.name }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          throw new Error(data?.error || "Could not read that link.");
        }
        const src = data.source as Omit<KnowledgeSource, "id" | "enabled" | "addedAt">;
        addedList.push({
          ...src,
          id: `src-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          enabled: true,
          addedAt: nowLabel,
        });
      }

      if (ytUrls.length >= 2 && otherUrls.length > 0) {
        for (const wUrl of otherUrls.slice(0, 2)) {
          try {
            const wResp = await fetch("/api/sources/ingest-url", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ url: wUrl, subjectName: subjectMeta.name }),
            });
            const wData = await wResp.json();
            if (wResp.ok && wData.source) {
              addedList.push({
                ...(wData.source as Omit<KnowledgeSource, "id" | "enabled" | "addedAt">),
                id: `src-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                enabled: true,
                addedAt: nowLabel,
              });
            }
          } catch {
            // ignore optional extra URL error
          }
        }
      }

      if (addedList.length > 0) {
        const nextSources = [...sources, ...addedList];
        setSources(nextSources);
        const combined = combineSourcesText(nextSources, lesson.rawNotes);
        setLesson((prev) => ({ ...prev, rawNotes: combined }));
        const summaryTitles =
          addedList.length === 1
            ? `"${addedList[0].title}"`
            : `${addedList.length} sources (${addedList.map((s) => `"${s.title}"`).slice(0, 3).join(", ")}${addedList.length > 3 ? ", ..." : ""})`;
        setMessages((prev) => [
          ...prev,
          {
            id: `url-${Date.now()}`,
            role: "assistant",
            text: `I just finished reading ${summaryTitles} for ${subjectMeta.name}! Ask me to explain any part of it, draw a diagram, or hit "Teach From Sources" up top to build a full lesson.`,
            timestamp: nowLabel,
          },
        ]);
        showToast(
          addedList.length === 1
            ? `Added "${addedList[0].title}" to ${subjectMeta.name}!`
            : `Added ${addedList.length} videos to ${subjectMeta.name}!`
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not read that link.");
      throw err;
    }
  };

  const handleRemoveSource = (id: string) => {
    const nextSources = sources.filter((s) => s.id !== id);
    setSources(nextSources);
    const combined = combineSourcesText(
      nextSources,
      getStarterLesson(subjectId, subjectMeta.name).rawNotes
    );
    setLesson((prev) => ({ ...prev, rawNotes: combined }));
    showToast("Source removed");
  };

  const handleRebuildFromBar = async () => {
    const active = sources.filter((s) => s.enabled);
    if (!active.length) {
      showToast("Enable at least one source first!");
      return;
    }
    setIsRebuildingFromBar(true);
    try {
      await handleBuildLessonFromSources("", sources);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not rebuild lesson.");
    } finally {
      setIsRebuildingFromBar(false);
    }
  };

  const handleGlobalFileDrop = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).slice(0, 12);
    setIsIngestingDrop(true);
    try {
      const formData = new FormData();
      formData.append("subjectName", subjectMeta.name);
      const imagePreviews: Record<string, string> = {};
      for (const f of files) {
        formData.append("files", f);
        if (f.type.startsWith("image/")) {
          imagePreviews[f.name] = URL.createObjectURL(f);
        }
      }

      const resp = await fetch("/api/sources/ingest-files", {
        method: "POST",
        body: formData,
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error || "Could not process dropped files.");
      }

      const addedSources: KnowledgeSource[] = (data.sources || []).map(
        (s: { kind: KnowledgeSource["kind"]; title: string; extractedNotes: string }, i: number) => {
          const origName = files[i]?.name || "";
          return {
            id: `src-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            kind: s.kind,
            title: s.title,
            previewUrl: imagePreviews[origName],
            extractedNotes: s.extractedNotes,
            enabled: true,
            addedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          };
        }
      );

      if (addedSources.length > 0) {
        const nextSources = [...sources, ...addedSources];
        setSources(nextSources);
        const combined = combineSourcesText(nextSources, lesson.rawNotes);
        setLesson((prev) => ({ ...prev, rawNotes: combined }));
        setMessages((prev) => [
          ...prev,
          {
            id: `drop-${Date.now()}`,
            role: "assistant",
            text: `Got it! I just read ${addedSources.map((s) => `"${s.title}"`).join(", ")} for ${subjectMeta.name}. Ask me anything from it, or hit "Teach From Sources" up top!`,
            timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          },
        ]);
        showToast(`Added ${addedSources.length} file${addedSources.length > 1 ? "s" : ""} to ${subjectMeta.name}!`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not process dropped files.");
    } finally {
      setIsIngestingDrop(false);
    }
  };

  const handleGenerateMorePractice = async (kind: "flashcards" | "quiz" | "cloze") => {
    setIsGeneratingMore(true);
    try {
      const combined = combineSourcesText(sources, lesson.rawNotes);
      const resp = await fetch("/api/study/practice-more", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subjectName: subjectMeta.name,
          topicTitle: lesson.title,
          kind,
          sourcesText: combined,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error || "Could not generate extra practice.");
      }
      const items = Array.isArray(data.items) ? data.items : [];
      if (!items.length) {
        showToast("No extra items returned—try again!");
        return;
      }

      setLesson((prev) => {
        if (kind === "flashcards") {
          return {
            ...prev,
            flashcards: [...prev.flashcards, ...(items as FlashcardItem[])],
          };
        }
        if (kind === "cloze") {
          return {
            ...prev,
            cloze: [...prev.cloze, ...(items as ClozeItem[])],
          };
        }
        return {
          ...prev,
          quiz: [...prev.quiz, ...(items as QuizQuestion[])],
        };
      });
      showToast(`Added ${items.length} fresh ${kind === "cloze" ? "blanks" : kind}!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not generate extra practice.");
    } finally {
      setIsGeneratingMore(false);
    }
  };

  const handleToggleWritePause = () => {
    if (isWriting && !isPaused) {
      setIsPaused(true);
      if (activeAudioRef.current) activeAudioRef.current.pause();
      if ("speechSynthesis" in window) window.speechSynthesis.pause();
    } else if (isPaused) {
      setIsPaused(false);
      if (activeAudioRef.current) activeAudioRef.current.play().catch(() => {});
      if ("speechSynthesis" in window) window.speechSynthesis.resume();
    } else {
      const startAt =
        renderedCount >= lesson.boardSteps.length ? 1 : renderedCount + 1;
      setIsPaused(false);
      setIsWriting(true);
      setRenderedCount(startAt);
    }
  };

  const handleNextStep = () => {
    if (renderedCount >= lesson.boardSteps.length) {
      showToast("All sections are written on the sheet!");
      return;
    }
    stopAllSpeech();
    setIsWriting(false);
    setIsPaused(false);
    setRenderedCount((c) => Math.min(lesson.boardSteps.length, c + 1));
  };

  const handleRevealAll = () => {
    stopAllSpeech();
    setIsWriting(false);
    setIsPaused(false);
    setRenderedCount(lesson.boardSteps.length);
  };

  const handleReplay = () => {
    stopAllSpeech();
    setRenderedCount(0);
    setIsPaused(false);
    window.setTimeout(() => {
      setIsWriting(true);
      setRenderedCount(1);
    }, 40);
  };

  const handleClearBoard = () => {
    stopAllSpeech();
    setIsWriting(false);
    setIsPaused(false);
    setRenderedCount(0);
    setBoardAnswers({});
    setSketches([]);
    showToast("Sheet cleared");
  };

  const handleExportPdf = () => {
    try {
      const filename = exportLessonToPdf(lesson, subjectMeta.name, sources);
      showToast(`Exported ${filename} for offline study!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not export PDF.");
    }
  };

  const handleWriteSectionToBoard = (sec: NoteSection) => {
    const extra: BoardStep[] = [
      {
        type: "heading",
        tag: `${subjectMeta.name} · Section ${sec.index}`,
        text: sec.title,
        voice: `Let's sketch out ${sec.title} from your notes.`,
      },
      {
        type: "bullet",
        items: sec.bullets,
        voice: sec.bullets.join(" "),
      },
    ];
    if (sec.formula) {
      extra.push({
        type: "formula",
        label: "Key Rule",
        equation: sec.formula,
        voice: `Keep this rule in mind: ${sec.formula}.`,
      });
    }
    const nextStart = lesson.boardSteps.length + 1;
    setLesson((prev) => ({ ...prev, boardSteps: [...prev.boardSteps, ...extra] }));
    setActiveMode("live-board");
    setIsPaused(false);
    setIsWriting(true);
    setRenderedCount(nextStart);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "1") setActiveMode("live-board");
      else if (e.key === "2") setActiveMode("notes");
      else if (e.key === "3") setActiveMode("flashcards");
      else if (e.key === "4") setActiveMode("quiz");
      else if (e.key === "5") setActiveMode("cloze");
      else if (e.code === "Space" && activeMode === "flashcards") {
        e.preventDefault();
        setCardFlipped((f) => !f);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeMode]);

  return (
    <div
      onDragEnter={(e) => {
        if (e.dataTransfer?.types?.includes("Files")) {
          e.preventDefault();
          dragCounterRef.current += 1;
          setIsDraggingFiles(true);
        }
      }}
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes("Files")) {
          e.preventDefault();
        }
      }}
      onDragLeave={(e) => {
        if (e.dataTransfer?.types?.includes("Files")) {
          e.preventDefault();
          dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
          if (dragCounterRef.current === 0) setIsDraggingFiles(false);
        }
      }}
      onDrop={(e) => {
        if (e.dataTransfer?.files?.length) {
          e.preventDefault();
          dragCounterRef.current = 0;
          setIsDraggingFiles(false);
          handleGlobalFileDrop(e.dataTransfer.files);
        }
      }}
      className="relative flex h-screen w-screen flex-col overflow-hidden bg-[#FBF8F3] text-[#1C1917]"
    >
      {/* Global Drag & Drop Curtain */}
      <AnimatePresence>
        {(isDraggingFiles || isIngestingDrop) && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/45 p-6 backdrop-blur-xs"
          >
            <div className="flex max-w-md flex-col items-center rounded-2xl border-2 border-dashed border-[#1D4ED8] bg-[#FBF8F3] p-8 text-center shadow-2xl">
              {isIngestingDrop ? (
                <>
                  <Loader2 className="mb-3 h-8 w-8 animate-spin text-[#1D4ED8]" />
                  <h3 className="font-display text-lg font-bold text-[#1C1917]">
                    Reading your {subjectMeta.name} files...
                  </h3>
                  <p className="mt-1 text-xs text-[#6B645C]">
                    Extracting notes, formulas, diagrams &amp; explanations
                  </p>
                </>
              ) : (
                <>
                  <Upload className="mb-3 h-8 w-8 text-[#1D4ED8]" />
                  <h3 className="font-display text-lg font-bold text-[#1C1917]">
                    Drop to add to {subjectMeta.name}
                  </h3>
                  <p className="mt-1 text-xs text-[#6B645C]">
                    Photos of notes, PDFs, lecture videos, or text files
                  </p>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Toast */}
      <AnimatePresence>
        {toastMsg && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="pointer-events-none fixed top-16 left-1/2 z-50 -translate-x-1/2 rounded-full border border-[#E3DDD1] bg-[#1C1917] px-4 py-2 text-xs font-medium text-[#FBF8F3] shadow-xl"
          >
            {toastMsg}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Clean 3-Zone Top Bar */}
      <header className="relative z-30 flex h-14 shrink-0 items-center justify-between gap-8 border-b border-[#E3DDD1] bg-white px-4 sm:px-6">
        {/* Zone 1: Wordmark */}
        <button
          type="button"
          onClick={() => setActiveMode("live-board")}
          className="font-display text-xl font-bold tracking-tight text-[#1C1917] whitespace-nowrap shrink-0 cursor-pointer"
        >
          Lumen
        </button>

        {/* Zone 2: Clean Single-Line Nav Links */}
        <nav className="hidden items-center gap-6 md:flex">
          {MODE_ITEMS.map((item) => {
            const active = activeMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveMode(item.id);
                  setMobileShowTutor(false);
                }}
                className={`border-b-2 py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-all duration-150 ease-out active:scale-[0.97] cursor-pointer ${
                  active
                    ? "border-[#1D4ED8] text-[#1D4ED8]"
                    : "border-transparent text-[#6B645C] hover:text-[#1C1917]"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setSourcesModalTab("files");
              setSourcesModalOpen(true);
            }}
            className="flex items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 shadow-xs transition-all duration-150 ease-out hover:bg-[#1E40AF] active:scale-[0.96] cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Add Sources</span>
          </button>
        </div>
      </header>

      {/* Dedicated Subject & Per-Subject Sources Bar */}
      <SubjectSourcesBar
        subjectId={subjectId}
        subjectMeta={subjectMeta}
        subjects={allSubjects}
        sources={sources}
        sourceCountsBySubject={sourceCountsBySubject}
        isRebuilding={isRebuildingFromBar}
        onSelectSubject={(id) => handleSelectSubject(id)}
        onCreateCustomSubject={handleCreateCustomSubject}
        onToggleSource={(id) => {
          setSources((prev) =>
            prev.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s))
          );
        }}
        onRemoveSource={handleRemoveSource}
        onQuickAddUrl={handleQuickAddUrl}
        onOpenSourcesModal={(tab) => {
          setSourcesModalTab(tab);
          setSourcesModalOpen(true);
        }}
        onRebuildFromSources={handleRebuildFromBar}
      />

      {/* Mobile Nav Strip */}
      <div className="flex items-center justify-between border-b border-[#E3DDD1] bg-[#FBF8F3] px-3 py-1.5 md:hidden">
        <div className="flex items-center gap-1 overflow-x-auto">
          {MODE_ITEMS.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setActiveMode(m.id);
                setMobileShowTutor(false);
              }}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-all duration-150 ease-out active:scale-[0.96] ${
                activeMode === m.id && !mobileShowTutor
                  ? "bg-white text-[#1D4ED8] shadow-xs"
                  : "text-[#6B645C]"
              }`}
            >
              {m.short}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setMobileShowTutor((v) => !v)}
          className="ml-2 shrink-0 rounded-lg border border-[#1D4ED8]/35 bg-white px-2.5 py-1 text-xs font-semibold text-[#1D4ED8] transition-all duration-150 ease-out active:scale-[0.96]"
        >
          {mobileShowTutor ? "Board" : "Ask Teacher"}
        </button>
      </div>

      {/* Studio Workspace Stage + Collapsible Margin Teacher */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <main
          className={`relative h-full min-w-0 transition-[width] duration-300 ease-out ${
            mobileShowTutor ? "hidden lg:block" : "block"
          } ${buddyOpen ? "w-full lg:w-[66%]" : "w-full"}`}
        >
          {/* Desktop Expand/Collapse Buddy Sheet Button */}
          <button
            type="button"
            onClick={() => setBuddyOpen((o) => !o)}
            title={buddyOpen ? "Hide teacher panel for full canvas" : "Open teacher panel"}
            className="hidden lg:flex items-center gap-1.5 absolute top-3.5 right-4 z-20 rounded-xl border border-[#E3DDD1] bg-white/95 px-3 py-1.5 text-xs font-medium text-[#57534E] shadow-sm backdrop-blur-xs transition-all duration-150 ease-out hover:border-[#1D4ED8]/45 hover:bg-[#EFF6FF]/60 hover:text-[#1D4ED8] active:scale-[0.96] cursor-pointer"
          >
            {buddyOpen ? (
              <>
                <PanelRightClose className="h-3.5 w-3.5" />
                <span>Focus Board</span>
              </>
            ) : (
              <>
                <PanelRightOpen className="h-3.5 w-3.5" />
                <span>Open Teacher</span>
              </>
            )}
          </button>

          {/* Focus Mode Floating Quick Question Bar */}
          {!buddyOpen && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const cleaned = focusAskInput.trim();
                if (!cleaned) return;
                setFocusAskInput("");
                handleSendMessage(cleaned);
              }}
              className="hidden lg:flex items-center gap-2 absolute top-3.5 left-1/2 -translate-x-1/2 z-20 w-full max-w-md rounded-xl border border-[#E3DDD1] bg-white/95 px-3 py-1.5 shadow-md backdrop-blur-xs transition focus-within:border-[#1D4ED8]"
            >
              <button
                type="button"
                onClick={handleToggleTalk}
                title="Ask by voice"
                className={`rounded-lg p-1.5 transition-all duration-150 ease-out active:scale-[0.95] cursor-pointer ${
                  isListening
                    ? "bg-[#D9482B] text-white"
                    : "text-[#1D4ED8] hover:bg-[#EFF6FF]"
                }`}
              >
                <Mic className="h-3.5 w-3.5" />
              </button>
              <input
                type="text"
                value={focusAskInput}
                onChange={(e) => setFocusAskInput(e.target.value)}
                placeholder={`Ask Lumen anything about ${subjectMeta.name}...`}
                className="min-w-0 flex-1 bg-transparent text-xs text-[#1C1917] placeholder-[#78716C] outline-none"
              />
              <button
                type="submit"
                disabled={!focusAskInput.trim()}
                className="flex items-center gap-1 rounded-lg bg-[#1D4ED8] px-2.5 py-1 text-[11px] font-semibold text-white transition-all duration-150 ease-out hover:bg-[#1E40AF] active:scale-[0.96] disabled:opacity-40 cursor-pointer"
              >
                {isThinking ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Send className="h-3 w-3" />
                )}
                <span>Ask</span>
              </button>
            </form>
          )}

          <AnimatePresence mode="wait">
            {activeMode === "live-board" && (
              <motion.div
                key="live-board"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="h-full w-full"
              >
                <LiveBoard
                  steps={lesson.boardSteps}
                  renderedCount={renderedCount}
                  isWriting={isWriting}
                  isPaused={isPaused}
                  speed={speed}
                  voiceEnabled={voiceEnabled}
                  cameraFollow={cameraFollow}
                  isListening={isListening}
                  liveTranscript={liveTranscript}
                  sketches={sketches}
                  boardAnswers={boardAnswers}
                  onSelectBoardAnswer={(stepIdx, optIdx) =>
                    setBoardAnswers((prev) => ({ ...prev, [stepIdx]: optIdx }))
                  }
                  onAddSketch={(stroke) => setSketches((prev) => [...prev, stroke])}
                  onUndoSketch={() => setSketches((prev) => prev.slice(0, -1))}
                  onClearSketches={() => setSketches([])}
                  onToggleWritePause={handleToggleWritePause}
                  onNextStep={handleNextStep}
                  onRevealAll={handleRevealAll}
                  onReplay={handleReplay}
                  onCycleSpeed={() =>
                    setSpeed((s) => (s === 1.0 ? 1.25 : s === 1.25 ? 1.5 : 1.0))
                  }
                  onToggleVoice={() => {
                    setVoiceEnabled((v) => {
                      if (v) stopAllSpeech();
                      return !v;
                    });
                  }}
                  onToggleCameraFollow={() => setCameraFollow((c) => !c)}
                  onClearBoard={handleClearBoard}
                  onToggleTalk={handleToggleTalk}
                  onAskAboutBlock={(prompt) => handleSendMessage(prompt)}
                  onStepAnimationDone={handleStepAnimationDone}
                  onExportPdf={handleExportPdf}
                />
              </motion.div>
            )}

            {activeMode === "notes" && (
              <motion.div
                key="notes"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="h-full w-full"
              >
                <StudyNotesView
                  lesson={lesson}
                  subjectName={subjectMeta.name}
                  sources={sources}
                  onCopyNotes={() => {
                    const md = [
                      `# ${lesson.title} (${subjectMeta.name})`,
                      "",
                      ...lesson.notesSections.flatMap((s) => [
                        `## ${s.index}. ${s.title}`,
                        ...s.bullets.map((b) => `- ${b}`),
                        s.formula ? `> ${s.formula}` : "",
                        "",
                      ]),
                    ].join("\n");
                    navigator.clipboard?.writeText(md);
                    showToast("Notes copied to clipboard!");
                  }}
                  onDownloadNotes={() => {
                    const md = [
                      `# ${lesson.title} (${subjectMeta.name})`,
                      "",
                      ...lesson.notesSections.flatMap((s) => [
                        `## ${s.index}. ${s.title}`,
                        ...s.bullets.map((b) => `- ${b}`),
                        s.formula ? `> ${s.formula}` : "",
                        "",
                      ]),
                    ].join("\n");
                    const blob = new Blob([md], { type: "text/markdown" });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = `${subjectId}-notes.md`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  onExportPdf={handleExportPdf}
                  onWriteSectionToBoard={handleWriteSectionToBoard}
                  onWriteAllToBoard={() => {
                    setActiveMode("live-board");
                    handleReplay();
                  }}
                  onAskQuestion={(prompt) => handleSendMessage(prompt)}
                />
              </motion.div>
            )}

            {activeMode === "flashcards" && (
              <motion.div
                key="flashcards"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="h-full w-full"
              >
                <FlashcardsView
                  lesson={lesson}
                  cardIndex={cardIndex}
                  flipped={cardFlipped}
                  isGeneratingMore={isGeneratingMore}
                  onFlip={() => setCardFlipped((f) => !f)}
                  onNavigate={(delta) => {
                    const total = lesson.flashcards.length || 1;
                    setCardIndex((i) => (i + delta + total) % total);
                    setCardFlipped(false);
                  }}
                  onSetBucket={(bucket: FlashcardBucket) => {
                    setLesson((prev) => {
                      const nextCards = [...prev.flashcards];
                      if (nextCards[cardIndex]) {
                        nextCards[cardIndex] = { ...nextCards[cardIndex], status: bucket };
                      }
                      return { ...prev, flashcards: nextCards };
                    });
                    const total = lesson.flashcards.length || 1;
                    window.setTimeout(() => {
                      setCardIndex((i) => (i + 1) % total);
                      setCardFlipped(false);
                    }, 200);
                  }}
                  onWriteCardToBoard={() => {
                    const c = lesson.flashcards[cardIndex];
                    if (!c) return;
                    handleSendMessage(`Walk me through this flashcard on the board: "${c.front}"`);
                  }}
                  onGenerateMore={() => handleGenerateMorePractice("flashcards")}
                />
              </motion.div>
            )}

            {activeMode === "quiz" && (
              <motion.div
                key="quiz"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="h-full w-full"
              >
                <PracticeQuizView
                  lesson={lesson}
                  answers={quizAnswers}
                  isGeneratingMore={isGeneratingMore}
                  onSelectOption={(qIdx, oIdx) =>
                    setQuizAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))
                  }
                  onResetQuiz={() => setQuizAnswers({})}
                  onAskQuestion={(prompt) => handleSendMessage(prompt)}
                  onGenerateMore={() => handleGenerateMorePractice("quiz")}
                />
              </motion.div>
            )}

            {activeMode === "cloze" && (
              <motion.div
                key="cloze"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="h-full w-full"
              >
                <FillBlanksView
                  lesson={lesson}
                  isGeneratingMore={isGeneratingMore}
                  onAskQuestion={(prompt) => handleSendMessage(prompt)}
                  onGenerateMore={() => handleGenerateMorePractice("cloze")}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        {/* Bound Side Study Buddy Sheet */}
        {(buddyOpen || mobileShowTutor) && (
          <div
            className={`h-full min-w-0 border-l border-[#E3DDD1] ${
              mobileShowTutor ? "flex w-full" : "hidden lg:flex lg:w-[34%]"
            }`}
          >
            <TutorDock
              subjectId={subjectId}
              subjectName={subjectMeta.name}
              subjects={allSubjects}
              topicTitle={lesson.title}
              rawNotes={lesson.rawNotes}
              sources={sources}
              flashcards={lesson.flashcards}
              quiz={lesson.quiz}
              quizAnswers={quizAnswers}
              messages={messages}
              isThinking={isThinking}
              isListening={isListening}
              handsFreeLoop={handsFreeLoop}
              onSelectSubject={(id) => handleSelectSubject(id)}
              onToggleHandsFree={() => {
                setHandsFreeLoop((h) => {
                  showToast(
                    !h
                      ? "Hands-Free on — Lumen will listen automatically after explaining!"
                      : "Hands-Free turned off"
                  );
                  return !h;
                });
              }}
              onToggleTalk={handleToggleTalk}
              onSendMessage={handleSendMessage}
              onUpdateRawNotes={(updated) => {
                setLesson((prev) => ({ ...prev, rawNotes: updated }));
                showToast("Baseline notes updated!");
              }}
              onToggleSource={(id) => {
                setSources((prev) =>
                  prev.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s))
                );
              }}
              onOpenSourcesModal={() => {
                setSourcesModalTab("files");
                setSourcesModalOpen(true);
              }}
              onViewNotes={() => {
                setActiveMode("notes");
                setMobileShowTutor(false);
              }}
              onOpenFlashcards={() => {
                setActiveMode("flashcards");
                setMobileShowTutor(false);
              }}
              onOpenQuiz={() => {
                setActiveMode("quiz");
                setMobileShowTutor(false);
              }}
              onBackToBoardMobile={() => setMobileShowTutor(false)}
            />
          </div>
        )}
      </div>

      {/* Multi-Source Modal */}
      <SourcesModal
        open={sourcesModalOpen}
        initialTab={sourcesModalTab}
        subjectName={subjectMeta.name}
        currentTopicTitle={lesson.title}
        existingSources={sources}
        onClose={() => setSourcesModalOpen(false)}
        onSaveSourcesOnly={handleSaveSourcesOnly}
        onBuildLessonFromSources={handleBuildLessonFromSources}
        onToast={showToast}
      />
    </div>
  );
}
