import React, { useEffect, useRef, useState } from "react";
import {
  Play,
  Pause,
  SkipForward,
  RotateCcw,
  Volume2,
  VolumeX,
  Crosshair,
  Trash2,
  Mic,
  MessageSquarePlus,
  Plus,
  Minus,
  Sun,
  Moon,
  FileDown,
  HelpCircle,
  CheckCircle2,
  XCircle,
  Lightbulb,
  ChevronsRight,
  PenLine,
  Highlighter,
  Undo2,
  Eraser,
  Check,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type { BoardStep, SketchPoint, SketchStroke } from "../types";

interface LiveBoardProps {
  steps: BoardStep[];
  renderedCount: number;
  isWriting: boolean;
  isPaused: boolean;
  speed: number;
  voiceEnabled: boolean;
  cameraFollow: boolean;
  isListening: boolean;
  liveTranscript: string;
  sketches: SketchStroke[];
  boardAnswers?: Record<number, number>;
  onSelectBoardAnswer?: (stepIdx: number, optIdx: number) => void;
  onAddSketch: (stroke: SketchStroke) => void;
  onUndoSketch: () => void;
  onClearSketches: () => void;
  onToggleWritePause: () => void;
  onNextStep: () => void;
  onRevealAll: () => void;
  onReplay: () => void;
  onCycleSpeed: () => void;
  onToggleVoice: () => void;
  onToggleCameraFollow: () => void;
  onClearBoard: () => void;
  onToggleTalk: () => void;
  onAskAboutBlock: (summaryText: string) => void;
  onStepAnimationDone: (stepIndex: number) => void;
  onExportPdf: () => void;
}

function pointsToSmoothPath(points: SketchPoint[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) {
    const p = points[0];
    return `M ${p.x.toFixed(1)} ${p.y.toFixed(1)} L ${(p.x + 0.1).toFixed(1)} ${(p.y + 0.1).toFixed(1)}`;
  }
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const midX = (points[i].x + points[i + 1].x) / 2;
    const midY = (points[i].y + points[i + 1].y) / 2;
    d += ` Q ${points[i].x.toFixed(1)} ${points[i].y.toFixed(1)} ${midX.toFixed(1)} ${midY.toFixed(1)}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

const SKETCH_COLORS = [
  { id: "cobalt", label: "Cobalt", hex: "#1D4ED8", nightHex: "#60A5FA" },
  { id: "vermilion", label: "Coral Red", hex: "#D9482B", nightHex: "#FB7185" },
  { id: "amber", label: "Highlighter", hex: "#FACC15", nightHex: "#FDE047" },
  { id: "emerald", label: "Emerald", hex: "#15803D", nightHex: "#34D399" },
  { id: "ink", label: "Ink", hex: "#1C1917", nightHex: "#F8FAFC" },
];

function getStepSummary(step: BoardStep): string {
  switch (step.type) {
    case "heading":
      return step.text;
    case "bullet":
      return step.items.join(" ");
    case "formula":
      return `${step.label || "Formula"}: ${step.equation}`;
    case "worked-example":
      return `${step.title}: ${step.given} -> ${step.answer}`;
    case "diagram":
      return `${step.title} (${step.caption || step.kind})`;
    case "table":
      return `Comparison table (${step.headers.join(", ")})`;
    case "callout":
      return step.text;
    case "question":
      return `Practice Question: ${step.prompt}`;
  }
}

export const LiveBoard: React.FC<LiveBoardProps> = ({
  steps,
  renderedCount,
  isWriting,
  isPaused,
  speed,
  voiceEnabled,
  cameraFollow,
  isListening,
  liveTranscript,
  sketches,
  boardAnswers: controlledBoardAnswers,
  onSelectBoardAnswer,
  onAddSketch,
  onUndoSketch,
  onClearSketches,
  onToggleWritePause,
  onNextStep,
  onRevealAll,
  onReplay,
  onCycleSpeed,
  onToggleVoice,
  onToggleCameraFollow,
  onClearBoard,
  onToggleTalk,
  onAskAboutBlock,
  onStepAnimationDone,
  onExportPdf,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<HTMLDivElement | null>(null);
  const nibRef = useRef<HTMLDivElement | null>(null);
  const blockRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const [surface, setSurface] = useState<"paper" | "slate">("paper");
  const [cam, setCam] = useState({ x: 56, y: 48, scale: 1.0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragRef = useRef({ active: false, startX: 0, startY: 0 });
  const [completedBlocks, setCompletedBlocks] = useState<Record<number, boolean>>({});
  const [internalBoardAnswers, setInternalBoardAnswers] = useState<Record<number, number>>({});
  const boardAnswers = controlledBoardAnswers ?? internalBoardAnswers;
  const [openHints, setOpenHints] = useState<Record<number, boolean>>({});

  // Sketch / Highlight overlay state
  const [sketchMode, setSketchMode] = useState(false);
  const [sketchTool, setSketchTool] = useState<"pen" | "highlighter">("pen");
  const [sketchColorId, setSketchColorId] = useState<string>("cobalt");
  const [activeStroke, setActiveStroke] = useState<SketchStroke | null>(null);
  const drawingRef = useRef<boolean>(false);

  const isPaper = surface === "paper";
  const resolvedSketchColor = (() => {
    const found = SKETCH_COLORS.find((c) => c.id === sketchColorId) || SKETCH_COLORS[0];
    return isPaper ? found.hex : found.nightHex;
  })();

  useEffect(() => {
    if (renderedCount === 0) {
      setCompletedBlocks({});
      setInternalBoardAnswers({});
      setOpenHints({});
      if (nibRef.current) nibRef.current.style.opacity = "0";
    }
  }, [renderedCount]);

  useEffect(() => {
    const idx = renderedCount - 1;
    if (idx < 0 || completedBlocks[idx]) return;

    const blockEl = blockRefs.current[idx];
    if (!blockEl) return;

    if (cameraFollow && viewportRef.current) {
      const viewH = viewportRef.current.clientHeight;
      const blockBottom = (blockEl.offsetTop + blockEl.offsetHeight + 135) * cam.scale;
      if (blockBottom + cam.y > viewH) {
        setCam((prev) => ({
          ...prev,
          y: Math.min(48, viewH - blockBottom),
        }));
      }
    }

    requestAnimationFrame(() => {
      blockEl.querySelectorAll(".sketch-stroke").forEach((p) => p.classList.add("drawn"));
    });

    const lines = Array.from(blockEl.querySelectorAll<HTMLElement>(".ink-line"));
    let rafId = 0;
    let cancelled = false;

    const animateLine = (lineIdx: number) => {
      if (cancelled) return;
      if (lineIdx >= lines.length) {
        if (nibRef.current) nibRef.current.style.opacity = "0";
        setCompletedBlocks((prev) => ({ ...prev, [idx]: true }));
        onStepAnimationDone(idx);
        return;
      }

      const lineEl = lines[lineIdx];
      const textLen = Math.max(12, (lineEl.textContent || "").length);
      const durationMs = Math.min(2200, Math.max(520, textLen * 24)) / speed;
      let elapsed = 0;
      let lastTs: number | null = null;

      const tick = (ts: number) => {
        if (cancelled) return;
        if (isPaused) {
          lastTs = ts;
          rafId = requestAnimationFrame(tick);
          return;
        }
        if (lastTs !== null) {
          elapsed += ts - lastTs;
        }
        lastTs = ts;

        const progress = Math.min(1, elapsed / durationMs);
        lineEl.style.clipPath = `inset(0 ${(1 - progress) * 100}% 0 0)`;

        if (nibRef.current && worldRef.current && lineEl.isConnected) {
          const wRect = worldRef.current.getBoundingClientRect();
          const lRect = lineEl.getBoundingClientRect();
          if (wRect.width > 0) {
            const relX =
              (lRect.left - wRect.left) / cam.scale +
              (lRect.width / cam.scale) * progress;
            const relY =
              (lRect.top - wRect.top) / cam.scale +
              (lRect.height / cam.scale) * 0.45;
            const waveY = Math.sin(progress * Math.PI * 10) * 3;
            nibRef.current.style.opacity = "1";
            nibRef.current.style.left = `${relX - 4}px`;
            nibRef.current.style.top = `${relY - 28 + waveY}px`;
          }
        }

        if (progress < 1) {
          rafId = requestAnimationFrame(tick);
        } else {
          lineEl.classList.add("ink-complete");
          animateLine(lineIdx + 1);
        }
      };

      rafId = requestAnimationFrame(tick);
    };

    animateLine(0);

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renderedCount]);

  const toWorldPoint = (clientX: number, clientY: number): SketchPoint | null => {
    if (!worldRef.current) return null;
    const rect = worldRef.current.getBoundingClientRect();
    return {
      x: (clientX - rect.left) / cam.scale,
      y: (clientY - rect.top) / cam.scale,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest("button") || target.closest("[data-board-interactive]")) return;

    if (sketchMode) {
      const pt = toWorldPoint(e.clientX, e.clientY);
      if (!pt) return;
      drawingRef.current = true;
      setActiveStroke({
        id: `sk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tool: sketchTool,
        color: resolvedSketchColor,
        points: [pt],
      });
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    dragRef.current = {
      active: true,
      startX: e.clientX - cam.x,
      startY: e.clientY - cam.y,
    };
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (sketchMode && drawingRef.current) {
      const pt = toWorldPoint(e.clientX, e.clientY);
      if (!pt) return;
      setActiveStroke((prev) => {
        if (!prev) return prev;
        const last = prev.points[prev.points.length - 1];
        if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 2) {
          return prev;
        }
        return { ...prev, points: [...prev.points, pt] };
      });
      return;
    }

    if (!dragRef.current.active) return;
    setCam((prev) => ({
      ...prev,
      x: e.clientX - dragRef.current.startX,
      y: e.clientY - dragRef.current.startY,
    }));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (sketchMode && drawingRef.current) {
      drawingRef.current = false;
      if (activeStroke && activeStroke.points.length > 0) {
        onAddSketch(activeStroke);
      }
      setActiveStroke(null);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      return;
    }

    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    setIsDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.08 : -0.08;
      setCam((prev) => ({
        ...prev,
        scale: Math.min(1.8, Math.max(0.55, +(prev.scale + delta).toFixed(2))),
      }));
    } else {
      setCam((prev) => ({
        ...prev,
        x: prev.x - e.deltaX,
        y: prev.y - e.deltaY,
      }));
    }
  };

  const adjustZoom = (delta: number) => {
    setCam((prev) => ({
      ...prev,
      scale: Math.min(1.8, Math.max(0.55, +(prev.scale + delta).toFixed(2))),
    }));
  };

  const resetCamera = () => setCam({ x: 56, y: 48, scale: 1.0 });

  const visibleSteps = steps.slice(0, renderedCount);

  return (
    <div
      className={`relative h-full w-full overflow-hidden transition-colors duration-300 ${
        isPaper ? "bg-[#FBF8F3]" : "bg-[#15191E]"
      }`}
    >
      <div
        ref={viewportRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
        className={`${
          isPaper ? "paper-canvas" : "slate-canvas"
        } relative h-full w-full overflow-hidden ${
          sketchMode ? "cursor-crosshair select-none" : "cursor-grab active:cursor-grabbing"
        }`}
      >
        {/* Subtle Drafting Coordinates */}
        <div
          className={`pointer-events-none absolute top-4 left-5 z-10 flex items-center gap-3 font-mono text-[11px] tabular-nums ${
            isPaper ? "text-[#78716C]" : "text-slate-400"
          }`}
        >
          <span>
            Sheet {Math.round(cam.x)}, {Math.round(cam.y)}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Step {String(Math.min(renderedCount, steps.length)).padStart(2, "0")} /{" "}
            {String(steps.length).padStart(2, "0")}
          </span>
          {sketchMode && (
            <>
              <span aria-hidden="true">·</span>
              <span className={isPaper ? "font-semibold text-[#1D4ED8]" : "font-semibold text-[#60A5FA]"}>
                Sketching on
              </span>
            </>
          )}
        </div>

        {/* Live Listening Transcript Strip */}
        {isListening && (
          <div className="absolute top-12 left-1/2 z-20 flex max-w-[90%] -translate-x-1/2 items-center gap-2.5 rounded-full border border-[#D9482B] bg-white px-4 py-2 shadow-lg">
            <span className="h-2.5 w-2.5 shrink-0 animate-ping rounded-full bg-[#D9482B]" />
            <span className="truncate text-xs font-medium text-[#1C1917]">
              {liveTranscript || "Listening... go ahead, speak naturally"}
            </span>
          </div>
        )}

        {/* Empty State */}
        {visibleSteps.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-8 text-center">
            <p
              className={`font-hand text-4xl font-bold ${
                isPaper ? "text-[#1D4ED8]" : "text-[#60A5FA]"
              }`}
            >
              Fresh sheet ready
            </p>
            <p
              className={`mt-2 max-w-md text-sm ${
                isPaper ? "text-[#6B645C]" : "text-slate-400"
              }`}
            >
              Tap Write below to start sketching your notes, or talk to Lumen to work through any idea together.
            </p>
          </div>
        )}

        {/* Infinite Canvas World */}
        <div
          ref={worldRef}
          className={`absolute top-0 left-0 w-[760px] origin-top-left will-change-transform ${
            isDragging ? "" : "transition-transform duration-300 ease-out"
          }`}
          style={{
            transform: `translate(${cam.x}px, ${cam.y}px) scale(${cam.scale})`,
          }}
        >
          {/* Fountain Pen / Stylus Nib */}
          <div
            ref={nibRef}
            className="pointer-events-none absolute z-30 opacity-0 transition-opacity duration-150"
            style={{ left: 0, top: 0 }}
          >
            <svg width="32" height="32" viewBox="0 0 36 36" fill="none">
              <path
                d="M4 32L11.5 29.5L31 10C32.4 8.6 32.4 6.4 31 5C29.6 3.6 27.4 3.6 26 5L6.5 24.5L4 32Z"
                fill={isPaper ? "#1C1917" : "#F8FAFC"}
                stroke={isPaper ? "#1D4ED8" : "#60A5FA"}
                strokeWidth="2"
                strokeLinejoin="round"
              />
              <circle cx="4" cy="32" r="2.8" fill="#D9482B" />
            </svg>
          </div>

          {/* Student Freehand Sketch & Highlight SVG Layer (Locked to World Coordinates) */}
          {(sketches.length > 0 || activeStroke) && (
            <svg
              className="pointer-events-none absolute inset-0 z-25 h-full w-full overflow-visible"
              aria-hidden="true"
            >
              {sketches.map((stroke) => (
                <path
                  key={stroke.id}
                  d={pointsToSmoothPath(stroke.points)}
                  fill="none"
                  stroke={stroke.color}
                  strokeWidth={stroke.tool === "highlighter" ? 18 : 3.2}
                  strokeOpacity={stroke.tool === "highlighter" ? 0.34 : 0.92}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={
                    stroke.tool === "highlighter"
                      ? { mixBlendMode: isPaper ? "multiply" : "screen" }
                      : undefined
                  }
                />
              ))}
              {activeStroke && (
                <path
                  d={pointsToSmoothPath(activeStroke.points)}
                  fill="none"
                  stroke={activeStroke.color}
                  strokeWidth={activeStroke.tool === "highlighter" ? 18 : 3.2}
                  strokeOpacity={activeStroke.tool === "highlighter" ? 0.34 : 0.92}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={
                    activeStroke.tool === "highlighter"
                      ? { mixBlendMode: isPaper ? "multiply" : "screen" }
                      : undefined
                  }
                />
              )}
            </svg>
          )}

          <div className={`space-y-8 pb-80 ${sketchMode ? "select-none" : ""}`}>
            {visibleSteps.map((step, idx) => {
              const isDone = Boolean(completedBlocks[idx]);
              return (
                <div
                  key={`${idx}-${step.type}`}
                  ref={(el) => {
                    blockRefs.current[idx] = el;
                  }}
                  className="group relative"
                >
                  <div
                    data-board-interactive="true"
                    className="absolute -top-2 right-0 z-20 flex items-center gap-1.5 opacity-95 transition-opacity duration-200 lg:opacity-0 lg:group-hover:opacity-100"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onAskAboutBlock(
                          `Can you explain this part more simply with an everyday analogy: "${getStepSummary(step)}"`
                        )
                      }
                      className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium shadow-sm transition-all duration-150 ease-out active:scale-[0.96] cursor-pointer ${
                        isPaper
                          ? "border-[#E3DDD1] bg-white/95 text-[#1D4ED8] hover:border-[#1D4ED8] hover:bg-[#EFF6FF]"
                          : "border-slate-700 bg-[#1E242B]/95 text-[#60A5FA] hover:border-[#60A5FA] hover:bg-[#262E38]"
                      }`}
                    >
                      <MessageSquarePlus className="h-3.5 w-3.5" />
                      <span>Explain simpler</span>
                    </button>
                    {step.type !== "question" && (
                      <button
                        type="button"
                        onClick={() =>
                          onAskAboutBlock(
                            `Give me an interactive practice question on the board testing: "${getStepSummary(step)}"`
                          )
                        }
                        className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium shadow-sm transition-all duration-150 ease-out active:scale-[0.96] cursor-pointer ${
                          isPaper
                            ? "border-[#E3DDD1] bg-white/95 text-[#D9482B] hover:border-[#D9482B] hover:bg-rose-50"
                            : "border-slate-700 bg-[#1E242B]/95 text-amber-300 hover:border-amber-400 hover:bg-[#262E38]"
                        }`}
                      >
                        <HelpCircle className="h-3.5 w-3.5" />
                        <span>Quiz me</span>
                      </button>
                    )}
                  </div>

                  {renderBoardBlock(step, idx, isDone, isPaper, {
                    selectedOption: boardAnswers[idx],
                    hintOpen: Boolean(openHints[idx]),
                    onSelectOption: (optIdx) => {
                      if (onSelectBoardAnswer) {
                        onSelectBoardAnswer(idx, optIdx);
                      } else {
                        setInternalBoardAnswers((prev) => ({ ...prev, [idx]: optIdx }));
                      }
                    },
                    onToggleHint: () =>
                      setOpenHints((prev) => ({ ...prev, [idx]: !prev[idx] })),
                    onWalkThrough: (summary) => onAskAboutBlock(summary),
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Floating Sketch Mode Sub-Toolbar */}
      <AnimatePresence>
        {sketchMode && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.97 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="pointer-events-none fixed bottom-20 left-0 right-0 z-25 flex justify-center px-3 lg:absolute"
          >
            <div
              className={`pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border px-2.5 py-1.5 backdrop-blur-xl ${
                isPaper
                  ? "border-[#E3DDD1] bg-white/95 shadow-[0_10px_28px_-6px_rgba(28,25,23,0.16)]"
                  : "border-slate-700 bg-[#1B2128]/95 shadow-[0_12px_30px_-6px_rgba(0,0,0,0.55)]"
              }`}
            >
              {/* Pen vs Highlighter */}
              <div
                className={`flex items-center gap-0.5 rounded-xl p-0.5 ${
                  isPaper ? "bg-[#F3EDE3]" : "bg-[#12161B]"
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSketchTool("pen");
                    if (sketchColorId === "amber") setSketchColorId("cobalt");
                  }}
                  className={`flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-all duration-150 active:scale-[0.95] cursor-pointer ${
                    sketchTool === "pen"
                      ? isPaper
                        ? "bg-white text-[#1D4ED8] shadow-xs"
                        : "bg-[#262E38] text-[#60A5FA] shadow-xs"
                      : isPaper
                        ? "text-[#57534E] hover:text-[#1C1917]"
                        : "text-slate-300 hover:text-white"
                  }`}
                >
                  <PenLine className="h-3.5 w-3.5" />
                  <span>Pen</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSketchTool("highlighter");
                    setSketchColorId("amber");
                  }}
                  className={`flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-all duration-150 active:scale-[0.95] cursor-pointer ${
                    sketchTool === "highlighter"
                      ? isPaper
                        ? "bg-white text-[#B45309] shadow-xs"
                        : "bg-[#262E38] text-amber-300 shadow-xs"
                      : isPaper
                        ? "text-[#57534E] hover:text-[#1C1917]"
                        : "text-slate-300 hover:text-white"
                  }`}
                >
                  <Highlighter className="h-3.5 w-3.5" />
                  <span>Highlight</span>
                </button>
              </div>

              <div className={`mx-0.5 h-4 w-px ${isPaper ? "bg-[#DDD5C7]" : "bg-slate-700"}`} />

              {/* Color Swatches */}
              <div className="flex items-center gap-1.5 px-1">
                {SKETCH_COLORS.map((c) => {
                  const swatchHex = isPaper ? c.hex : c.nightHex;
                  const active = sketchColorId === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      title={c.label}
                      onClick={() => setSketchColorId(c.id)}
                      className={`h-5 w-5 rounded-full border transition-all duration-150 active:scale-[0.9] cursor-pointer ${
                        active
                          ? isPaper
                            ? "scale-110 border-[#1C1917] ring-2 ring-[#1D4ED8]/30"
                            : "scale-110 border-white ring-2 ring-[#60A5FA]/40"
                          : "border-black/15 hover:scale-105"
                      }`}
                      style={{ backgroundColor: swatchHex }}
                    />
                  );
                })}
              </div>

              <div className={`mx-0.5 h-4 w-px ${isPaper ? "bg-[#DDD5C7]" : "bg-slate-700"}`} />

              {/* Undo + Clear Ink + Done */}
              <button
                type="button"
                disabled={sketches.length === 0}
                onClick={onUndoSketch}
                title="Undo last stroke"
                className={`flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium transition-all duration-150 active:scale-[0.95] ${
                  sketches.length === 0
                    ? "opacity-40 cursor-default"
                    : isPaper
                      ? "text-[#57534E] hover:bg-[#F3EDE3] hover:text-[#1C1917] cursor-pointer"
                      : "text-slate-300 hover:bg-[#262E38] hover:text-white cursor-pointer"
                }`}
              >
                <Undo2 className="h-3.5 w-3.5" />
                <span>Undo</span>
              </button>

              <button
                type="button"
                disabled={sketches.length === 0}
                onClick={onClearSketches}
                title="Clear your drawings & highlights"
                className={`flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium transition-all duration-150 active:scale-[0.95] ${
                  sketches.length === 0
                    ? "opacity-40 cursor-default"
                    : isPaper
                      ? "text-[#57534E] hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                      : "text-slate-300 hover:bg-rose-950/50 hover:text-rose-300 cursor-pointer"
                }`}
              >
                <Eraser className="h-3.5 w-3.5" />
                <span>Erase Ink</span>
              </button>

              <button
                type="button"
                onClick={() => setSketchMode(false)}
                className="flex h-7 items-center gap-1 rounded-lg bg-[#1D4ED8] px-2.5 text-xs font-semibold text-white transition-all duration-150 hover:bg-[#1E40AF] active:scale-[0.95] cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Done</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Bottom Studio Control Dock */}
      <div className="pointer-events-none fixed bottom-4 left-0 right-0 z-20 flex justify-center px-3 lg:absolute">
        <div
          className={`pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-2xl border p-1.5 backdrop-blur-xl transition-all duration-300 ${
            isPaper
              ? "border-[#E3DDD1] bg-white/94 shadow-[0_14px_40px_-10px_rgba(28,25,23,0.18)]"
              : "border-slate-700/90 bg-[#1B2128]/94 shadow-[0_16px_42px_-10px_rgba(0,0,0,0.6)]"
          }`}
        >
          {/* Talk CTA */}
          <button
            type="button"
            onClick={onToggleTalk}
            title={isListening ? "Stop listening" : "Talk to Lumen"}
            className={`flex h-9 shrink-0 items-center gap-2 rounded-xl px-4 text-xs font-semibold whitespace-nowrap transition-all duration-150 ease-out active:scale-[0.95] cursor-pointer ${
              isListening
                ? "listening-active bg-[#D9482B] text-white shadow-sm"
                : "bg-[#1D4ED8] text-white shadow-xs hover:bg-[#1E40AF]"
            }`}
          >
            <Mic className="h-4 w-4 shrink-0" />
            <span>{isListening ? "Listening" : "Talk"}</span>
            <span className="inline-flex h-3.5 items-center gap-0.5">
              <span className="wave-bar" />
              <span className="wave-bar" />
              <span className="wave-bar" />
              <span className="wave-bar" />
            </span>
          </button>

          {/* Sketch / Highlight Toggle */}
          <button
            type="button"
            onClick={() => setSketchMode((m) => !m)}
            title={sketchMode ? "Exit Sketch mode (back to pan)" : "Draw or highlight on diagrams & notes"}
            className={`flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold whitespace-nowrap transition-all duration-150 ease-out active:scale-[0.95] cursor-pointer ${
              sketchMode
                ? "border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8] shadow-xs ring-1 ring-[#1D4ED8]/20"
                : isPaper
                  ? "border-[#E3DDD1] bg-[#FBF8F3] text-[#1C1917] hover:border-[#1D4ED8]/45 hover:bg-[#EFF6FF] hover:text-[#1D4ED8]"
                  : "border-slate-700 bg-[#15191E] text-slate-200 hover:border-[#60A5FA]/50 hover:bg-[#262E38] hover:text-[#60A5FA]"
            }`}
          >
            <PenLine
              className={`h-3.5 w-3.5 ${
                sketchMode
                  ? "text-[#1D4ED8]"
                  : isPaper
                    ? "text-[#1D4ED8]"
                    : "text-[#60A5FA]"
              }`}
            />
            <span>Sketch</span>
          </button>

          {/* Playback Segmented Group: Write/Pause · Next · All · Restart */}
          <div
            className={`flex items-center gap-0.5 rounded-xl p-0.5 ${
              isPaper ? "bg-[#F3EDE3]" : "bg-[#12161B]"
            }`}
          >
            <button
              type="button"
              onClick={onToggleWritePause}
              title={isWriting && !isPaused ? "Pause writing" : "Write on board"}
              className={`flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition-all duration-150 ease-out active:scale-[0.95] cursor-pointer ${
                isWriting && !isPaused
                  ? isPaper
                    ? "bg-white text-[#1D4ED8] shadow-xs ring-1 ring-[#1D4ED8]/15"
                    : "bg-[#262E38] text-[#60A5FA] shadow-xs ring-1 ring-[#60A5FA]/20"
                  : isPaper
                    ? "text-[#1C1917] hover:bg-white/90 hover:text-[#1D4ED8]"
                    : "text-slate-100 hover:bg-[#262E38] hover:text-[#60A5FA]"
              }`}
            >
              {isWriting && !isPaused ? (
                <>
                  <Pause
                    className={`h-3.5 w-3.5 ${
                      isPaper ? "text-[#1D4ED8]" : "text-[#60A5FA]"
                    }`}
                  />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play
                    className={`h-3.5 w-3.5 ${
                      isPaper ? "text-[#1D4ED8]" : "text-[#60A5FA]"
                    }`}
                  />
                  <span>Write</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={renderedCount >= steps.length}
              onClick={onNextStep}
              title="Write next section"
              className={`flex h-8 shrink-0 items-center gap-1 rounded-lg px-2.5 text-xs font-medium whitespace-nowrap transition-all duration-150 ease-out active:scale-[0.95] ${
                renderedCount >= steps.length
                  ? isPaper
                    ? "text-[#A89F91] opacity-55 cursor-default"
                    : "text-slate-500 opacity-50 cursor-default"
                  : isPaper
                    ? "text-[#1C1917] hover:bg-white/90 hover:text-[#1D4ED8] cursor-pointer"
                    : "text-slate-200 hover:bg-[#262E38] hover:text-white cursor-pointer"
              }`}
            >
              <span>Next</span>
              <SkipForward className="h-3.5 w-3.5 opacity-80" />
            </button>

            <button
              type="button"
              disabled={renderedCount >= steps.length}
              onClick={onRevealAll}
              title="Show entire sheet immediately"
              className={`flex h-8 shrink-0 items-center gap-1 rounded-lg px-2.5 text-xs font-medium whitespace-nowrap transition-all duration-150 ease-out active:scale-[0.95] ${
                renderedCount >= steps.length
                  ? isPaper
                    ? "text-[#A89F91] opacity-55 cursor-default"
                    : "text-slate-500 opacity-50 cursor-default"
                  : isPaper
                    ? "text-[#1C1917] hover:bg-white/90 hover:text-[#1D4ED8] cursor-pointer"
                    : "text-slate-200 hover:bg-[#262E38] hover:text-white cursor-pointer"
              }`}
            >
              <span>All</span>
              <ChevronsRight className="h-3.5 w-3.5 opacity-80" />
            </button>

            <button
              type="button"
              disabled={steps.length === 0}
              onClick={onReplay}
              title="Restart sheet from beginning"
              className={`flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium whitespace-nowrap transition-all duration-150 ease-out active:scale-[0.95] ${
                steps.length === 0
                  ? "opacity-45 cursor-default"
                  : isPaper
                    ? "text-[#57534E] hover:bg-white/90 hover:text-[#1D4ED8] cursor-pointer"
                    : "text-slate-300 hover:bg-[#262E38] hover:text-white cursor-pointer"
              }`}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Restart</span>
            </button>
          </div>

          {/* Speed & Audio Group: Speed · On/Off · Follow */}
          <div
            className={`flex items-center gap-0.5 rounded-xl p-0.5 ${
              isPaper ? "bg-[#F3EDE3]" : "bg-[#12161B]"
            }`}
          >
            <button
              type="button"
              onClick={onCycleSpeed}
              title="Cycle writing & voice speed (1.0x / 1.25x / 1.5x)"
              className={`flex h-8 shrink-0 items-center justify-center rounded-lg px-2.5 font-mono text-xs font-semibold tabular-nums transition-all duration-150 ease-out active:scale-[0.95] cursor-pointer ${
                isPaper
                  ? "text-[#1D4ED8] hover:bg-white/90"
                  : "text-[#60A5FA] hover:bg-[#262E38]"
              }`}
            >
              {speed.toFixed(2).replace(".00", ".0")}x
            </button>

            <button
              type="button"
              onClick={onToggleVoice}
              title={voiceEnabled ? "Voice On — click to mute" : "Voice Off — click to unmute"}
              className={`flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold whitespace-nowrap transition-all duration-150 ease-out active:scale-[0.95] cursor-pointer ${
                voiceEnabled
                  ? isPaper
                    ? "bg-white text-[#1D4ED8] shadow-xs"
                    : "bg-[#262E38] text-[#60A5FA] shadow-xs"
                  : isPaper
                    ? "text-[#78716C] hover:bg-white/80 hover:text-[#1C1917]"
                    : "text-slate-400 hover:bg-[#262E38]/80 hover:text-slate-200"
              }`}
            >
              {voiceEnabled ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
              <span>{voiceEnabled ? "On" : "Off"}</span>
            </button>

            <button
              type="button"
              onClick={onToggleCameraFollow}
              title={cameraFollow ? "Auto-follow camera active" : "Free pan mode"}
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-all duration-150 ease-out active:scale-[0.95] cursor-pointer ${
                cameraFollow
                  ? isPaper
                    ? "bg-white text-[#1D4ED8] shadow-xs"
                    : "bg-[#262E38] text-[#60A5FA] shadow-xs"
                  : isPaper
                    ? "text-[#78716C] hover:bg-white/80 hover:text-[#1C1917]"
                    : "text-slate-400 hover:bg-[#262E38]/80 hover:text-slate-200"
              }`}
            >
              <Crosshair className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Night / Paper Toggle + Unified Zoom Stepper */}
          <div
            className={`flex items-center gap-0.5 rounded-xl p-0.5 ${
              isPaper ? "bg-[#F3EDE3]" : "bg-[#12161B]"
            }`}
          >
            <button
              type="button"
              onClick={() => setSurface((s) => (s === "paper" ? "slate" : "paper"))}
              title={isPaper ? "Switch to dark night board" : "Switch to warm paper"}
              className={`flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium whitespace-nowrap transition-all duration-150 ease-out active:scale-[0.95] cursor-pointer ${
                isPaper
                  ? "text-[#57534E] hover:bg-white/90 hover:text-[#1C1917]"
                  : "bg-[#262E38] text-amber-300 shadow-xs hover:text-amber-200"
              }`}
            >
              {isPaper ? (
                <>
                  <Moon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Night</span>
                </>
              ) : (
                <>
                  <Sun className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Paper</span>
                </>
              )}
            </button>

            <div className={`mx-0.5 h-4 w-px ${isPaper ? "bg-[#DDD5C7]" : "bg-slate-700"}`} />

            <button
              type="button"
              onClick={() => adjustZoom(-0.15)}
              title="Zoom out"
              className={`flex h-8 w-7 shrink-0 items-center justify-center rounded-lg transition-all duration-150 ease-out active:scale-[0.9] cursor-pointer ${
                isPaper
                  ? "text-[#57534E] hover:bg-white/90 hover:text-[#1C1917]"
                  : "text-slate-300 hover:bg-[#262E38] hover:text-white"
              }`}
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={resetCamera}
              title="Reset zoom & position"
              className={`flex h-8 shrink-0 items-center justify-center rounded-lg px-1.5 font-mono text-[11px] font-medium tabular-nums transition-all duration-150 ease-out active:scale-[0.95] cursor-pointer ${
                isPaper
                  ? "text-[#57534E] hover:bg-white/90 hover:text-[#1D4ED8]"
                  : "text-slate-300 hover:bg-[#262E38] hover:text-white"
              }`}
            >
              {Math.round(cam.scale * 100)}%
            </button>
            <button
              type="button"
              onClick={() => adjustZoom(0.15)}
              title="Zoom in"
              className={`flex h-8 w-7 shrink-0 items-center justify-center rounded-lg transition-all duration-150 ease-out active:scale-[0.9] cursor-pointer ${
                isPaper
                  ? "text-[#57534E] hover:bg-white/90 hover:text-[#1C1917]"
                  : "text-slate-300 hover:bg-[#262E38] hover:text-white"
              }`}
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Export PDF + Delete / Clear Sheet */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onExportPdf}
              title="Export whiteboard lesson as printable PDF"
              className={`flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold whitespace-nowrap transition-all duration-150 ease-out active:scale-[0.95] cursor-pointer ${
                isPaper
                  ? "border-[#E3DDD1] bg-[#FBF8F3] text-[#1C1917] hover:border-[#1D4ED8]/45 hover:bg-[#EFF6FF] hover:text-[#1D4ED8]"
                  : "border-slate-700 bg-[#15191E] text-slate-200 hover:border-[#60A5FA]/50 hover:bg-[#262E38] hover:text-[#60A5FA]"
              }`}
            >
              <FileDown
                className={`h-3.5 w-3.5 ${
                  isPaper ? "text-[#1D4ED8]" : "text-[#60A5FA]"
                }`}
              />
              <span>PDF</span>
            </button>

            <button
              type="button"
              disabled={renderedCount === 0}
              onClick={onClearBoard}
              title="Clear whiteboard sheet"
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-all duration-150 ease-out active:scale-[0.95] ${
                renderedCount === 0
                  ? isPaper
                    ? "border-[#E3DDD1]/70 bg-[#FBF8F3]/60 text-[#A89F91] opacity-55 cursor-default"
                    : "border-slate-800 bg-[#15191E]/60 text-slate-600 opacity-50 cursor-default"
                  : isPaper
                    ? "border-[#E3DDD1] bg-[#FBF8F3] text-[#78716C] hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                    : "border-slate-700 bg-[#15191E] text-slate-400 hover:border-rose-500/40 hover:bg-rose-950/50 hover:text-rose-300 cursor-pointer"
              }`}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// INK & SKETCH BLOCK RENDERERS (Paper & Slate Dual Surface)
// ============================================================================
interface QuestionInteractionCtx {
  selectedOption?: number;
  hintOpen: boolean;
  onSelectOption: (optIdx: number) => void;
  onToggleHint: () => void;
  onWalkThrough: (summary: string) => void;
}

function renderBoardBlock(
  step: BoardStep,
  idx: number,
  isDone: boolean,
  isPaper: boolean,
  qCtx: QuestionInteractionCtx
) {
  const tilts = [-0.32, 0.18, -0.15, 0.25, -0.1];
  const tilt = tilts[idx % tilts.length];
  const inkCls = isDone ? "ink-line ink-complete" : "ink-line";

  const inkPrimary = isPaper ? "text-[#1C1917]" : "text-slate-100";
  const inkAccent = isPaper ? "text-[#1D4ED8]" : "text-[#60A5FA]";
  const inkMuted = isPaper ? "text-[#6B645C]" : "text-slate-400";
  const strokeAccent = isPaper ? "#1D4ED8" : "#60A5FA";
  const strokeWarm = isPaper ? "#D9482B" : "#F5B74C";

  if (step.type === "heading") {
    return (
      <div>
        {step.tag && (
          <div className={`mb-1 text-xs font-medium ${inkMuted}`}>{step.tag}</div>
        )}
        <div style={{ transform: `rotate(${tilt}deg)` }} className="inline-block max-w-full">
          <h2 className={`${inkCls} hw-heading pr-4 text-4xl sm:text-[44px] ${inkAccent}`}>
            {step.text}
          </h2>
          <svg
            className="mt-1 h-3.5 w-full overflow-visible"
            viewBox="0 0 420 14"
            preserveAspectRatio="none"
          >
            <path
              className={`sketch-stroke ${isDone ? "drawn" : ""}`}
              d="M2 8 Q 110 2, 215 8 T 418 6"
              fill="none"
              stroke={strokeWarm}
              strokeWidth="3"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </div>
    );
  }

  if (step.type === "bullet") {
    return (
      <div className="space-y-3 pl-1">
        {(step.items || []).map((item, i) => (
          <div
            key={i}
            className="flex items-start gap-3"
            style={{ transform: `rotate(${i % 2 === 0 ? -0.18 : 0.18}deg)` }}
          >
            <svg
              className={`mt-2.5 h-4 w-4 shrink-0 ${inkAccent}`}
              viewBox="0 0 20 20"
              fill="none"
            >
              <path
                d="M3 10 Q 9 8, 16 10"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              <circle cx="16.5" cy="10" r="1.8" fill="currentColor" />
            </svg>
            <p className={`${inkCls} hw-body flex-1 text-2xl sm:text-[27px] ${inkPrimary}`}>
              {item}
            </p>
          </div>
        ))}
      </div>
    );
  }

  if (step.type === "formula") {
    return (
      <div
        className={`relative rounded-2xl p-5 sm:p-6 ${
          isPaper ? "bg-white/90" : "bg-[#1E242B]/90"
        }`}
        style={{ transform: `rotate(${tilt}deg)` }}
      >
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full"
          viewBox="0 0 600 140"
          preserveAspectRatio="none"
        >
          <path
            className={`sketch-stroke ${isDone ? "drawn" : ""}`}
            d="M8 6 Q 300 2, 592 7 Q 597 70, 591 133 Q 300 138, 7 132 Q 3 70, 8 6 Z"
            fill="none"
            stroke={strokeAccent}
            strokeWidth="2.1"
            strokeLinecap="round"
          />
        </svg>
        <div className={`mb-1.5 text-xs font-semibold ${inkAccent}`}>
          {step.label || "Key Rule"}
        </div>
        <div className={`${inkCls} hw-kalam text-xl font-bold sm:text-2xl ${inkAccent}`}>
          {step.equation}
        </div>
        {step.keyNote && (
          <div className={`${inkCls} hw-body mt-1.5 text-xl ${inkMuted}`}>
            {step.keyNote}
          </div>
        )}
      </div>
    );
  }

  if (step.type === "worked-example") {
    return (
      <div
        className={`relative rounded-2xl border p-5 sm:p-6 ${
          isPaper
            ? "border-[#D9482B]/35 bg-[#FFFDF9]"
            : "border-amber-400/35 bg-[#1E242B]/95"
        }`}
        style={{ transform: `rotate(${tilt * 0.65}deg)` }}
      >
        <div
          className={`mb-2 text-xs font-semibold ${
            isPaper ? "text-[#D9482B]" : "text-amber-300"
          }`}
        >
          Worked Example · {step.title}
        </div>
        <p className={`${inkCls} hw-body mb-3 text-xl sm:text-2xl ${inkPrimary}`}>
          Given: {step.given}
        </p>
        <div className="space-y-1.5 pl-2">
          {(step.steps || []).map((st, sIdx) => (
            <div key={sIdx} className="flex items-start gap-2.5">
              <span
                className={`mt-1.5 font-mono text-xs tabular-nums ${
                  isPaper ? "text-[#D9482B]" : "text-amber-300"
                }`}
              >
                {sIdx + 1}.
              </span>
              <span className={`${inkCls} hw-kalam text-lg ${inkPrimary}`}>{st}</span>
            </div>
          ))}
        </div>
        <div
          className={`mt-3 border-t pt-2.5 ${
            isPaper ? "border-[#E3DDD1]" : "border-slate-700"
          }`}
        >
          <span
            className={`${inkCls} hw-heading text-2xl ${
              isPaper ? "text-[#D9482B]" : "text-amber-300"
            }`}
          >
            Answer: {step.answer}
          </span>
        </div>
      </div>
    );
  }

  if (step.type === "diagram") {
    const nodes = step.nodes || [];
    return (
      <div
        className={`relative rounded-2xl border p-5 sm:p-6 ${
          isPaper
            ? "border-[#E3DDD1] bg-white/95"
            : "border-slate-700 bg-[#1E242B]/95"
        }`}
        style={{ transform: `rotate(${tilt * 0.45}deg)` }}
      >
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className={`${inkCls} hw-heading text-2xl sm:text-3xl ${inkAccent}`}>
            {step.title}
          </h3>
          {step.caption && <span className={`text-xs ${inkMuted}`}>{step.caption}</span>}
        </div>

        {step.kind === "graph" && step.curvePoints && (
          <GraphSketch curve={step.curvePoints} isDone={isDone} isPaper={isPaper} />
        )}

        {step.kind === "mindmap" && nodes.length > 0 && (
          <div className="pt-2">
            <div className="flex flex-col items-center gap-4">
              {/* Central Hub */}
              <div
                className={`rounded-2xl border-2 px-5 py-2.5 text-center shadow-xs ${
                  isPaper
                    ? "border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]"
                    : "border-[#60A5FA] bg-[#15191E] text-[#60A5FA]"
                }`}
              >
                <div className={`${inkCls} hw-heading text-2xl`}>{step.title}</div>
              </div>

              {/* Branch Connector Lines */}
              <svg className={`h-6 w-full max-w-md ${inkAccent}`} viewBox="0 0 360 28" fill="none">
                <path
                  className={`sketch-stroke ${isDone ? "drawn" : ""}`}
                  d="M180 0 V14 M45 14 H315 M45 14 V28 M180 14 V28 M315 14 V28"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>

              {/* Radiating Concept Nodes */}
              <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
                {nodes.map((node, nIdx) => (
                  <div
                    key={nIdx}
                    className={`rounded-xl border p-3.5 ${
                      isPaper
                        ? "border-[#1D4ED8]/25 bg-[#FBF8F3]"
                        : "border-[#60A5FA]/30 bg-[#15191E]"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: strokeWarm }}
                      />
                      <span className={`${inkCls} hw-heading text-xl ${inkAccent}`}>
                        {node.label}
                      </span>
                    </div>
                    {node.detail && (
                      <div className={`${inkCls} hw-body mt-0.5 pl-4 text-lg ${inkPrimary}`}>
                        {node.detail}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {step.kind === "timeline" && nodes.length > 0 && (
          <div className="relative space-y-3 pl-6 pt-1">
            <div
              className={`absolute top-3 bottom-3 left-2.5 w-0.5 ${
                isPaper ? "bg-[#1D4ED8]/30" : "bg-[#60A5FA]/35"
              }`}
            />
            {nodes.map((node, nIdx) => (
              <div key={nIdx} className="relative flex items-start gap-3">
                <span
                  className={`absolute -left-[21px] top-2.5 flex h-5 w-5 items-center justify-center rounded-full border font-mono text-[10px] font-bold ${
                    isPaper
                      ? "border-[#1D4ED8] bg-white text-[#1D4ED8]"
                      : "border-[#60A5FA] bg-[#15191E] text-[#60A5FA]"
                  }`}
                >
                  {nIdx + 1}
                </span>
                <div
                  className={`flex-1 rounded-xl border p-3 ${
                    isPaper
                      ? "border-[#E3DDD1] bg-[#FBF8F3]"
                      : "border-slate-700 bg-[#15191E]"
                  }`}
                >
                  <div className={`${inkCls} hw-heading text-xl ${inkAccent}`}>
                    {node.label}
                  </div>
                  {node.detail && (
                    <div className={`${inkCls} hw-body text-lg ${inkPrimary}`}>
                      {node.detail}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {(step.kind === "flow" || !step.kind) && nodes.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 pt-1">
            {nodes.map((node, nIdx) => (
              <React.Fragment key={nIdx}>
                <div
                  className={`min-w-[135px] flex-1 rounded-xl border p-3.5 ${
                    isPaper
                      ? "border-[#1D4ED8]/30 bg-[#FBF8F3]"
                      : "border-[#60A5FA]/35 bg-[#15191E]"
                  }`}
                >
                  <div className={`${inkCls} hw-heading text-xl ${inkAccent}`}>
                    {node.label}
                  </div>
                  {node.detail && (
                    <div className={`${inkCls} hw-body mt-0.5 text-lg ${inkPrimary}`}>
                      {node.detail}
                    </div>
                  )}
                </div>
                {nIdx < nodes.length - 1 && (
                  <svg className={`h-5 w-6 shrink-0 ${inkAccent}`} viewBox="0 0 28 20" fill="none">
                    <path
                      className={`sketch-stroke ${isDone ? "drawn" : ""}`}
                      d="M2 10 Q 12 7, 23 10 M 18 5 L 24 10 L 18 15"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
              </React.Fragment>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (step.type === "question") {
    const selected = qCtx.selectedOption;
    const isAnswered = selected !== undefined;
    const isCorrect = isAnswered && selected === step.correctIndex;

    return (
      <div
        data-board-interactive="true"
        className={`relative rounded-2xl border p-5 sm:p-6 transition-colors ${
          isPaper
            ? "border-[#1D4ED8]/35 bg-white shadow-xs"
            : "border-[#60A5FA]/40 bg-[#1E242B]"
        }`}
        style={{ transform: `rotate(${tilt * 0.4}deg)` }}
      >
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className={`flex items-center gap-1.5 text-xs font-semibold ${inkAccent}`}>
            <HelpCircle className="h-3.5 w-3.5" />
            <span>Teacher Check-In</span>
            {step.sourceRef && (
              <>
                <span aria-hidden="true">·</span>
                <span className={inkMuted}>From {step.sourceRef}</span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {step.hint && !isAnswered && (
              <button
                type="button"
                onClick={qCtx.onToggleHint}
                className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                  isPaper
                    ? "border-[#E3DDD1] bg-[#FBF8F3] text-[#B45309] hover:border-amber-400"
                    : "border-slate-700 bg-[#15191E] text-amber-300"
                }`}
              >
                <Lightbulb className="h-3 w-3" />
                <span>{qCtx.hintOpen ? "Hide Hint" : "Need a Hint?"}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                qCtx.onWalkThrough(
                  `I don't understand this question, can you explain what it's asking in a simpler way? "${step.prompt}"`
                )
              }
              className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                isPaper
                  ? "border-[#1D4ED8]/25 bg-[#EFF6FF]/75 text-[#1D4ED8] hover:border-[#1D4ED8]/50 hover:bg-[#EFF6FF]"
                  : "border-[#60A5FA]/35 bg-[#15191E] text-[#60A5FA] hover:border-[#60A5FA]"
              }`}
            >
              <MessageSquarePlus className="h-3 w-3" />
              <span>Explain question</span>
            </button>
          </div>
        </div>

        <p className={`${inkCls} hw-body mb-4 text-2xl sm:text-[26px] ${inkPrimary}`}>
          {step.prompt}
        </p>

        {qCtx.hintOpen && step.hint && !isAnswered && (
          <div
            className={`mb-4 rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${
              isPaper
                ? "border-amber-300 bg-amber-50 text-amber-900"
                : "border-amber-500/40 bg-amber-950/40 text-amber-200"
            }`}
          >
            Hint: {step.hint}
          </div>
        )}

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {(step.options || []).map((opt, oIdx) => {
            const isThisSelected = selected === oIdx;
            const isRightOpt = oIdx === step.correctIndex;

            let btnStyle = isPaper
              ? "border-[#E3DDD1] bg-[#FBF8F3] text-[#1C1917] hover:border-[#1D4ED8]/60 hover:bg-[#EFF6FF]/60"
              : "border-slate-700 bg-[#15191E] text-slate-200 hover:border-[#60A5FA]";

            if (isAnswered) {
              if (isRightOpt) {
                btnStyle = isPaper
                  ? "border-emerald-500 bg-emerald-50 text-emerald-900"
                  : "border-emerald-500/70 bg-emerald-950/60 text-emerald-200";
              } else if (isThisSelected) {
                btnStyle = isPaper
                  ? "border-[#D9482B] bg-rose-50 text-[#9A3412]"
                  : "border-rose-500/70 bg-rose-950/60 text-rose-200";
              } else {
                btnStyle = isPaper
                  ? "border-[#E3DDD1]/60 bg-[#FBF8F3]/60 text-[#78716C]"
                  : "border-slate-800 bg-[#15191E]/60 text-slate-500";
              }
            }

            return (
              <button
                key={oIdx}
                type="button"
                onClick={() => qCtx.onSelectOption(oIdx)}
                className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-sm transition cursor-pointer ${btnStyle}`}
              >
                <span className="mt-0.5 font-mono text-xs font-semibold opacity-75">
                  {String.fromCharCode(65 + oIdx)}.
                </span>
                <span className="flex-1 leading-snug">{opt}</span>
                {isAnswered && isRightOpt && (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                )}
                {isAnswered && isThisSelected && !isRightOpt && (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#D9482B]" />
                )}
              </button>
            );
          })}
        </div>

        {isAnswered && (
          <div
            className={`mt-4 flex flex-col gap-2.5 rounded-xl border p-3.5 sm:flex-row sm:items-center sm:justify-between ${
              isCorrect
                ? isPaper
                  ? "border-emerald-300 bg-emerald-50/70 text-emerald-950"
                  : "border-emerald-500/40 bg-emerald-950/40 text-emerald-100"
                : isPaper
                  ? "border-amber-300 bg-amber-50/80 text-[#1C1917]"
                  : "border-amber-500/40 bg-amber-950/40 text-amber-100"
            }`}
          >
            <div className="text-xs leading-relaxed">
              <span className="font-semibold">
                {isCorrect ? "Spot on! " : "Good try — here's the key: "}
              </span>
              {step.explanation}
            </div>
            <button
              type="button"
              onClick={() =>
                qCtx.onWalkThrough(
                  `Walk me through why "${step.options[step.correctIndex]}" is the answer to: "${step.prompt}"`
                )
              }
              className={`shrink-0 rounded-lg border px-3 py-1.5 text-[11px] font-semibold whitespace-nowrap transition cursor-pointer ${
                isPaper
                  ? "border-[#1D4ED8]/30 bg-white text-[#1D4ED8] hover:bg-[#EFF6FF]"
                  : "border-[#60A5FA]/40 bg-[#15191E] text-[#60A5FA]"
              }`}
            >
              Walk me through this
            </button>
          </div>
        )}
      </div>
    );
  }

  if (step.type === "table") {
    return (
      <div
        className={`relative overflow-hidden rounded-2xl border p-1 ${
          isPaper
            ? "border-[#E3DDD1] bg-white/95"
            : "border-slate-700 bg-[#1E242B]/90"
        }`}
        style={{ transform: `rotate(${tilt * 0.45}deg)` }}
      >
        <table className="w-full border-collapse">
          <thead>
            <tr className={isPaper ? "bg-[#F2ECE1]" : "bg-[#15191E]"}>
              {(step.headers || []).map((h, i) => (
                <th
                  key={i}
                  className={`border-b px-4 py-2.5 text-left font-hand text-xl font-bold sm:text-2xl ${
                    isPaper
                      ? "border-[#1D4ED8]/30 text-[#1D4ED8]"
                      : "border-[#60A5FA]/40 text-[#60A5FA]"
                  }`}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(step.rows || []).map((row, rIdx) => (
              <tr
                key={rIdx}
                className={`border-b last:border-none ${
                  isPaper ? "border-[#E3DDD1]" : "border-slate-700/80"
                }`}
              >
                {row.map((cell, cIdx) => (
                  <td key={cIdx} className="px-4 py-2.5 align-top">
                    <span
                      className={`${inkCls} hw-kalam block text-base sm:text-lg ${
                        cIdx === 0 ? `font-bold ${inkPrimary}` : inkPrimary
                      }`}
                    >
                      {cell}
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  // Highlighter Callout
  return (
    <div
      className={`relative rounded-2xl p-5 ${
        isPaper ? "bg-[#FEF3C7]/65" : "bg-[#1E242B]/95"
      }`}
      style={{ transform: `rotate(${tilt}deg)` }}
    >
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full"
        viewBox="0 0 600 120"
        preserveAspectRatio="none"
      >
        <path
          className={`sketch-stroke ${isDone ? "drawn" : ""}`}
          d="M6 8 Q 300 3, 594 7 L 593 113 Q 300 117, 7 112 Z"
          fill="none"
          stroke={strokeWarm}
          strokeWidth="2"
          strokeDasharray="10 5"
        />
      </svg>
      <div
        className={`mb-1 text-xs font-semibold ${
          isPaper ? "text-[#B45309]" : "text-amber-300"
        }`}
      >
        {step.title || "Takeaway"}
      </div>
      <p className={`${inkCls} hw-body text-2xl sm:text-[26px] ${inkPrimary}`}>
        {step.text}
      </p>
    </div>
  );
}

const GraphSketch: React.FC<{
  curve: NonNullable<Extract<BoardStep, { type: "diagram" }>["curvePoints"]>;
  isDone: boolean;
  isPaper: boolean;
}> = ({ curve, isDone, isPaper }) => {
  const pts = curve.points || [];
  if (!pts.length) return null;

  const minX = Math.min(...pts.map((p) => p[0]));
  const maxX = Math.max(...pts.map((p) => p[0])) || 1;
  const minY = Math.min(...pts.map((p) => p[1]), -10);
  const maxY = Math.max(...pts.map((p) => p[1]), 10);

  const mapX = (x: number) => 44 + ((x - minX) / (maxX - minX || 1)) * 490;
  const mapY = (y: number) => 150 - ((y - minY) / (maxY - minY || 1)) * 120;

  const d = pts
    .map((p, i) => `${i === 0 ? "M" : "L"} ${mapX(p[0]).toFixed(1)} ${mapY(p[1]).toFixed(1)}`)
    .join(" ");

  const peak = pts.reduce((best, cur) => (cur[1] > best[1] ? cur : best), pts[0]);
  const zeroY = mapY(0);

  return (
    <div className={`rounded-xl p-3 ${isPaper ? "bg-[#FBF8F3]" : "bg-[#15191E]"}`}>
      <svg viewBox="0 0 560 180" className="h-44 w-full overflow-visible">
        <line
          x1="40"
          y1={zeroY}
          x2="540"
          y2={zeroY}
          stroke={isPaper ? "#D6CFC2" : "#334155"}
          strokeWidth="1.5"
          strokeDasharray="5 4"
        />
        <line
          x1="44"
          y1="16"
          x2="44"
          y2="164"
          stroke={isPaper ? "#A89F91" : "#475569"}
          strokeWidth="1.8"
        />

        <text
          x="16"
          y="24"
          fill={isPaper ? "#6B645C" : "#94A3B8"}
          fontSize="12"
          fontFamily="IBM Plex Mono"
        >
          {curve.yLabel}
        </text>
        <text
          x="488"
          y={zeroY + 18}
          fill={isPaper ? "#6B645C" : "#94A3B8"}
          fontSize="12"
          fontFamily="IBM Plex Mono"
        >
          {curve.xLabel}
        </text>

        <path
          className={`sketch-stroke ${isDone ? "drawn" : ""}`}
          d={d}
          fill="none"
          stroke={isPaper ? "#1D4ED8" : "#60A5FA"}
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        <circle
          cx={mapX(peak[0])}
          cy={mapY(peak[1])}
          r="5"
          fill="#D9482B"
          stroke={isPaper ? "#FBF8F3" : "#15191E"}
          strokeWidth="2"
        />
        {curve.highlightLabel && (
          <text
            x={mapX(peak[0]) + 8}
            y={mapY(peak[1]) - 6}
            fill={isPaper ? "#D9482B" : "#F5B74C"}
            fontSize="13"
            fontFamily="Caveat, cursive"
            fontWeight="700"
          >
            {curve.highlightLabel}
          </text>
        )}
      </svg>
    </div>
  );
};
