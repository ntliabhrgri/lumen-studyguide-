import React, { useEffect, useRef, useState } from "react";
import {
  Mic,
  Send,
  ImagePlus,
  X,
  Plus,
  BookOpen,
  Headphones,
  Loader2,
  ChevronDown,
  ChevronUp,
  Search,
  Layers,
  CheckCircle2,
} from "lucide-react";
import type { SubjectMeta } from "../data/subjects";
import type {
  ChatMessage,
  FlashcardItem,
  KnowledgeSource,
  QuizQuestion,
} from "../types";

interface TutorDockProps {
  subjectId: string;
  subjectName: string;
  subjects: SubjectMeta[];
  topicTitle: string;
  rawNotes: string;
  sources: KnowledgeSource[];
  flashcards: FlashcardItem[];
  quiz: QuizQuestion[];
  quizAnswers: Record<number, number>;
  messages: ChatMessage[];
  isThinking: boolean;
  isListening: boolean;
  handsFreeLoop: boolean;
  onSelectSubject: (id: string) => void;
  onToggleHandsFree: () => void;
  onToggleTalk: () => void;
  onSendMessage: (
    text: string,
    attachment?: { name: string; mimeType: string; base64: string; previewUrl: string }
  ) => void;
  onUpdateRawNotes: (updated: string) => void;
  onToggleSource: (id: string) => void;
  onOpenSourcesModal: () => void;
  onViewNotes?: () => void;
  onOpenFlashcards?: () => void;
  onOpenQuiz?: () => void;
  onBackToBoardMobile?: () => void;
}

const QUICK_PROMPTS = [
  "Explain this super simply",
  "Use an everyday analogy",
  "Draw a quick diagram",
  "Quiz me from my notes",
];

export const TutorDock: React.FC<TutorDockProps> = ({
  subjectId,
  subjectName,
  subjects,
  topicTitle,
  rawNotes,
  sources,
  flashcards,
  quiz,
  quizAnswers,
  messages,
  isThinking,
  isListening,
  handsFreeLoop,
  onSelectSubject,
  onToggleHandsFree,
  onToggleTalk,
  onSendMessage,
  onUpdateRawNotes,
  onToggleSource,
  onOpenSourcesModal,
  onViewNotes,
  onOpenFlashcards,
  onOpenQuiz,
  onBackToBoardMobile,
}) => {
  const [inputText, setInputText] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [subjectPickerOpen, setSubjectPickerOpen] = useState(false);
  const [subjectQuery, setSubjectQuery] = useState("");
  const [draftNotes, setDraftNotes] = useState(rawNotes);
  const [attachment, setAttachment] = useState<{
    name: string;
    mimeType: string;
    base64: string;
    previewUrl: string;
  } | null>(null);

  const streamRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraftNotes(rawNotes);
  }, [rawNotes]);

  useEffect(() => {
    if (streamRef.current) {
      streamRef.current.scrollTop = streamRef.current.scrollHeight;
    }
  }, [messages, isThinking]);

  const handleAttachPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const base64 = dataUrl.split(",")[1] || "";
      setAttachment({
        name: file.name,
        mimeType: file.type || "image/jpeg",
        base64,
        previewUrl: dataUrl,
      });
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleSubmit = () => {
    const trimmed = inputText.trim();
    if (!trimmed && !attachment) return;
    onSendMessage(trimmed || "Walk me through this photo on the whiteboard!", attachment || undefined);
    setInputText("");
    setAttachment(null);
  };

  const activeSourceCount = sources.filter((s) => s.enabled).length;
  const snippet = rawNotes
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 2)
    .join(" · ");

  const filteredSubjects = subjects.filter(
    (s) =>
      s.name.toLowerCase().includes(subjectQuery.toLowerCase()) ||
      s.category.toLowerCase().includes(subjectQuery.toLowerCase())
  );

  // Topic Mastery Progress Calculation (Flashcards + Quiz)
  const totalCards = flashcards.length;
  const masteredCards = flashcards.filter((c) => c.status === "Mastered").length;
  const flashcardScoreSum = flashcards.reduce((acc, c) => {
    if (c.status === "Mastered") return acc + 1;
    if (c.status === "Familiar") return acc + 0.7;
    if (c.status === "Learning") return acc + 0.35;
    return acc;
  }, 0);
  const flashcardPct =
    totalCards > 0 ? Math.round((flashcardScoreSum / totalCards) * 100) : 0;

  const totalQuiz = quiz.length;
  const answeredQuizCount = Object.keys(quizAnswers).filter(
    (k) => Number(k) >= 0 && Number(k) < totalQuiz
  ).length;
  const correctQuizCount = Object.keys(quizAnswers).filter((k) => {
    const idx = Number(k);
    return idx >= 0 && idx < totalQuiz && quizAnswers[idx] === quiz[idx]?.correctIndex;
  }).length;
  const quizPct = totalQuiz > 0 ? Math.round((correctQuizCount / totalQuiz) * 100) : 0;

  const hasCards = totalCards > 0;
  const hasQuiz = totalQuiz > 0;
  const overallMastery =
    hasCards && hasQuiz
      ? Math.round(flashcardPct * 0.5 + quizPct * 0.5)
      : hasCards
        ? flashcardPct
        : hasQuiz
          ? quizPct
          : 0;

  const masteryStage =
    overallMastery >= 85
      ? { label: "Mastered!", color: "text-[#15803D]", bar: "bg-[#15803D]" }
      : overallMastery >= 55
        ? { label: "Strong grasp", color: "text-[#1D4ED8]", bar: "bg-[#1D4ED8]" }
        : overallMastery >= 25
          ? { label: "Building up", color: "text-[#B45309]", bar: "bg-[#D97706]" }
          : overallMastery > 0
            ? { label: "Getting started", color: "text-[#1D4ED8]", bar: "bg-[#1D4ED8]" }
            : { label: "Ready to begin", color: "text-[#78716C]", bar: "bg-[#D6CFC2]" };

  return (
    <aside className="flex h-full w-full flex-col bg-white">
      {/* Header with Subject Switcher & Hands-Free */}
      <div className="relative flex items-center justify-between gap-2 border-b border-[#E3DDD1] px-4 py-3">
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => setSubjectPickerOpen((o) => !o)}
            className="flex items-center gap-1.5 text-left transition hover:text-[#1D4ED8] cursor-pointer"
          >
            <span className="font-display text-base font-bold text-[#1C1917] truncate">
              {subjectName}
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 text-[#6B645C]" />
          </button>
          <div className="truncate text-xs text-[#6B645C]">Lumen · Personal Teacher</div>
        </div>

        {subjectPickerOpen && (
          <div className="absolute top-14 left-4 z-50 w-72 overflow-hidden rounded-xl border border-[#E3DDD1] bg-white shadow-xl">
            <div className="border-b border-[#E3DDD1] p-2.5">
              <div className="flex items-center gap-2 rounded-lg border border-[#E3DDD1] bg-[#FBF8F3] px-2.5 py-1.5">
                <Search className="h-3.5 w-3.5 text-[#1D4ED8]" />
                <input
                  type="text"
                  autoFocus
                  value={subjectQuery}
                  onChange={(e) => setSubjectQuery(e.target.value)}
                  placeholder="Switch subject..."
                  className="w-full bg-transparent text-xs text-[#1C1917] placeholder-[#78716C] outline-none"
                />
              </div>
            </div>
            <div className="max-h-64 divide-y divide-[#F2ECE1] overflow-y-auto">
              {filteredSubjects.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setSubjectPickerOpen(false);
                    setSubjectQuery("");
                    onSelectSubject(s.id);
                  }}
                  className={`flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs transition hover:bg-[#FBF8F3] cursor-pointer ${
                    s.id === subjectId ? "font-semibold text-[#1D4ED8]" : "text-[#1C1917]"
                  }`}
                >
                  <span>{s.name}</span>
                  <span className="text-[#78716C]">{s.category}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleHandsFree}
            title="Auto-listen for your reply after Lumen finishes speaking"
            className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-all duration-150 ease-out active:scale-[0.97] cursor-pointer ${
              handsFreeLoop
                ? "border-[#1D4ED8]/40 bg-[#EFF6FF] text-[#1D4ED8]"
                : "border-[#E3DDD1] bg-[#FBF8F3] text-[#6B645C] hover:text-[#1C1917]"
            }`}
          >
            <Headphones className="h-3.5 w-3.5" />
            <span>{handsFreeLoop ? "Hands-Free On" : "Hands-Free"}</span>
          </button>
          {onBackToBoardMobile && (
            <button
              type="button"
              onClick={onBackToBoardMobile}
              className="rounded-xl border border-[#E3DDD1] bg-[#FBF8F3] px-2.5 py-1.5 text-xs font-medium text-[#1C1917] lg:hidden cursor-pointer"
            >
              ← Board
            </button>
          )}
        </div>
      </div>

      {/* Topic Mastery Progress Tracker */}
      <div className="border-b border-[#E3DDD1] bg-[#FBF8F3]/45 px-4 py-2.5">
        <div className="mb-1.5 flex items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[11px] font-semibold text-[#1C1917]">
              Topic Mastery
            </span>
            <span className={`text-[11px] font-medium ${masteryStage.color}`}>
              · {masteryStage.label}
            </span>
          </div>
          <span className="font-mono text-xs font-bold text-[#1C1917] tabular-nums">
            {overallMastery}%
          </span>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-[#EAE3D5]">
          <div
            className={`h-full rounded-full transition-all duration-500 ease-out ${masteryStage.bar}`}
            style={{ width: `${overallMastery}%` }}
          />
        </div>

        <div className="mt-2 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onOpenFlashcards}
            title="Practice Flashcards to grow mastery"
            className="group rounded-xl border border-[#E3DDD1] bg-white px-2.5 py-1.5 text-left transition-all duration-150 ease-out hover:border-[#1D4ED8]/45 active:scale-[0.98] cursor-pointer"
          >
            <div className="flex items-center justify-between gap-1 text-[11px]">
              <span className="flex items-center gap-1 font-medium text-[#57534E] group-hover:text-[#1D4ED8]">
                <Layers className="h-3 w-3 text-[#1D4ED8]" />
                <span>Cards</span>
              </span>
              <span className="font-mono text-[10px] font-semibold text-[#1C1917] tabular-nums">
                {masteredCards}/{totalCards}
              </span>
            </div>
            <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-[#F2ECE1]">
              <div
                className="h-full rounded-full bg-[#1D4ED8] transition-all duration-500 ease-out"
                style={{ width: `${flashcardPct}%` }}
              />
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenQuiz}
            title="Take Practice Quiz to verify understanding"
            className="group rounded-xl border border-[#E3DDD1] bg-white px-2.5 py-1.5 text-left transition-all duration-150 ease-out hover:border-[#1D4ED8]/45 active:scale-[0.98] cursor-pointer"
          >
            <div className="flex items-center justify-between gap-1 text-[11px]">
              <span className="flex items-center gap-1 font-medium text-[#57534E] group-hover:text-[#1D4ED8]">
                <CheckCircle2 className="h-3 w-3 text-[#15803D]" />
                <span>Quiz</span>
              </span>
              <span className="font-mono text-[10px] font-semibold text-[#1C1917] tabular-nums">
                {answeredQuizCount > 0
                  ? `${correctQuizCount}/${totalQuiz}`
                  : `0/${totalQuiz}`}
              </span>
            </div>
            <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-[#F2ECE1]">
              <div
                className="h-full rounded-full bg-[#15803D] transition-all duration-500 ease-out"
                style={{ width: `${quizPct}%` }}
              />
            </div>
          </button>
        </div>
      </div>

      {/* Knowledge Base Card */}
      <div className="space-y-2.5 border-b border-[#E3DDD1] bg-[#FBF8F3]/75 px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8]">
            <BookOpen className="h-3.5 w-3.5" />
            <span>
              Notes Base ·{" "}
              {sources.length > 0
                ? `${activeSourceCount} source${activeSourceCount === 1 ? "" : "s"}`
                : "Starter notes"}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenSourcesModal}
              className="flex items-center gap-1 rounded-lg border border-[#1D4ED8]/30 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1D4ED8] transition hover:bg-[#EFF6FF] cursor-pointer"
            >
              <Plus className="h-3 w-3" />
              <span>Add</span>
            </button>
            <button
              type="button"
              onClick={() => setEditorOpen((v) => !v)}
              className="flex items-center gap-1 rounded-lg border border-[#E3DDD1] bg-white px-2.5 py-1 text-[11px] font-medium text-[#57534E] transition hover:text-[#1C1917] cursor-pointer"
            >
              <span>Edit</span>
              {editorOpen ? (
                <ChevronUp className="h-3 w-3" />
              ) : (
                <ChevronDown className="h-3 w-3" />
              )}
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-[#E3DDD1] bg-white px-3 py-2">
          <div className="flex items-center justify-between gap-2">
            <div className="truncate font-display text-xs font-bold text-[#1C1917]">
              {topicTitle}
            </div>
            {onViewNotes && (
              <button
                type="button"
                onClick={onViewNotes}
                className="shrink-0 text-[11px] font-semibold text-[#1D4ED8] hover:underline cursor-pointer"
              >
                Open Notes →
              </button>
            )}
          </div>
          <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-[#6B645C]">
            {snippet || "Add notes, lecture videos, multiple YouTube videos, or websites to build your base."}
          </p>
        </div>

        {sources.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {sources.map((src) => (
              <button
                key={src.id}
                type="button"
                onClick={() => onToggleSource(src.id)}
                title={`Click to ${src.enabled ? "mute" : "include"} "${src.title}"`}
                className={`max-w-[185px] truncate rounded-lg border px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                  src.enabled
                    ? "border-[#1D4ED8]/30 bg-white text-[#1C1917]"
                    : "border-[#E3DDD1] bg-[#F2ECE1] text-[#78716C] line-through"
                }`}
              >
                {src.kind}: {src.title}
              </button>
            ))}
          </div>
        )}

        {editorOpen && (
          <div className="space-y-2 pt-1">
            <textarea
              rows={4}
              value={draftNotes}
              onChange={(e) => setDraftNotes(e.target.value)}
              className="w-full rounded-xl border border-[#1D4ED8]/35 bg-white p-2.5 text-xs leading-relaxed text-[#1C1917] outline-none focus:border-[#1D4ED8] select-text"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="rounded-lg border border-[#E3DDD1] bg-white px-2.5 py-1 text-xs text-[#57534E] cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  if (draftNotes.trim()) {
                    onUpdateRawNotes(draftNotes.trim());
                    setEditorOpen(false);
                  }
                }}
                className="rounded-lg bg-[#1D4ED8] px-3 py-1 text-xs font-semibold text-white cursor-pointer"
              >
                Save Notes
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Quick Teacher Prompts */}
      <div className="space-y-1.5 border-b border-[#E3DDD1] px-4 py-2.5">
        <div className="text-[11px] font-medium text-[#6B645C]">
          Ask your teacher
        </div>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => onSendMessage(q)}
              className="rounded-lg border border-[#E3DDD1] bg-[#FBF8F3] px-2.5 py-1 text-xs text-[#1C1917] transition hover:border-[#1D4ED8]/45 hover:text-[#1D4ED8] cursor-pointer"
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      {/* Chat Stream */}
      <div ref={streamRef} className="flex-1 space-y-3 overflow-y-auto scroll-smooth p-4">
        {messages.map((msg) => {
          const isUser = msg.role === "user";
          return (
            <div
              key={msg.id}
              className={
                isUser
                  ? "ml-6 space-y-1.5 rounded-2xl border border-[#E3DDD1] bg-[#F2ECE1] p-3.5"
                  : "mr-3 space-y-2 rounded-2xl border border-[#E3DDD1] bg-white p-3.5"
              }
            >
              <div
                className={`flex items-center justify-between text-[11px] font-medium ${
                  isUser ? "text-[#57534E]" : "text-[#1D4ED8]"
                }`}
              >
                <span>{isUser ? "You" : "Lumen"}</span>
                <span className="font-mono text-[10px] text-[#78716C]">
                  {msg.timestamp}
                </span>
              </div>

              {msg.thumbUrl && (
                <img
                  src={msg.thumbUrl}
                  alt="Attached note"
                  referrerPolicy="no-referrer"
                  className="max-h-32 w-full rounded-lg border border-[#E3DDD1] object-cover"
                />
              )}

              {msg.sourceMatch && (
                <div className="rounded-lg border border-[#1D4ED8]/20 bg-[#EFF6FF] px-2.5 py-1.5 text-[11px] text-[#1E40AF]">
                  From your notes: {msg.sourceMatch}
                </div>
              )}

              <p className="text-sm leading-relaxed text-[#1C1917] select-text">
                {msg.text}
              </p>
            </div>
          );
        })}

        {isThinking && messages[messages.length - 1]?.role !== "assistant" && (
          <div className="mr-6 flex items-center gap-2.5 rounded-2xl border border-[#1D4ED8]/25 bg-[#EFF6FF] px-4 py-3">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#1D4ED8]" />
            <span className="text-xs font-medium text-[#1D4ED8]">
              Thinking...
            </span>
          </div>
        )}
      </div>

      {/* Composer */}
      <div className="border-t border-[#E3DDD1] bg-[#FBF8F3] p-3.5">
        {attachment && (
          <div className="mb-2 flex items-center justify-between rounded-xl border border-[#E3DDD1] bg-white px-3 py-1.5">
            <div className="flex min-w-0 items-center gap-2">
              <img
                src={attachment.previewUrl}
                alt={attachment.name}
                className="h-7 w-7 rounded object-cover"
              />
              <span className="truncate text-xs text-[#1C1917]">
                {attachment.name}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setAttachment(null)}
              className="p-1 text-[#6B645C] hover:text-[#D9482B] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="rounded-2xl border border-[#E3DDD1] bg-white p-2.5 transition focus-within:border-[#1D4ED8]">
          <textarea
            rows={2}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onPaste={(e) => {
              const items = e.clipboardData?.items;
              if (!items) return;
              for (let i = 0; i < items.length; i++) {
                if (items[i].type.startsWith("image/")) {
                  const file = items[i].getAsFile();
                  if (!file) continue;
                  e.preventDefault();
                  const reader = new FileReader();
                  reader.onload = () => {
                    const dataUrl = String(reader.result || "");
                    const base64 = dataUrl.split(",")[1] || "";
                    setAttachment({
                      name: file.name || "pasted-screenshot.png",
                      mimeType: file.type || "image/png",
                      base64,
                      previewUrl: dataUrl,
                    });
                  };
                  reader.readAsDataURL(file);
                  break;
                }
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
              }
            }}
            placeholder="Talk or type naturally — tell me how you want it explained..."
            className="w-full resize-none bg-transparent text-sm leading-relaxed text-[#1C1917] placeholder-[#78716C] outline-none"
          />

          <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-[#F2ECE1] pt-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onToggleTalk}
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-all duration-150 ease-out active:scale-[0.96] cursor-pointer ${
                  isListening
                    ? "listening-active border-[#D9482B] bg-[#D9482B] text-white"
                    : "border-[#1D4ED8]/35 bg-[#EFF6FF] text-[#1D4ED8] hover:border-[#1D4ED8]"
                }`}
              >
                <Mic className="h-3.5 w-3.5" />
                <span>{isListening ? "Listening..." : "Talk"}</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Attach photo of notes or problem"
                className="rounded-xl border border-[#E3DDD1] bg-[#FBF8F3] p-1.5 text-[#57534E] transition-all duration-150 ease-out hover:text-[#1D4ED8] active:scale-[0.95] cursor-pointer"
              >
                <ImagePlus className="h-4 w-4" />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={handleAttachPhoto}
              />
            </div>

            <button
              type="button"
              disabled={!inputText.trim() && !attachment}
              onClick={handleSubmit}
              className="flex items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-semibold text-white transition-all duration-150 ease-out hover:bg-[#1E40AF] active:scale-[0.96] disabled:opacity-45 cursor-pointer"
            >
              <span>Send</span>
              <Send className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
};
