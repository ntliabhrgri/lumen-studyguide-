import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileDown,
  HelpCircle,
  Lightbulb,
  Loader2,
  MessageSquarePlus,
  RotateCcw,
  RotateCw,
  Search,
  Sparkles,
} from "lucide-react";
import type {
  FlashcardBucket,
  KnowledgeSource,
  NoteSection,
  StudyLesson,
} from "../types";

// ============================================================================
// STUDY NOTES VIEW (Searchable, Source-Expandable, Interactive Ask Actions)
// ============================================================================
export const StudyNotesView: React.FC<{
  lesson: StudyLesson;
  subjectName: string;
  sources: KnowledgeSource[];
  onCopyNotes: () => void;
  onDownloadNotes: () => void;
  onExportPdf: () => void;
  onWriteSectionToBoard: (sec: NoteSection) => void;
  onWriteAllToBoard: () => void;
  onAskQuestion: (prompt: string) => void;
}> = ({
  lesson,
  subjectName,
  sources,
  onCopyNotes,
  onDownloadNotes,
  onExportPdf,
  onWriteSectionToBoard,
  onWriteAllToBoard,
  onAskQuestion,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedSourceId, setExpandedSourceId] = useState<string | null>(null);
  const [quickNoteQuestion, setQuickNoteQuestion] = useState("");

  const q = searchQuery.trim().toLowerCase();

  const filteredSections = useMemo(() => {
    if (!q) return lesson.notesSections;
    return lesson.notesSections.filter(
      (sec) =>
        sec.title.toLowerCase().includes(q) ||
        sec.label.toLowerCase().includes(q) ||
        sec.bullets.some((b) => b.toLowerCase().includes(q)) ||
        (sec.formula && sec.formula.toLowerCase().includes(q))
    );
  }, [lesson.notesSections, q]);

  const filteredSources = useMemo(() => {
    if (!q) return sources;
    return sources.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.extractedNotes.toLowerCase().includes(q)
    );
  }, [sources, q]);

  const handleQuickQuestionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = quickNoteQuestion.trim();
    if (!cleaned) return;
    onAskQuestion(cleaned);
    setQuickNoteQuestion("");
  };

  return (
    <div className="h-full w-full overflow-y-auto scroll-smooth bg-[#FBF8F3] p-5 sm:p-8 select-text">
      <div className="mx-auto max-w-3xl space-y-6 pb-20">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E3DDD1] pb-5">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[#1D4ED8]">
              <span>Study Notes</span>
              <span aria-hidden="true">·</span>
              <span>{subjectName}</span>
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold text-[#1C1917] sm:text-3xl">
              {lesson.title}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onCopyNotes}
              className="flex items-center gap-1.5 rounded-xl border border-[#E3DDD1] bg-white px-3 py-2 text-xs font-medium text-[#1C1917] transition-all duration-150 ease-out hover:border-[#1D4ED8]/40 active:scale-[0.97] cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Copy</span>
            </button>
            <button
              type="button"
              onClick={onDownloadNotes}
              className="flex items-center gap-1.5 rounded-xl border border-[#E3DDD1] bg-white px-3 py-2 text-xs font-medium text-[#1C1917] transition-all duration-150 ease-out hover:border-[#1D4ED8]/40 active:scale-[0.97] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>.md</span>
            </button>
            <button
              type="button"
              onClick={onExportPdf}
              className="flex items-center gap-1.5 rounded-xl border border-[#E3DDD1] bg-white px-3 py-2 text-xs font-medium text-[#1C1917] transition-all duration-150 ease-out hover:border-[#1D4ED8]/40 hover:text-[#1D4ED8] active:scale-[0.97] cursor-pointer"
            >
              <FileDown className="h-3.5 w-3.5 text-[#1D4ED8]" />
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={onWriteAllToBoard}
              className="flex items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white transition-all duration-150 ease-out hover:bg-[#1E40AF] active:scale-[0.97] cursor-pointer"
            >
              <span>Sketch on Board</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Seamless Search + Ask Anything About These Notes */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex items-center gap-2 rounded-xl border border-[#E3DDD1] bg-white px-3.5 py-2 focus-within:border-[#1D4ED8]">
            <Search className="h-3.5 w-3.5 shrink-0 text-[#78716C]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search notes, formulas, or sources..."
              className="w-full bg-transparent text-xs text-[#1C1917] placeholder-[#78716C] outline-none"
            />
          </div>

          <form
            onSubmit={handleQuickQuestionSubmit}
            className="flex items-center gap-2 rounded-xl border border-[#1D4ED8]/25 bg-white px-3.5 py-1.5 focus-within:border-[#1D4ED8]"
          >
            <MessageSquarePlus className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8]" />
            <input
              type="text"
              value={quickNoteQuestion}
              onChange={(e) => setQuickNoteQuestion(e.target.value)}
              placeholder="Ask a question about these notes..."
              className="w-full bg-transparent text-xs text-[#1C1917] placeholder-[#78716C] outline-none"
            />
            {quickNoteQuestion.trim() && (
              <button
                type="submit"
                className="shrink-0 rounded-lg bg-[#1D4ED8] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
              >
                Ask
              </button>
            )}
          </form>
        </div>

        {/* Structured Note Sections */}
        <div className="space-y-4">
          {filteredSections.length === 0 ? (
            <div className="rounded-2xl border border-[#E3DDD1] bg-white p-6 text-center text-sm text-[#6B645C]">
              No sections match &ldquo;{searchQuery}&rdquo;. Try another keyword or ask Lumen directly!
            </div>
          ) : (
            filteredSections.map((sec, idx) => (
              <div
                key={idx}
                className="space-y-3 rounded-2xl border border-[#E3DDD1] bg-white p-5 transition hover:border-[#1D4ED8]/30 sm:p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-medium text-[#1D4ED8]">
                    <span className="font-mono tabular-nums">{sec.index}</span>
                    <span aria-hidden="true">·</span>
                    <span>{sec.label}</span>
                    {sec.sourceTag && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#6B645C]">{sec.sourceTag}</span>
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onAskQuestion(
                          `Explain "${sec.title}" simply with an everyday analogy: ${sec.bullets.join(" ")}`
                        )
                      }
                      className="rounded-lg border border-[#E3DDD1] bg-[#FBF8F3] px-2.5 py-1 text-[11px] font-medium text-[#57534E] transition hover:border-[#1D4ED8]/40 hover:text-[#1D4ED8] cursor-pointer"
                    >
                      Explain simpler
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onAskQuestion(
                          `Give me an interactive practice question on the board about "${sec.title}"`
                        )
                      }
                      className="rounded-lg border border-[#E3DDD1] bg-[#FBF8F3] px-2.5 py-1 text-[11px] font-medium text-[#57534E] transition hover:border-[#1D4ED8]/40 hover:text-[#1D4ED8] cursor-pointer"
                    >
                      Quiz me
                    </button>
                    <button
                      type="button"
                      onClick={() => onWriteSectionToBoard(sec)}
                      className="rounded-lg border border-[#1D4ED8]/30 bg-[#EFF6FF]/60 px-2.5 py-1 text-[11px] font-semibold text-[#1D4ED8] transition hover:bg-[#EFF6FF] cursor-pointer"
                    >
                      Sketch on Board →
                    </button>
                  </div>
                </div>

                <h3 className="font-display text-lg font-bold text-[#1C1917] sm:text-xl">
                  {sec.title}
                </h3>

                <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-[#44403C]">
                  {sec.bullets.map((b, bIdx) => (
                    <li key={bIdx}>{b}</li>
                  ))}
                </ul>

                {sec.formula && (
                  <div className="rounded-xl border border-[#E3DDD1] bg-[#F2ECE1] px-4 py-2.5 font-mono text-xs text-[#1D4ED8] sm:text-sm">
                    {sec.formula}
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Expandable Source Notes Breakdown */}
        {filteredSources.length > 0 && (
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between text-xs font-medium text-[#6B645C]">
              <span>
                Extracted Notes From Your Sources ({filteredSources.filter((s) => s.enabled).length} active)
              </span>
              <span>Click any source to read or ask about it</span>
            </div>

            <div className="space-y-2.5">
              {filteredSources.map((src) => {
                const isOpen = expandedSourceId === src.id;
                return (
                  <div
                    key={src.id}
                    className="overflow-hidden rounded-2xl border border-[#E3DDD1] bg-white transition"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedSourceId((cur) => (cur === src.id ? null : src.id))
                      }
                      className="flex w-full items-center justify-between gap-3 p-4 text-left transition hover:bg-[#FBF8F3]/70 cursor-pointer"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        {src.previewUrl && (
                          <img
                            src={src.previewUrl}
                            alt={src.title}
                            referrerPolicy="no-referrer"
                            className="h-11 w-11 shrink-0 rounded-lg border border-[#E3DDD1] object-cover"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-display text-sm font-bold text-[#1C1917]">
                            {src.title}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-[#6B645C]">
                            <span className="capitalize font-medium text-[#1D4ED8]">
                              {src.kind}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{src.enabled ? "Active" : "Muted"}</span>
                            {src.subItems && src.subItems.length > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{src.subItems.length} linked videos</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                      {isOpen ? (
                        <ChevronUp className="h-4 w-4 shrink-0 text-[#6B645C]" />
                      ) : (
                        <ChevronDown className="h-4 w-4 shrink-0 text-[#6B645C]" />
                      )}
                    </button>

                    {isOpen && (
                      <div className="space-y-3 border-t border-[#E3DDD1] bg-[#FBF8F3]/60 p-4">
                        <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-[#44403C]">
                          {src.extractedNotes}
                        </pre>
                        <div className="flex flex-wrap justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              onAskQuestion(
                                `Draw a clear diagram on the board summarizing "${src.title}"`
                              )
                            }
                            className="rounded-lg border border-[#E3DDD1] bg-white px-3 py-1.5 text-xs font-medium text-[#1C1917] transition hover:border-[#1D4ED8]/40 hover:text-[#1D4ED8] cursor-pointer"
                          >
                            Diagram this source
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onAskQuestion(
                                `Teach me the key ideas from "${src.title}" step by step on the board!`
                              )
                            }
                            className="rounded-lg bg-[#1D4ED8] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#1E40AF] cursor-pointer"
                          >
                            Teach me this source →
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// FLASHCARDS VIEW
// ============================================================================
export const FlashcardsView: React.FC<{
  lesson: StudyLesson;
  cardIndex: number;
  flipped: boolean;
  isGeneratingMore?: boolean;
  onFlip: () => void;
  onNavigate: (delta: number) => void;
  onSetBucket: (bucket: FlashcardBucket) => void;
  onWriteCardToBoard: () => void;
  onGenerateMore: () => void;
}> = ({
  lesson,
  cardIndex,
  flipped,
  isGeneratingMore,
  onFlip,
  onNavigate,
  onSetBucket,
  onWriteCardToBoard,
  onGenerateMore,
}) => {
  const cards = lesson.flashcards || [];
  if (!cards.length) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-[#FBF8F3] p-8 text-center text-sm text-[#6B645C]">
        <p>Add notes, videos, or links to generate flashcards for this topic.</p>
        <button
          type="button"
          onClick={onGenerateMore}
          disabled={isGeneratingMore}
          className="flex items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Generate Flashcards</span>
        </button>
      </div>
    );
  }

  const safeIdx = Math.min(cardIndex, cards.length - 1);
  const active = cards[safeIdx];

  const counts = {
    Unfamiliar: cards.filter((c) => c.status === "Unfamiliar").length,
    Learning: cards.filter((c) => c.status === "Learning").length,
    Familiar: cards.filter((c) => c.status === "Familiar").length,
    Mastered: cards.filter((c) => c.status === "Mastered").length,
  };
  const total = cards.length;
  const masteredPct = Math.round((counts.Mastered / total) * 100);

  return (
    <div className="h-full w-full overflow-y-auto scroll-smooth bg-[#FBF8F3] p-5 sm:p-8">
      <div className="mx-auto flex min-h-full max-w-2xl flex-col justify-between pb-12">
        <div>
          <div className="mb-4 rounded-xl border border-[#E3DDD1] bg-white p-4">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-medium text-[#6B645C]">Deck Mastery</span>
              <div className="flex items-center gap-3">
                <span className="font-mono font-semibold text-[#1D4ED8] tabular-nums">
                  {masteredPct}% Mastered
                </span>
                <button
                  type="button"
                  disabled={isGeneratingMore}
                  onClick={onGenerateMore}
                  className="flex items-center gap-1 rounded-lg border border-[#1D4ED8]/30 bg-[#EFF6FF]/60 px-2.5 py-1 text-[11px] font-semibold text-[#1D4ED8] transition hover:bg-[#EFF6FF] disabled:opacity-50 cursor-pointer"
                >
                  {isGeneratingMore ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Sparkles className="h-3 w-3" />
                  )}
                  <span>+4 Cards</span>
                </button>
              </div>
            </div>
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#F2ECE1]">
              <div
                className="bg-[#15803D] transition-all duration-300"
                style={{ width: `${(counts.Mastered / total) * 100}%` }}
              />
              <div
                className="bg-[#1D4ED8] transition-all duration-300"
                style={{ width: `${(counts.Familiar / total) * 100}%` }}
              />
              <div
                className="bg-[#D97706] transition-all duration-300"
                style={{ width: `${(counts.Learning / total) * 100}%` }}
              />
              <div
                className="bg-[#D9482B] transition-all duration-300"
                style={{ width: `${(counts.Unfamiliar / total) * 100}%` }}
              />
            </div>
          </div>

          <div className="mb-5 grid grid-cols-4 gap-2.5">
            <div className="rounded-xl border border-[#E3DDD1] bg-white p-3">
              <div className="text-xs text-[#6B645C]">Unfamiliar</div>
              <div className="mt-0.5 font-display text-xl font-bold text-[#D9482B] tabular-nums">
                {counts.Unfamiliar}
              </div>
            </div>
            <div className="rounded-xl border border-[#E3DDD1] bg-white p-3">
              <div className="text-xs text-[#6B645C]">Learning</div>
              <div className="mt-0.5 font-display text-xl font-bold text-[#D97706] tabular-nums">
                {counts.Learning}
              </div>
            </div>
            <div className="rounded-xl border border-[#E3DDD1] bg-white p-3">
              <div className="text-xs text-[#6B645C]">Familiar</div>
              <div className="mt-0.5 font-display text-xl font-bold text-[#1D4ED8] tabular-nums">
                {counts.Familiar}
              </div>
            </div>
            <div className="rounded-xl border border-[#15803D]/30 bg-white p-3">
              <div className="text-xs text-[#15803D]">Mastered</div>
              <div className="mt-0.5 font-display text-xl font-bold text-[#15803D] tabular-nums">
                {counts.Mastered}
              </div>
            </div>
          </div>

          <div className="mb-3 flex items-center justify-between text-xs text-[#6B645C]">
            <span className="font-mono tabular-nums">
              Card {String(safeIdx + 1).padStart(2, "0")} /{" "}
              {String(total).padStart(2, "0")}
            </span>
            <span className="font-semibold text-[#1D4ED8]">{active.status}</span>
          </div>

          <div
            onClick={onFlip}
            className="perspective-1200 group h-72 w-full cursor-pointer sm:h-80"
          >
            <div className={`flip-card-inner h-full w-full ${flipped ? "flipped" : ""}`}>
              <div className="flip-card-face flex flex-col items-center justify-center rounded-2xl border border-[#E3DDD1] bg-white p-7 text-center shadow-sm transition group-hover:border-[#1D4ED8]/50">
                <span className="mb-3 text-xs font-semibold text-[#1D4ED8]">
                  Prompt
                </span>
                <p className="font-display text-xl leading-snug font-bold text-[#1C1917] sm:text-2xl">
                  {active.front}
                </p>
                <span className="mt-6 flex items-center gap-1.5 text-xs text-[#6B645C]">
                  <RotateCw className="h-3.5 w-3.5" />
                  <span>Click or press Space to flip</span>
                </span>
              </div>

              <div className="flip-card-face flip-card-back flex flex-col items-center justify-center rounded-2xl border-2 border-[#1D4ED8] bg-[#1C1917] p-7 text-center shadow-lg">
                <span className="mb-3 text-xs font-semibold text-[#93C5FD]">
                  Answer
                </span>
                <p className="text-base leading-relaxed font-medium text-[#FBF8F3] sm:text-lg">
                  {active.back}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-6 space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <button
              type="button"
              onClick={() => onSetBucket("Unfamiliar")}
              className="rounded-xl border border-[#E3DDD1] bg-white px-3 py-2.5 text-xs font-medium text-[#D9482B] transition hover:border-[#D9482B] cursor-pointer"
            >
              Unfamiliar
            </button>
            <button
              type="button"
              onClick={() => onSetBucket("Learning")}
              className="rounded-xl border border-[#E3DDD1] bg-white px-3 py-2.5 text-xs font-medium text-[#B45309] transition hover:border-[#D97706] cursor-pointer"
            >
              Learning
            </button>
            <button
              type="button"
              onClick={() => onSetBucket("Familiar")}
              className="rounded-xl border border-[#E3DDD1] bg-white px-3 py-2.5 text-xs font-medium text-[#1D4ED8] transition hover:border-[#1D4ED8] cursor-pointer"
            >
              Familiar
            </button>
            <button
              type="button"
              onClick={() => onSetBucket("Mastered")}
              className="rounded-xl border border-[#15803D]/35 bg-[#DCFCE7] px-3 py-2.5 text-xs font-semibold text-[#15803D] transition hover:bg-[#BBF7D0] cursor-pointer"
            >
              Mastered
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onNavigate(-1)}
              className="rounded-xl border border-[#E3DDD1] bg-white px-4 py-2 text-xs font-medium text-[#1C1917] transition hover:border-[#1D4ED8]/40 cursor-pointer"
            >
              ← Prev
            </button>
            <button
              type="button"
              onClick={onWriteCardToBoard}
              className="rounded-xl border border-[#1D4ED8]/30 bg-white px-4 py-2 text-xs font-semibold text-[#1D4ED8] transition hover:bg-[#EFF6FF] cursor-pointer"
            >
              Explain on Whiteboard
            </button>
            <button
              type="button"
              onClick={() => onNavigate(1)}
              className="rounded-xl border border-[#E3DDD1] bg-white px-4 py-2 text-xs font-medium text-[#1C1917] transition hover:border-[#1D4ED8]/40 cursor-pointer"
            >
              Next →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// PRACTICE QUIZ VIEW
// ============================================================================
export const PracticeQuizView: React.FC<{
  lesson: StudyLesson;
  answers: Record<number, number>;
  isGeneratingMore?: boolean;
  onSelectOption: (qIdx: number, oIdx: number) => void;
  onResetQuiz: () => void;
  onAskQuestion: (prompt: string) => void;
  onGenerateMore: () => void;
}> = ({
  lesson,
  answers,
  isGeneratingMore,
  onSelectOption,
  onResetQuiz,
  onAskQuestion,
  onGenerateMore,
}) => {
  const quiz = lesson.quiz || [];
  const rightCount = Object.keys(answers).filter(
    (k) => answers[Number(k)] === quiz[Number(k)]?.correctIndex
  ).length;
  const pct = quiz.length ? Math.round((rightCount / quiz.length) * 100) : 0;

  return (
    <div className="h-full w-full overflow-y-auto scroll-smooth bg-[#FBF8F3] p-5 sm:p-8">
      <div className="mx-auto max-w-2xl space-y-5 pb-20">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3DDD1] pb-4">
          <div>
            <div className="text-xs font-medium text-[#1D4ED8]">Practice Quiz</div>
            <h2 className="mt-0.5 font-display text-2xl font-bold text-[#1C1917]">
              Quick Concept Check
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="rounded-xl border border-[#E3DDD1] bg-white px-3.5 py-2 font-mono text-xs text-[#6B645C] tabular-nums">
              Score:{" "}
              <span className="font-semibold text-[#1D4ED8]">
                {pct}% ({rightCount}/{quiz.length})
              </span>
            </div>
            {Object.keys(answers).length > 0 && (
              <button
                type="button"
                onClick={onResetQuiz}
                className="flex items-center gap-1 rounded-xl border border-[#E3DDD1] bg-white px-3 py-2 text-xs font-medium text-[#57534E] transition hover:text-[#1C1917] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Retry</span>
              </button>
            )}
            <button
              type="button"
              disabled={isGeneratingMore}
              onClick={onGenerateMore}
              className="flex items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#1E40AF] disabled:opacity-50 cursor-pointer"
            >
              {isGeneratingMore ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>+4 Questions</span>
            </button>
          </div>
        </div>

        {quiz.map((q, qIdx) => {
          const picked = answers[qIdx];
          const answered = picked !== undefined;
          return (
            <div
              key={qIdx}
              className="space-y-3.5 rounded-2xl border border-[#E3DDD1] bg-white p-5"
            >
              <div className="font-mono text-xs font-medium text-[#1D4ED8] tabular-nums">
                Question {String(qIdx + 1).padStart(2, "0")}
              </div>
              <p className="font-display text-base leading-snug font-semibold text-[#1C1917] sm:text-lg">
                {q.question}
              </p>
              <div className="space-y-2">
                {q.options.map((opt, oIdx) => {
                  let cls =
                    "border-[#E3DDD1] bg-[#FBF8F3] text-[#1C1917] hover:border-[#1D4ED8]/45";
                  if (answered) {
                    if (oIdx === q.correctIndex) {
                      cls = "border-[#15803D] bg-[#DCFCE7] text-[#14532D] font-semibold";
                    } else if (oIdx === picked) {
                      cls = "border-[#D9482B] bg-[#FEE2E2] text-[#7F1D1D]";
                    } else {
                      cls = "border-[#E3DDD1] bg-[#FBF8F3]/60 text-[#78716C]";
                    }
                  }
                  return (
                    <button
                      key={oIdx}
                      type="button"
                      onClick={() => onSelectOption(qIdx, oIdx)}
                      className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition cursor-pointer ${cls}`}
                    >
                      <span className="shrink-0 rounded border border-[#E3DDD1] bg-white px-2 py-0.5 font-mono text-xs text-[#57534E]">
                        {String.fromCharCode(65 + oIdx)}
                      </span>
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>
              {answered && (
                <div className="flex flex-col gap-2.5 rounded-xl border border-[#E3DDD1] bg-[#F2ECE1] p-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="text-sm leading-relaxed text-[#1C1917]">
                    <span className="mr-1.5 font-semibold text-[#1D4ED8]">
                      {picked === q.correctIndex ? "Spot on!" : "Close — here's why:"}
                    </span>
                    {q.explanation}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onAskQuestion(
                        `Walk me through why "${q.options[q.correctIndex]}" is the answer to "${q.question}" on the whiteboard!`
                      )
                    }
                    className="flex shrink-0 items-center gap-1 rounded-lg border border-[#1D4ED8]/30 bg-white px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] transition hover:bg-[#EFF6FF] cursor-pointer"
                  >
                    <HelpCircle className="h-3.5 w-3.5" />
                    <span>Teach Me Why</span>
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ============================================================================
// FILL IN THE BLANKS VIEW
// ============================================================================
export const FillBlanksView: React.FC<{
  lesson: StudyLesson;
  isGeneratingMore?: boolean;
  onAskQuestion: (prompt: string) => void;
  onGenerateMore: () => void;
}> = ({ lesson, isGeneratingMore, onAskQuestion, onGenerateMore }) => {
  const items = lesson.cloze || [];
  const [inputs, setInputs] = useState<Record<number, string>>({});
  const [checked, setChecked] = useState(false);
  const [shownHints, setShownHints] = useState<Record<number, boolean>>({});

  return (
    <div className="h-full w-full overflow-y-auto scroll-smooth bg-[#FBF8F3] p-5 sm:p-8">
      <div className="mx-auto max-w-2xl space-y-5 pb-20">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3DDD1] pb-4">
          <div>
            <div className="text-xs font-medium text-[#1D4ED8]">Active Recall</div>
            <h2 className="mt-0.5 font-display text-2xl font-bold text-[#1C1917]">
              Fill in the Blanks
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isGeneratingMore}
              onClick={onGenerateMore}
              className="flex items-center gap-1.5 rounded-xl border border-[#1D4ED8]/30 bg-white px-3.5 py-2 text-xs font-semibold text-[#1D4ED8] transition hover:bg-[#EFF6FF] disabled:opacity-50 cursor-pointer"
            >
              {isGeneratingMore ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>+4 Blanks</span>
            </button>
            <button
              type="button"
              onClick={() => setChecked(true)}
              className="flex items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#1E40AF] cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Check Answers</span>
            </button>
          </div>
        </div>

        {items.map((item, idx) => {
          const parts = item.sentence.split("_______");
          const val = (inputs[idx] || "").trim().toLowerCase();
          const expected = item.answer.trim().toLowerCase();
          const isCorrect = val === expected;

          return (
            <div
              key={idx}
              className="space-y-2.5 rounded-2xl border border-[#E3DDD1] bg-white p-5"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono font-medium text-[#1D4ED8] tabular-nums">
                  Prompt {String(idx + 1).padStart(2, "0")}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setShownHints((prev) => ({ ...prev, [idx]: !prev[idx] }))
                  }
                  className="flex items-center gap-1 text-xs font-medium text-[#B45309] hover:underline cursor-pointer"
                >
                  <Lightbulb className="h-3.5 w-3.5" />
                  <span>{shownHints[idx] ? `Clue: ${item.hint}` : "Show Clue"}</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-base leading-relaxed text-[#1C1917] sm:text-lg">
                <span>{parts[0] || ""}</span>
                <input
                  type="text"
                  value={inputs[idx] || ""}
                  onChange={(e) => {
                    setChecked(false);
                    setInputs((prev) => ({ ...prev, [idx]: e.target.value }));
                  }}
                  placeholder="type answer..."
                  className={`w-44 rounded-lg border bg-[#FBF8F3] px-3 py-1 font-mono text-sm text-[#1D4ED8] outline-none ${
                    checked
                      ? isCorrect
                        ? "border-[#15803D]"
                        : "border-[#D9482B]"
                      : "border-[#D6CFC2] focus:border-[#1D4ED8]"
                  }`}
                />
                <span>{parts[1] || ""}</span>
              </div>
              {checked && (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <div
                    className={`font-mono text-xs font-medium ${
                      isCorrect ? "text-[#15803D]" : "text-[#D9482B]"
                    }`}
                  >
                    {isCorrect ? "Nailed it!" : `Expected: "${item.answer}"`}
                  </div>
                  {!isCorrect && (
                    <button
                      type="button"
                      onClick={() =>
                        onAskQuestion(
                          `Explain why "${item.answer}" completes this sentence: "${item.sentence.replace("_______", item.answer)}"`
                        )
                      }
                      className="text-xs font-semibold text-[#1D4ED8] hover:underline cursor-pointer"
                    >
                      Explain why →
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
