import React, { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  ChevronDown,
  FileText,
  FolderPlus,
  Globe,
  Link2,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Upload,
  Video,
  X,
  Youtube,
  Image as ImageIcon,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type { SubjectMeta } from "../data/subjects";
import type { KnowledgeSource, SourceKind } from "../types";
import type { SourceTab } from "./SourcesModal";

interface SubjectSourcesBarProps {
  subjectId: string;
  subjectMeta: SubjectMeta;
  subjects: SubjectMeta[];
  sources: KnowledgeSource[];
  sourceCountsBySubject: Record<string, number>;
  isRebuilding: boolean;
  onSelectSubject: (id: string) => void;
  onCreateCustomSubject: (name: string) => void;
  onToggleSource: (id: string) => void;
  onRemoveSource: (id: string) => void;
  onQuickAddUrl: (url: string) => Promise<void>;
  onOpenSourcesModal: (tab: SourceTab) => void;
  onRebuildFromSources: () => Promise<void>;
}

function SourceKindIcon({ kind }: { kind: SourceKind }) {
  switch (kind) {
    case "youtube":
      return <Youtube className="h-3.5 w-3.5 shrink-0 text-[#D9482B]" />;
    case "video":
      return <Video className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8]" />;
    case "website":
      return <Globe className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8]" />;
    case "photo":
      return <ImageIcon className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8]" />;
    default:
      return <FileText className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8]" />;
  }
}

export const SubjectSourcesBar: React.FC<SubjectSourcesBarProps> = ({
  subjectId,
  subjectMeta,
  subjects,
  sources,
  sourceCountsBySubject,
  isRebuilding,
  onSelectSubject,
  onCreateCustomSubject,
  onToggleSource,
  onRemoveSource,
  onQuickAddUrl,
  onOpenSourcesModal,
  onRebuildFromSources,
}) => {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [subjectQuery, setSubjectQuery] = useState("");
  const [urlPopoverOpen, setUrlPopoverOpen] = useState(false);
  const [quickUrl, setQuickUrl] = useState("");
  const [isAddingUrl, setIsAddingUrl] = useState(false);

  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const urlPopoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
      if (urlPopoverRef.current && !urlPopoverRef.current.contains(e.target as Node)) {
        setUrlPopoverOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  const trimmedQuery = subjectQuery.trim();
  const filteredSubjects = subjects.filter(
    (s) =>
      s.name.toLowerCase().includes(trimmedQuery.toLowerCase()) ||
      s.category.toLowerCase().includes(trimmedQuery.toLowerCase())
  );
  const exactMatch = subjects.some(
    (s) => s.name.toLowerCase() === trimmedQuery.toLowerCase()
  );

  const activeSourcesCount = sources.filter((s) => s.enabled).length;

  const detectedQuickUrls = quickUrl.match(/https?:\/\/[^\s,;"'<>]+/gi) || [];

  const handleQuickUrlSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleaned = quickUrl.trim();
    if (!cleaned || isAddingUrl) return;
    setIsAddingUrl(true);
    try {
      await onQuickAddUrl(cleaned);
      setQuickUrl("");
      setUrlPopoverOpen(false);
    } finally {
      setIsAddingUrl(false);
    }
  };

  return (
    <div className="relative z-20 flex flex-wrap items-center justify-between gap-2.5 border-b border-[#E3DDD1] bg-[#FBF8F3] px-4 py-2 sm:px-6">
      {/* Left: Subject Picker */}
      <div className="flex items-center gap-3 min-w-0">
        <div ref={dropdownRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setDropdownOpen((o) => !o);
              setUrlPopoverOpen(false);
            }}
            className="flex items-center gap-2 rounded-xl border border-[#E3DDD1] bg-white px-3 py-1.5 text-left transition-all duration-150 ease-out hover:border-[#1D4ED8]/50 active:scale-[0.97] cursor-pointer"
          >
            <BookOpen className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8]" />
            <div className="flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-display text-sm font-bold text-[#1C1917]">
                {subjectMeta.name}
              </span>
              <span className="hidden text-xs text-[#78716C] sm:inline">
                · {subjectMeta.category}
              </span>
            </div>
            <ChevronDown
              className={`h-3.5 w-3.5 shrink-0 text-[#6B645C] transition-transform duration-200 ${
                dropdownOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          <AnimatePresence>
            {dropdownOpen && (
              <motion.div
                initial={{ opacity: 0, y: -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.98 }}
                transition={{ duration: 0.16, ease: "easeOut" }}
                className="absolute top-full left-0 z-50 mt-1.5 w-72 overflow-hidden rounded-xl border border-[#E3DDD1] bg-white shadow-xl"
              >
                <div className="border-b border-[#E3DDD1] p-2.5">
                  <div className="flex items-center gap-2 rounded-lg border border-[#E3DDD1] bg-[#FBF8F3] px-2.5 py-1.5 focus-within:border-[#1D4ED8]">
                    <Search className="h-3.5 w-3.5 text-[#1D4ED8]" />
                    <input
                      type="text"
                      autoFocus
                      value={subjectQuery}
                      onChange={(e) => setSubjectQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && trimmedQuery && !exactMatch) {
                          e.preventDefault();
                          onCreateCustomSubject(trimmedQuery);
                          setSubjectQuery("");
                          setDropdownOpen(false);
                        }
                      }}
                      placeholder="Pick or create a subject..."
                      className="w-full bg-transparent text-xs text-[#1C1917] placeholder-[#78716C] outline-none"
                    />
                  </div>
                </div>

                <div className="max-h-64 divide-y divide-[#F2ECE1] overflow-y-auto">
                  {trimmedQuery && !exactMatch && (
                    <button
                      type="button"
                      onClick={() => {
                        onCreateCustomSubject(trimmedQuery);
                        setSubjectQuery("");
                        setDropdownOpen(false);
                      }}
                      className="flex w-full items-center gap-2 bg-[#EFF6FF]/70 px-3.5 py-2.5 text-left text-xs font-semibold text-[#1D4ED8] transition hover:bg-[#EFF6FF] cursor-pointer"
                    >
                      <FolderPlus className="h-3.5 w-3.5 shrink-0" />
                      <span>Create &ldquo;{trimmedQuery}&rdquo; subject</span>
                    </button>
                  )}

                  {filteredSubjects.map((s) => {
                    const count = sourceCountsBySubject[s.id] || 0;
                    const isSelected = s.id === subjectId;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          onSelectSubject(s.id);
                          setSubjectQuery("");
                          setDropdownOpen(false);
                        }}
                        className={`flex w-full items-center justify-between px-3.5 py-2 text-left text-xs transition hover:bg-[#FBF8F3] cursor-pointer ${
                          isSelected
                            ? "bg-[#EFF6FF]/60 font-semibold text-[#1D4ED8]"
                            : "text-[#1C1917]"
                        }`}
                      >
                        <span className="truncate">{s.name}</span>
                        <span className="ml-2 shrink-0 text-[11px] text-[#78716C]">
                          {count > 0 ? `${count} src · ` : ""}
                          {s.category}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Middle: Per-Subject Sources Strip */}
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
          {sources.length === 0 ? (
            <span className="text-xs text-[#78716C] whitespace-nowrap">
              Drop files anywhere or add notes, videos &amp; links for {subjectMeta.name}
            </span>
          ) : (
            sources.map((src) => (
              <div
                key={src.id}
                className={`group flex max-w-[200px] items-center gap-1.5 rounded-lg border px-2 py-1 text-xs transition ${
                  src.enabled
                    ? "border-[#E3DDD1] bg-white text-[#1C1917]"
                    : "border-[#E3DDD1]/70 bg-[#F2ECE1]/70 text-[#78716C] opacity-70"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onToggleSource(src.id)}
                  title={`${src.enabled ? "Mute" : "Include"} "${src.title}"`}
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-left cursor-pointer"
                >
                  <SourceKindIcon kind={src.kind} />
                  <span className={`truncate ${src.enabled ? "" : "line-through"}`}>
                    {src.title}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveSource(src.id)}
                  title={`Remove "${src.title}"`}
                  className="shrink-0 rounded p-0.5 text-[#78716C] transition hover:text-[#D9482B] cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Right: Quick Subject Source Actions */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => onOpenSourcesModal("files")}
          className="flex items-center gap-1.5 rounded-lg border border-[#E3DDD1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1C1917] transition-all duration-150 ease-out hover:border-[#1D4ED8]/45 hover:text-[#1D4ED8] active:scale-[0.97] cursor-pointer"
        >
          <Upload className="h-3.5 w-3.5 text-[#1D4ED8]" />
          <span>Upload</span>
        </button>

        {/* Inline Quick URL Popover */}
        <div ref={urlPopoverRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setUrlPopoverOpen((o) => !o);
              setDropdownOpen(false);
            }}
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-all duration-150 ease-out active:scale-[0.97] cursor-pointer ${
              urlPopoverOpen
                ? "border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]"
                : "border-[#E3DDD1] bg-white text-[#1C1917] hover:border-[#1D4ED8]/45 hover:text-[#1D4ED8]"
            }`}
          >
            <Link2 className="h-3.5 w-3.5 text-[#1D4ED8]" />
            <span>YouTube / Web</span>
          </button>

          <AnimatePresence>
            {urlPopoverOpen && (
              <motion.form
                onSubmit={handleQuickUrlSubmit}
                initial={{ opacity: 0, y: -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.98 }}
                transition={{ duration: 0.16, ease: "easeOut" }}
                className="absolute top-full right-0 z-50 mt-1.5 w-80 rounded-xl border border-[#E3DDD1] bg-white p-3.5 shadow-xl sm:w-96"
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#1C1917]">
                    Add to {subjectMeta.name}
                  </span>
                  <span className="text-[11px] text-[#78716C]">
                    {detectedQuickUrls.length > 1
                      ? `${Math.min(12, detectedQuickUrls.length)} links ready`
                      : "Up to 12 YouTube Videos or Web"}
                  </span>
                </div>
                <div className="space-y-2">
                  <textarea
                    rows={2}
                    autoFocus
                    required
                    value={quickUrl}
                    onChange={(e) => setQuickUrl(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleQuickUrlSubmit();
                      }
                    }}
                    placeholder="Paste 1 or up to 12 YouTube links (one per line) or a website URL..."
                    className="w-full resize-none rounded-lg border border-[#E3DDD1] bg-[#FBF8F3] px-3 py-1.5 text-xs leading-relaxed text-[#1C1917] placeholder-[#A89F91] outline-none focus:border-[#1D4ED8]"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setUrlPopoverOpen(false);
                        onOpenSourcesModal("youtube");
                      }}
                      className="text-[11px] font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                    >
                      Open multi-video list →
                    </button>
                    <button
                      type="submit"
                      disabled={isAddingUrl}
                      className="flex shrink-0 items-center gap-1 rounded-lg bg-[#1D4ED8] px-3 py-1.5 text-xs font-semibold text-white transition-all duration-150 ease-out hover:bg-[#1E40AF] active:scale-[0.96] disabled:opacity-50 cursor-pointer"
                    >
                      {isAddingUrl ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Plus className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {isAddingUrl
                          ? "Reading..."
                          : detectedQuickUrls.length > 1
                            ? `Add ${Math.min(12, detectedQuickUrls.length)} Links`
                            : "Add"}
                      </span>
                    </button>
                  </div>
                </div>
              </motion.form>
            )}
          </AnimatePresence>
        </div>

        <button
          type="button"
          onClick={() => onOpenSourcesModal("text")}
          className="hidden items-center gap-1.5 rounded-lg border border-[#E3DDD1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1C1917] transition-all duration-150 ease-out hover:border-[#1D4ED8]/45 hover:text-[#1D4ED8] active:scale-[0.97] sm:flex cursor-pointer"
        >
          <FileText className="h-3.5 w-3.5 text-[#1D4ED8]" />
          <span>Paste Notes</span>
        </button>

        {activeSourcesCount > 0 && (
          <button
            type="button"
            disabled={isRebuilding}
            onClick={onRebuildFromSources}
            title="Build a fresh whiteboard lesson with diagrams & questions from these sources"
            className="flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3 py-1.5 text-xs font-semibold text-white transition-all duration-150 ease-out hover:bg-[#1E40AF] active:scale-[0.97] disabled:opacity-50 cursor-pointer"
          >
            {isRebuilding ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            <span>{isRebuilding ? "Teaching..." : "Teach From Sources"}</span>
          </button>
        )}
      </div>
    </div>
  );
};
