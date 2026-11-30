import React, { useState } from "react";
import {
  X,
  FileText,
  Image as ImageIcon,
  Video,
  Youtube,
  Globe,
  Upload,
  Loader2,
  Trash2,
  Plus,
  Sparkles,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type { KnowledgeSource } from "../types";

export type SourceTab = "files" | "youtube" | "website" | "text";

interface SourcesModalProps {
  open: boolean;
  initialTab?: SourceTab;
  subjectName: string;
  currentTopicTitle: string;
  existingSources: KnowledgeSource[];
  onClose: () => void;
  onSaveSourcesOnly: (sources: KnowledgeSource[]) => void;
  onBuildLessonFromSources: (topicTitle: string, sources: KnowledgeSource[]) => Promise<void>;
  onToast: (msg: string) => void;
}

export const SourcesModal: React.FC<SourcesModalProps> = ({
  open,
  initialTab = "files",
  subjectName,
  currentTopicTitle,
  existingSources,
  onClose,
  onSaveSourcesOnly,
  onBuildLessonFromSources,
  onToast,
}) => {
  const [tab, setTab] = useState<SourceTab>(initialTab);
  const [topicTitle, setTopicTitle] = useState(currentTopicTitle);
  const [stagedSources, setStagedSources] = useState<KnowledgeSource[]>(existingSources);

  const [ytLinks, setYtLinks] = useState<string[]>([""]);
  const [webUrl, setWebUrl] = useState("");
  const [rawTextTitle, setRawTextTitle] = useState("");
  const [rawTextBody, setRawTextBody] = useState("");
  const [omniInput, setOmniInput] = useState("");
  const [expandedSrcId, setExpandedSrcId] = useState<string | null>(null);

  const [isIngesting, setIsIngesting] = useState(false);
  const [ingestStatus, setIngestStatus] = useState("");
  const [isCompiling, setIsCompiling] = useState(false);

  React.useEffect(() => {
    if (open) {
      setTab(initialTab);
      setStagedSources(existingSources);
      setTopicTitle(currentTopicTitle);
    }
  }, [open, initialTab, existingSources, currentTopicTitle]);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isIngesting && !isCompiling) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, isIngesting, isCompiling, onClose]);

  const extractUrls = (text: string): string[] => {
    const matches = text.match(/https?:\/\/[^\s,;"'<>]+/gi) || [];
    return Array.from(new Set(matches.map((u) => u.trim())));
  };

  const isYouTubeLink = (url: string): boolean =>
    /^(https?:\/\/)?(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\//i.test(url.trim());

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).slice(0, 12);

    setIsIngesting(true);
    setIngestStatus(
      `Reading ${files.length} file${files.length > 1 ? "s" : ""} (photos, PDFs, notes, or videos)...`
    );

    try {
      const formData = new FormData();
      formData.append("subjectName", subjectName);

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
        throw new Error(data?.error || "Could not process uploaded files.");
      }

      const newSources: KnowledgeSource[] = (data.sources || []).map(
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

      setStagedSources((prev) => [...prev, ...newSources]);
      onToast(`Added ${newSources.length} source${newSources.length > 1 ? "s" : ""} to your notes!`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setIsIngesting(false);
      setIngestStatus("");
    }
  };

  const handleIngestUrl = async (urlInput: string, clearFn: () => void) => {
    const trimmed = urlInput.trim();
    if (!trimmed) {
      onToast("Paste a valid https:// link first.");
      return;
    }

    setIsIngesting(true);
    setIngestStatus("Reading video or webpage content & extracting study notes...");

    try {
      const resp = await fetch("/api/sources/ingest-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: trimmed, subjectName }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error || "Could not extract notes from that URL.");
      }

      const src = data.source as Omit<KnowledgeSource, "id" | "enabled" | "addedAt">;
      const added: KnowledgeSource = {
        ...src,
        id: `src-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        enabled: true,
        addedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };

      setStagedSources((prev) => [...prev, added]);
      clearFn();
      onToast(`Extracted notes from "${added.title}"!`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Could not read link");
    } finally {
      setIsIngesting(false);
      setIngestStatus("");
    }
  };

  const handleIngestYouTubeBatch = async (urls: string[], clearFn: () => void) => {
    const cleaned = urls.map((u) => u.trim()).filter(Boolean).slice(0, 12);
    if (!cleaned.length) {
      onToast("Paste at least one YouTube video link first.");
      return;
    }

    setIsIngesting(true);
    setIngestStatus(
      `Watching & extracting study notes from ${cleaned.length} YouTube video${cleaned.length > 1 ? "s" : ""}...`
    );

    try {
      const resp = await fetch("/api/sources/ingest-youtube-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ urls: cleaned, subjectName }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error || "Could not extract notes from those videos.");
      }

      const incoming = (data.sources || []) as Array<
        Omit<KnowledgeSource, "id" | "enabled" | "addedAt">
      >;
      const nowLabel = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
      const addedList: KnowledgeSource[] = incoming.map((src) => ({
        ...src,
        id: `src-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        enabled: true,
        addedAt: nowLabel,
      }));

      setStagedSources((prev) => [...prev, ...addedList]);
      clearFn();
      onToast(
        `Extracted notes from ${addedList.length} YouTube video${addedList.length > 1 ? "s" : ""}!`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Could not read YouTube videos");
    } finally {
      setIsIngesting(false);
      setIngestStatus("");
    }
  };

  const handleAddRawText = () => {
    const body = rawTextBody.trim();
    if (!body) {
      onToast("Type or paste some notes first.");
      return;
    }
    const added: KnowledgeSource = {
      id: `src-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      kind: "notes",
      title: rawTextTitle.trim() || `${subjectName} Notes`,
      extractedNotes: body,
      enabled: true,
      addedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };
    setStagedSources((prev) => [...prev, added]);
    setRawTextTitle("");
    setRawTextBody("");
    onToast("Added pasted notes to your base!");
  };

  const handleBuildLesson = async () => {
    const active = stagedSources.filter((s) => s.enabled);
    if (active.length === 0) {
      onToast("Add or enable at least one note, video, or link first!");
      return;
    }
    setIsCompiling(true);
    try {
      await onBuildLessonFromSources(topicTitle.trim(), stagedSources);
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Could not build lesson");
    } finally {
      setIsCompiling(false);
    }
  };

  const removeSource = (id: string) => {
    setStagedSources((prev) => prev.filter((s) => s.id !== id));
  };

  const toggleSource = (id: string) => {
    setStagedSources((prev) =>
      prev.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s))
    );
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: "easeOut" }}
          onClick={(e) => {
            if (e.target === e.currentTarget && !isIngesting && !isCompiling) {
              onClose();
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/50 p-4 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="flex max-h-[92vh] w-full max-w-3xl flex-col rounded-2xl border border-[#E3DDD1] bg-[#FBF8F3] shadow-2xl"
          >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E3DDD1] bg-white px-6 py-4 rounded-t-2xl">
          <div>
            <div className="text-xs font-medium text-[#1D4ED8]">
              Knowledge Base · {subjectName}
            </div>
            <h2 className="mt-0.5 font-display text-lg font-bold text-[#1C1917]">
              Add Notes, Videos, YouTube Links &amp; Websites
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#E3DDD1] bg-[#FBF8F3] p-2 text-[#6B645C] transition-all duration-150 ease-out hover:text-[#1C1917] active:scale-[0.95] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            if (e.dataTransfer?.files?.length) {
              e.preventDefault();
              handleFilesSelected(e.dataTransfer.files);
            }
          }}
          className="flex-1 space-y-5 overflow-y-auto scroll-smooth p-6"
        >
          {/* Smart Omni-Add Bar (Auto-detects 1 or multiple YouTube videos, Websites, or Notes) */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const val = omniInput.trim();
              if (!val || isIngesting) return;
              const foundUrls = extractUrls(val);
              const ytFound = foundUrls.filter(isYouTubeLink);
              const webFound = foundUrls.filter((u) => !isYouTubeLink(u));

              if (ytFound.length >= 2 || (ytFound.length === 1 && foundUrls.length === 1)) {
                await handleIngestYouTubeBatch(ytFound, () => setOmniInput(""));
                if (webFound.length > 0) {
                  await handleIngestUrl(webFound[0], () => {});
                }
              } else if (foundUrls.length === 1) {
                await handleIngestUrl(foundUrls[0], () => setOmniInput(""));
              } else {
                const added: KnowledgeSource = {
                  id: `src-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                  kind: "notes",
                  title: val.split(/\n/)[0].slice(0, 42) || `${subjectName} Quick Notes`,
                  extractedNotes: val,
                  enabled: true,
                  addedAt: new Date().toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  }),
                };
                setStagedSources((prev) => [...prev, added]);
                setOmniInput("");
                onToast("Added quick notes to your Knowledge Base!");
              }
            }}
            className="rounded-2xl border border-[#1D4ED8]/30 bg-white p-3.5 shadow-xs"
          >
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-semibold text-[#1D4ED8]">
                Quick Omni-Add (Auto-detects links, multi-videos, or notes)
              </span>
              <span className="text-[11px] text-[#78716C]">
                Up to 12 YouTube Videos · Websites · Notes
              </span>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={omniInput}
                onChange={(e) => setOmniInput(e.target.value)}
                placeholder="Paste 1 or multiple YouTube links, a website URL, or quick study notes..."
                className="flex-1 rounded-xl border border-[#E3DDD1] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#1C1917] placeholder-[#A89F91] outline-none focus:border-[#1D4ED8]"
              />
              <button
                type="submit"
                disabled={isIngesting || !omniInput.trim()}
                className="flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white transition-all duration-150 ease-out hover:bg-[#1E40AF] active:scale-[0.97] disabled:opacity-50 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Add Instantly</span>
              </button>
            </div>
          </form>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#6B645C]">
              Lesson / Topic Title
            </label>
            <input
              type="text"
              value={topicTitle}
              onChange={(e) => setTopicTitle(e.target.value)}
              placeholder="e.g. Organic Reaction Mechanisms or Calculus Derivatives"
              className="w-full rounded-xl border border-[#E3DDD1] bg-white px-4 py-2.5 text-sm text-[#1C1917] placeholder-[#A89F91] outline-none focus:border-[#1D4ED8]"
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#E3DDD1] bg-[#F2ECE1] p-1.5 sm:grid-cols-4">
            <button
              type="button"
              onClick={() => setTab("files")}
              className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition cursor-pointer ${
                tab === "files"
                  ? "bg-white text-[#1D4ED8] shadow-sm"
                  : "text-[#57534E] hover:text-[#1C1917]"
              }`}
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Files &amp; Videos</span>
            </button>
            <button
              type="button"
              onClick={() => setTab("youtube")}
              className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-all duration-150 ease-out active:scale-[0.97] cursor-pointer ${
                tab === "youtube"
                  ? "bg-white text-[#1D4ED8] shadow-sm"
                  : "text-[#57534E] hover:text-[#1C1917]"
              }`}
            >
              <Youtube className="h-3.5 w-3.5" />
              <span>YouTube Videos</span>
            </button>
            <button
              type="button"
              onClick={() => setTab("website")}
              className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-all duration-150 ease-out active:scale-[0.97] cursor-pointer ${
                tab === "website"
                  ? "bg-white text-[#1D4ED8] shadow-sm"
                  : "text-[#57534E] hover:text-[#1C1917]"
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              <span>Website</span>
            </button>
            <button
              type="button"
              onClick={() => setTab("text")}
              className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-all duration-150 ease-out active:scale-[0.97] cursor-pointer ${
                tab === "text"
                  ? "bg-white text-[#1D4ED8] shadow-sm"
                  : "text-[#57534E] hover:text-[#1C1917]"
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Paste Notes</span>
            </button>
          </div>

          {tab === "files" && (
            <label
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleFilesSelected(e.dataTransfer.files);
              }}
              className="group flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[#C7BFB1] bg-white p-7 text-center transition hover:border-[#1D4ED8]"
            >
              <input
                type="file"
                multiple
                accept="image/*,video/*,application/pdf,.txt,.md,.csv"
                className="hidden"
                onChange={(e) => handleFilesSelected(e.target.files)}
              />
              <div className="mb-3 flex items-center gap-2 text-[#1D4ED8]">
                <ImageIcon className="h-5 w-5" />
                <FileText className="h-5 w-5" />
                <Video className="h-5 w-5" />
              </div>
              <p className="font-display text-sm font-bold text-[#1C1917]">
                Drop up to 12 files: notebook photos, PDFs, text, or lecture videos
              </p>
              <p className="mt-1 text-xs text-[#6B645C]">
                Supports JPG, PNG, PDF, MP4, WebM, MOV, TXT, MD — Lumen reads slides, handwriting &amp; video audio
              </p>
            </label>
          )}

          {tab === "youtube" && (
            <div className="space-y-3 rounded-2xl border border-[#E3DDD1] bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs leading-relaxed text-[#57534E]">
                  Add up to <strong className="text-[#1C1917]">12 YouTube videos</strong> for this topic (e.g. a full Chemistry unit). Paste multiple links at once or add them one by one!
                </p>
                <span className="font-mono text-[11px] font-medium text-[#1D4ED8] tabular-nums">
                  {ytLinks.filter((u) => u.trim()).length} / 12 videos
                </span>
              </div>

              <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                {ytLinks.map((val, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="w-6 shrink-0 text-right font-mono text-[11px] text-[#78716C] tabular-nums">
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <input
                      type="url"
                      value={val}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const multi = extractUrls(raw);
                        if (multi.length > 1) {
                          setYtLinks((prev) => {
                            const next = [...prev];
                            next.splice(idx, 1, ...multi);
                            return next.slice(0, 12);
                          });
                        } else {
                          setYtLinks((prev) =>
                            prev.map((item, i) => (i === idx ? raw : item))
                          );
                        }
                      }}
                      placeholder={
                        idx === 0
                          ? "https://www.youtube.com/watch?v=... (or paste multiple links!)"
                          : "https://www.youtube.com/watch?v=..."
                      }
                      className="min-w-0 flex-1 rounded-xl border border-[#E3DDD1] bg-[#FBF8F3] px-3.5 py-2 text-xs text-[#1C1917] placeholder-[#A89F91] outline-none focus:border-[#1D4ED8]"
                    />
                    {ytLinks.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setYtLinks((prev) => prev.filter((_, i) => i !== idx))
                        }
                        title="Remove link"
                        className="rounded-lg p-1.5 text-[#78716C] transition hover:text-[#D9482B] cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2">
                  {ytLinks.length < 12 && (
                    <button
                      type="button"
                      onClick={() => setYtLinks((prev) => [...prev, ""])}
                      className="flex items-center gap-1 rounded-xl border border-[#E3DDD1] bg-[#FBF8F3] px-3 py-2 text-xs font-medium text-[#1C1917] transition-all duration-150 ease-out hover:border-[#1D4ED8]/45 hover:text-[#1D4ED8] active:scale-[0.97] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5 text-[#1D4ED8]" />
                      <span>Add another video</span>
                    </button>
                  )}
                  {ytLinks.some((u) => u.trim()) && (
                    <button
                      type="button"
                      onClick={() => setYtLinks([""])}
                      className="rounded-xl px-2.5 py-2 text-xs text-[#78716C] hover:text-[#D9482B] cursor-pointer"
                    >
                      Clear list
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  disabled={isIngesting || !ytLinks.some((u) => u.trim())}
                  onClick={() =>
                    handleIngestYouTubeBatch(ytLinks, () => setYtLinks([""]))
                  }
                  className="flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#1D4ED8] px-4 py-2.5 text-xs font-semibold text-white transition-all duration-150 ease-out hover:bg-[#1E40AF] active:scale-[0.97] disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>
                    Import{" "}
                    {(() => {
                      const count = ytLinks.filter((u) => u.trim()).length;
                      return count > 1 ? `${count} Videos` : "Video";
                    })()}
                  </span>
                </button>
              </div>
            </div>
          )}

          {tab === "website" && (
            <div className="space-y-3 rounded-2xl border border-[#E3DDD1] bg-white p-5">
              <p className="text-xs leading-relaxed text-[#57534E]">
                Paste a link to any website with study notes, articles, documentation, or embedded lecture videos. Lumen extracts both the written notes and linked videos.
              </p>
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <input
                  type="url"
                  value={webUrl}
                  onChange={(e) => setWebUrl(e.target.value)}
                  placeholder="https://example.edu/lecture-notes..."
                  className="flex-1 rounded-xl border border-[#E3DDD1] bg-[#FBF8F3] px-4 py-2.5 text-sm text-[#1C1917] placeholder-[#A89F91] outline-none focus:border-[#1D4ED8]"
                />
                <button
                  type="button"
                  disabled={isIngesting}
                  onClick={() => handleIngestUrl(webUrl, () => setWebUrl(""))}
                  className="flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#1D4ED8] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#1E40AF] disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>Read Website</span>
                </button>
              </div>
            </div>
          )}

          {tab === "text" && (
            <div className="space-y-3 rounded-2xl border border-[#E3DDD1] bg-white p-5">
              <input
                type="text"
                value={rawTextTitle}
                onChange={(e) => setRawTextTitle(e.target.value)}
                placeholder="Note section title (optional)"
                className="w-full rounded-xl border border-[#E3DDD1] bg-[#FBF8F3] px-4 py-2 text-sm text-[#1C1917] placeholder-[#A89F91] outline-none focus:border-[#1D4ED8]"
              />
              <textarea
                rows={4}
                value={rawTextBody}
                onChange={(e) => setRawTextBody(e.target.value)}
                placeholder="Paste your rough notes, formulas, or key ideas here..."
                className="w-full rounded-xl border border-[#E3DDD1] bg-[#FBF8F3] p-3.5 text-sm leading-relaxed text-[#1C1917] placeholder-[#A89F91] outline-none focus:border-[#1D4ED8]"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleAddRawText}
                  className="flex items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#1E40AF] cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Notes</span>
                </button>
              </div>
            </div>
          )}

          {(isIngesting || isCompiling) && (
            <div className="flex items-center gap-3 rounded-xl border border-[#1D4ED8]/30 bg-[#EFF6FF] p-4">
              <Loader2 className="h-5 w-5 shrink-0 animate-spin text-[#1D4ED8]" />
              <div className="text-xs text-[#1E3A8A]">
                <div className="font-semibold">
                  {isCompiling
                    ? "Building your whiteboard lesson, diagrams, flashcards & quiz..."
                    : ingestStatus}
                </div>
                <div className="mt-0.5 text-[#3B82F6]">
                  Lumen is reading everything carefully so it can explain intuitively.
                </div>
              </div>
            </div>
          )}

          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs text-[#6B645C]">
              <span>
                Your Knowledge Base ({stagedSources.filter((s) => s.enabled).length} of{" "}
                {stagedSources.length} active)
              </span>
            </div>

            {stagedSources.length === 0 ? (
              <div className="rounded-xl border border-[#E3DDD1] bg-white p-4 text-center text-xs text-[#78716C]">
                No extra sources added yet. Upload files, paste up to 12 YouTube videos, or add a website above.
              </div>
            ) : (
              <div className="max-h-52 space-y-2 overflow-y-auto pr-1">
                {stagedSources.map((src) => {
                  const expanded = expandedSrcId === src.id;
                  return (
                    <div
                      key={src.id}
                      className={`rounded-xl border p-3 transition ${
                        src.enabled
                          ? "border-[#E3DDD1] bg-white"
                          : "border-[#E3DDD1]/60 bg-[#F2ECE1]/60 opacity-65"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                          <input
                            type="checkbox"
                            checked={src.enabled}
                            onChange={() => toggleSource(src.id)}
                            className="mt-1 h-4 w-4 accent-[#1D4ED8]"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-display text-sm font-bold text-[#1C1917]">
                              {src.title}
                            </div>
                            <div className="mt-0.5 flex items-center gap-2 text-xs text-[#6B645C]">
                              <span className="capitalize font-medium text-[#1D4ED8]">{src.kind}</span>
                              <span aria-hidden="true">·</span>
                              <span>{src.addedAt}</span>
                              {src.subItems && src.subItems.length > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{src.subItems.length} videos</span>
                                </>
                              )}
                            </div>
                            <p
                              className={`mt-1 text-xs text-[#57534E] ${
                                expanded ? "whitespace-pre-wrap leading-relaxed" : "line-clamp-2"
                              }`}
                            >
                              {src.extractedNotes}
                            </p>
                          </div>
                        </label>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedSrcId((cur) => (cur === src.id ? null : src.id))
                            }
                            className="rounded-lg border border-[#E3DDD1] bg-[#FBF8F3] px-2 py-1 text-[11px] font-medium text-[#57534E] hover:text-[#1D4ED8] cursor-pointer"
                          >
                            {expanded ? "Less" : "Read"}
                          </button>
                          <button
                            type="button"
                            onClick={() => removeSource(src.id)}
                            className="rounded-lg p-1.5 text-[#78716C] transition hover:text-[#D9482B] cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-b-2xl border-t border-[#E3DDD1] bg-white px-6 py-4">
          <button
            type="button"
            onClick={() => {
              onSaveSourcesOnly(stagedSources);
              onClose();
            }}
            className="rounded-xl border border-[#E3DDD1] bg-[#FBF8F3] px-4 py-2.5 text-xs font-medium text-[#1C1917] transition-all duration-150 ease-out hover:border-[#1D4ED8]/40 active:scale-[0.97] cursor-pointer"
          >
            Save Sources Only
          </button>

          <button
            type="button"
            disabled={isIngesting || isCompiling}
            onClick={handleBuildLesson}
            className="flex items-center gap-2 rounded-xl bg-[#1D4ED8] px-5 py-2.5 text-xs font-semibold text-white transition-all duration-150 ease-out hover:bg-[#1E40AF] active:scale-[0.97] disabled:opacity-50 cursor-pointer"
          >
            <Sparkles className="h-4 w-4" />
            <span>Build Whiteboard &amp; Study Kit</span>
          </button>
        </div>
      </motion.div>
    </motion.div>
      )}
    </AnimatePresence>
  );
};
