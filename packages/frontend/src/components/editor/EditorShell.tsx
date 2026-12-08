"use client";

import { useState, useCallback, useRef, useMemo, useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, List, Pencil, Plus, SlidersHorizontal } from "lucide-react";
import { millisToTs, tsToMillis } from "@verseline/shared";
import type { Project, Font } from "@verseline/shared";

import { useProjectStore } from "@/stores/project-store";
import { useTimelineStore } from "@/stores/timeline-store";
import { usePlaybackStore } from "@/stores/playback-store";
import { useAssetUrl } from "@/hooks/useAssetUrl";

import CanvasPreview from "./CanvasPreview";
import PlaybackControls from "./PlaybackControls";
import TimelineBar from "./TimelineBar";
import SegmentEditor from "./SegmentEditor";
import { StylesTab } from "@/components/styles/StylesTab";
import { PlacementsTab } from "@/components/placements/PlacementsTab";
import { FontList } from "@/components/fonts/FontList";
import { FontBrowser } from "@/components/fonts/FontBrowser";
import { AssetUploader } from "@/components/project/AssetUploader";
import { Button, Tabs, Spinner, StatusPill, toast } from "@/components/ui";
import { Button as ToolButton } from "@/components/shadcn/button";
import { matchAction } from "@/lib/shortcuts";
import { useSettingsStore } from "@/stores/settings-store";

// ---- Types ------------------------------------------------------------------

type RightPanel = "editor" | "styles" | "placements" | "fonts" | "settings";
type CompactPanel = "segments" | "edit" | "tools";

const CONFIG_TABS: { id: RightPanel; label: string }[] = [
  { id: "styles",     label: "Styles" },
  { id: "placements", label: "Placements" },
  { id: "fonts",      label: "Fonts" },
  { id: "settings",   label: "Settings" },
];

const COMPACT_TOOLS = [
  { id: "segments", label: "Segments", icon: List },
  { id: "edit", label: "Edit", icon: Pencil },
  { id: "tools", label: "Setup", icon: SlidersHorizontal },
] as const;

interface EditorShellProps {
  projectId: string;
}

// ---- Component --------------------------------------------------------------

export default function EditorShell({ projectId }: EditorShellProps) {
  // ---- Stores ----
  const {
    project,
    loading: projectLoading,
    dirty: projectDirty,
    loadProject,
    saveProject,
    updateField,
    removeFont,
  } = useProjectStore();

  const {
    segments,
    loading: timelineLoading,
    pendingEdits,
    loadSegments,
  } = useTimelineStore();

  const {
    playing,
    currentTimeMs,
    durationMs,
    playbackRate,
    play,
    pause,
    seek,
    setRate,
    setDuration,
  } = usePlaybackStore();

  // ---- Local state ----
  const [rightPanel, setRightPanel] = useState<RightPanel>("editor");
  const [compactPanel, setCompactPanel] = useState<CompactPanel | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [audioMetadata, setAudioMetadata] = useState<{ url: string; duration: number } | null>(null);
  const [videoMetadata, setVideoMetadata] = useState<{ url: string; duration: number } | null>(null);

  // ---- Refs ----
  const audioRef = useRef<HTMLAudioElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const handleSaveRef = useRef<() => void>(() => {});
  const compactTrigger = useRef<HTMLButtonElement | null>(null);
  const addingRef = useRef(false);

  // ---- Data loading (ref-guard pattern, no useEffect) ----
  const loadedRef = useRef(false);
  if (!loadedRef.current) {
    loadedRef.current = true;
    loadProject(projectId);
    loadSegments(projectId);
  }

  // ---- Derived state ----
  const styles = project?.styles ?? [];
  const placements = project?.placements ?? [];
  const fonts: Font[] = project?.fonts ?? [];
  const canvas = project?.canvas ?? { width: 1920, height: 1080, fps: 30 };

  const selected = segments.find((s) => s.id === selectedId) ?? null;
  const effectiveSelected = selected ?? segments[0] ?? null;

  const computedDuration = useMemo(() => {
    if (segments.length === 0) return 0;
    return Math.max(...segments.map((s) => tsToMillis(s.end)));
  }, [segments]);

  // ---- Asset URLs ----
  const bgPath = project?.assets?.background?.path;
  const bgType = (project?.assets?.background?.type ?? "image") as "image" | "video";
  const backgroundUrl = useAssetUrl(project?.id, bgPath);

  const audioPath = project?.assets?.audio;
  const audioStr = typeof audioPath === "string" ? audioPath : undefined;
  const audioUrl = useAssetUrl(project?.id, audioStr);
  const audioDuration = audioMetadata?.url === audioUrl ? audioMetadata.duration : 0;
  const videoDuration = bgType === "video" && videoMetadata?.url === backgroundUrl ? videoMetadata.duration : 0;
  const sourceDuration = audioUrl ? audioDuration : videoDuration;
  const timelineDuration = Math.max(computedDuration, sourceDuration);

  useEffect(() => {
    setDuration(timelineDuration);
  }, [setDuration, timelineDuration]);

  // ---- Handlers ----
  const handleSave = useCallback(async () => {
    setIsSaving(true);
    setSaveError(null);
    try {
      await saveProject();
    } catch (e: unknown) {
      setSaveError(e instanceof Error ? e.message : String(e));
    } finally {
      setIsSaving(false);
    }
  }, [saveProject]);
  handleSaveRef.current = handleSave;

  const handleSeek = useCallback((ms: number) => {
    seek(ms, audioRef.current, videoRef.current);
  }, [seek]);

  const handlePlayPause = useCallback(() => {
    if (playing) {
      pause();
    } else if (durationMs > 0) {
      if (currentTimeMs >= durationMs) handleSeek(0);
      play(audioRef.current, videoRef.current);
    }
  }, [playing, play, pause, currentTimeMs, durationMs, handleSeek]);

  const handleSelectSegment = useCallback((id: string) => {
    setSelectedId(id);
    setRightPanel("editor");
    // Seek to segment start
    const seg = segments.find((s) => s.id === id);
    if (seg) handleSeek(tsToMillis(seg.start));
  }, [segments, handleSeek]);

  function closeCompactPanel() {
    setCompactPanel(null);
    compactTrigger.current?.focus();
  }

  function openCompactPanel(panel: CompactPanel, trigger: HTMLButtonElement) {
    if (compactPanel === panel) {
      closeCompactPanel();
      return;
    }
    compactTrigger.current = trigger;
    if (panel === "edit") setRightPanel("editor");
    if (panel === "tools" && rightPanel === "editor") setRightPanel("settings");
    setCompactPanel(panel);
  }

  const focusCompactHeading = useCallback((node: HTMLHeadingElement | null) => {
    if (node?.getClientRects().length) node.focus({ preventScroll: true });
  }, []);

  async function handleAddSegment(trigger?: HTMLButtonElement) {
    if (addingRef.current) return;
    addingRef.current = true;
    setIsAdding(true);
    try {
      const startMs = computedDuration;
      const segment = await useTimelineStore.getState().createSegment(projectId, {
        start: millisToTs(startMs),
        end: millisToTs(startMs + 3000),
        blocks: [{ text: "", style: styles[0]?.id, placement: placements[0]?.id }],
      });
      setSelectedId(segment.id ?? null);
      setRightPanel("editor");
      if (trigger) {
        compactTrigger.current = trigger;
        setCompactPanel("edit");
      }
      pause();
      handleSeek(startMs);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not add segment");
    } finally {
      addingRef.current = false;
      setIsAdding(false);
    }
  }

  const handleDuplicate = useCallback(async () => {
    if (!effectiveSelected?.id) return;
    const { createSegment } = useTimelineStore.getState();
    try {
      await createSegment(projectId, {
        start: effectiveSelected.start,
        end: effectiveSelected.end,
        blocks: effectiveSelected.blocks,
      });
    } catch {
      // silent
    }
  }, [effectiveSelected, projectId]);

  // ---- Keyboard shortcuts (configurable via Settings) ----
  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    const target = e.target as HTMLElement;
    const isInput =
      target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT";

    const bindings = useSettingsStore.getState().bindings;
    const action = matchAction(e, bindings);
    if (!action) return;

    // Save and duplicate run even inside inputs.
    const allowedInInputs = action === "save" || action === "duplicateSegment";
    if ((isInput || target.isContentEditable || target.closest('[role="slider"]')) && !allowedInInputs) return;
    if (action === "playPause" && target.closest("button, a")) return;

    switch (action) {
      case "save":
        e.preventDefault();
        handleSaveRef.current();
        return;
      case "duplicateSegment":
        e.preventDefault();
        handleDuplicate();
        return;
      case "playPause":
        e.preventDefault();
        handlePlayPause();
        return;
      case "deleteSegment":
        if (effectiveSelected?.id) {
          e.preventDefault();
          useTimelineStore.getState().deleteSegment(effectiveSelected.id);
          setSelectedId(null);
        }
        return;
      case "seekForward1s":
        e.preventDefault();
        handleSeek(Math.min(currentTimeMs + 1000, durationMs));
        return;
      case "seekBack1s":
        e.preventDefault();
        handleSeek(Math.max(currentTimeMs - 1000, 0));
        return;
      case "seekForward5s":
        e.preventDefault();
        handleSeek(Math.min(currentTimeMs + 5000, durationMs));
        return;
      case "seekBack5s":
        e.preventDefault();
        handleSeek(Math.max(currentTimeMs - 5000, 0));
        return;
      case "nextSegment": {
        e.preventDefault();
        const idx = segments.findIndex((s) => s.id === effectiveSelected?.id);
        const next = segments[idx + 1] ?? segments[0];
        if (next?.id) handleSelectSegment(next.id);
        return;
      }
      case "prevSegment": {
        e.preventDefault();
        const idx = segments.findIndex((s) => s.id === effectiveSelected?.id);
        const prev = segments[idx - 1] ?? segments[segments.length - 1];
        if (prev?.id) handleSelectSegment(prev.id);
        return;
      }
      case "toggleStylesPanel":
        e.preventDefault();
        setRightPanel(rightPanel === "styles" ? "editor" : "styles");
        return;
      case "togglePlacementsPanel":
        e.preventDefault();
        setRightPanel(rightPanel === "placements" ? "editor" : "placements");
        return;
      case "toggleFontsPanel":
        e.preventDefault();
        setRightPanel(rightPanel === "fonts" ? "editor" : "fonts");
        return;
      case "toggleSettingsPanel":
        e.preventDefault();
        setRightPanel(rightPanel === "settings" ? "editor" : "settings");
        return;
      default:
        return;
    }
  }, [
    handlePlayPause,
    handleDuplicate,
    effectiveSelected,
    handleSeek,
    currentTimeMs,
    durationMs,
    segments,
    handleSelectSegment,
    rightPanel,
  ]);

  // ---- Root ref: auto-focus on mount, reset playback on unmount ----
  const rootRef = useCallback((node: HTMLDivElement | null) => {
    if (node) {
      node.focus();
    } else {
      // Component unmounting — stop playback and clean up
      usePlaybackStore.getState().reset();
    }
  }, []);

  // ---- Loading / error states ----
  const isLoading = projectLoading || timelineLoading;

  if (isLoading && project?.id !== projectId) {
    return (
      <div className="flex items-center justify-center h-64 gap-3 text-fs-2 text-[var(--text-muted)]">
        <Spinner size={14} /> Loading project
      </div>
    );
  }
  if (project?.id !== projectId) {
    return (
      <div className="flex items-center justify-center h-64 text-fs-2 text-[var(--text-muted)]">
        Project not found.
      </div>
    );
  }

  const status: "saved" | "dirty" | "saving" | "error" = saveError
    ? "error"
    : isSaving || isAdding || pendingEdits > 0
      ? "saving"
      : projectDirty
        ? "dirty"
        : "saved";

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      className="flex h-dvh min-w-0 flex-col overflow-hidden bg-[var(--bg)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] outline-none lg:h-[calc(100dvh-3rem-env(safe-area-inset-top))]"
      data-testid="editor-root"
    >
      {/* ---- Top toolbar ---- */}
      <div
        role="toolbar"
        className="flex min-h-12 items-center gap-2 border-b border-[var(--border)] bg-[var(--surface-1)] px-2 pt-[env(safe-area-inset-top)] shrink-0 lg:min-h-11 lg:gap-3 lg:px-3 lg:pt-0"
      >
        <ToolButton asChild size="icon" variant="ghost" className="lg:size-8">
          <Link href="/projects" title="Back to projects" aria-label="Back to projects">
            <ArrowLeft aria-hidden="true" />
          </Link>
        </ToolButton>
        <h1
          className="min-w-0 truncate text-fs-3 font-semibold text-[var(--text)] lg:max-w-[20rem]"
          title={project.name}
        >
          {project.name ?? "Untitled"}
        </h1>

        <div className="hidden h-5 w-px bg-[var(--border)] lg:block" />

        <Tabs
          className="hidden lg:flex"
          variant="underline"
          tabs={CONFIG_TABS}
          active={rightPanel}
          onChange={(id) => setRightPanel(rightPanel === id ? "editor" : id)}
        />

        <div className="flex-1" />
        {/* Save state lives in the status bar — no duplicate here */}
      </div>

      {/* ---- Main area ---- */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row compact-landscape:grid compact-landscape:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] compact-landscape:grid-rows-[minmax(0,1fr)]">
        {/* Left sidebar: segment list */}
        <section
          id="editor-segments"
          aria-labelledby="editor-segments-title"
          className={`${compactPanel === "segments" ? "flex" : "hidden"} min-h-0 basis-[64%] flex-col overflow-hidden border-t border-[var(--border)] bg-[var(--surface-1)] lg:flex lg:w-60 lg:shrink-0 lg:basis-auto lg:border-t-0 lg:border-r compact-landscape:col-start-2 compact-landscape:row-start-1`}
        >
          <div className="px-3 border-b border-[var(--border)] flex items-center justify-between lg:py-2">
            <h2
              id="editor-segments-title"
              tabIndex={-1}
              ref={compactPanel === "segments" ? focusCompactHeading : undefined}
              className="text-fs-3 font-semibold lg:text-fs-1 lg:uppercase lg:tracking-[0.14em] lg:text-[var(--text-muted)]"
            >
              Segments
            </h2>
            <ToolButton variant="ghost" className="lg:hidden" onClick={closeCompactPanel}>Done</ToolButton>
            <Button
              size="sm"
              variant="ghost"
              className="hidden lg:inline-flex"
              data-testid="add-segment"
              loading={isAdding}
              onClick={() => handleAddSegment()}
            >
              + New
            </Button>
          </div>
          <div className="overflow-y-auto flex-1" role="listbox" aria-label="Segments">
            {segments.length === 0 ? (
              <div className="flex items-center justify-center h-32 text-fs-1 text-[var(--text-muted)] px-4 text-center">
                No segments yet. Add one to begin.
              </div>
            ) : (
              segments.map((seg, i) => {
                const isActive = seg.id === effectiveSelected?.id;
                const preview = seg.blocks.map((b) => b.text).filter(Boolean).join(" / ");
                return (
                  <button
                    key={seg.id ?? i}
                    role="option"
                    aria-selected={isActive}
                    data-testid={`segment-row-${i}`}
                    onClick={() => {
                      if (!seg.id) return;
                      handleSelectSegment(seg.id);
                      if (compactPanel === "segments") setCompactPanel("edit");
                    }}
                    className={[
                      "w-full text-left px-3 py-2 transition-colors relative",
                      "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus-ring)]",
                      isActive
                        ? "bg-[color-mix(in_srgb,var(--accent-cool)_10%,transparent)]"
                        : "hover:bg-[var(--surface-2)]",
                    ].join(" ")}
                  >
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-1 bottom-1 w-0.5"
                        style={{ background: "var(--accent-cool)" }}
                      />
                    )}
                    <div className="flex items-center gap-2">
                      <span className="text-fs-1 font-mono text-[var(--text-faint)] shrink-0">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <span className="text-fs-1 font-mono text-[var(--text-muted)]">
                        {formatRange(seg.start, seg.end)}
                      </span>
                    </div>
                    <div className="text-fs-2 text-[var(--text)] truncate mt-1">
                      {preview || (
                        <span className="text-[var(--text-faint)] italic">(empty)</span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Center: canvas + playback + timeline */}
        <div className="order-first flex min-h-0 flex-1 min-w-0 flex-col overflow-hidden lg:order-none compact-landscape:contents">
          <div
            className="flex-1 min-h-0 flex items-stretch justify-center p-2 sm:p-4 compact-landscape:col-start-1 compact-landscape:row-start-1"
            style={{ background: "var(--canvas-frame)" }}
          >
            <CanvasPreview
              blocks={effectiveSelected?.blocks ?? []}
              styles={styles}
              placements={placements}
              canvas={canvas}
              backgroundUrl={backgroundUrl ?? undefined}
              backgroundType={bgType}
              videoRef={videoRef}
              onVideoDuration={(duration) => {
                if (backgroundUrl && Number.isFinite(duration)) {
                  setVideoMetadata({ url: backgroundUrl, duration: Math.round(duration * 1000) });
                }
              }}
              currentTimeMs={currentTimeMs}
              allSegments={segments}
            />
          </div>

          <div
            className={`${compactPanel ? "hidden lg:block" : "compact-landscape:flex"} min-w-0 shrink-0 compact-landscape:col-start-2 compact-landscape:row-start-1 compact-landscape:flex-col compact-landscape:justify-end compact-landscape:overflow-y-auto`}
          >
            <PlaybackControls
              playing={playing}
              currentTimeMs={currentTimeMs}
              durationMs={durationMs}
              playbackRate={playbackRate}
              onPlayPause={handlePlayPause}
              onSeek={handleSeek}
              onRateChange={setRate}
            />

            <TimelineBar
              segments={segments}
              currentTimeMs={currentTimeMs}
              durationMs={durationMs}
              selectedId={effectiveSelected?.id ?? null}
              onSelectSegment={handleSelectSegment}
              onSeek={handleSeek}
            />
          </div>
        </div>

        {/* Right panel */}
        <section
          id="editor-inspector"
          aria-label="Editor inspector"
          className={`${compactPanel === "tools" ? "flex basis-[76%]" : compactPanel === "edit" ? "flex basis-[64%]" : "hidden"} min-h-0 flex-col overflow-hidden border-t border-[var(--border)] bg-[var(--surface-1)] lg:flex lg:w-80 lg:shrink-0 lg:basis-auto lg:border-t-0 lg:border-l compact-landscape:col-start-2 compact-landscape:row-start-1`}
        >
          <div className="flex items-center justify-between border-b border-[var(--border)] px-3 lg:hidden">
            <h2 key={compactPanel} ref={focusCompactHeading} tabIndex={-1} className="text-fs-3 font-semibold">
              {compactPanel === "tools" ? "Project setup" : "Edit segment"}
            </h2>
            <ToolButton variant="ghost" onClick={closeCompactPanel}>Done</ToolButton>
          </div>
          {compactPanel === "tools" && (
            <div className="grid grid-cols-4 gap-1 px-2 border-b border-[var(--border)] lg:hidden" aria-label="Project setup options" role="group">
              {CONFIG_TABS.map(({ id, label }) => (
                <ToolButton
                  key={id}
                  variant="ghost"
                  className="min-w-0 px-1 aria-pressed:inset-ring-1 aria-pressed:inset-ring-[var(--accent-cool)]"
                  aria-pressed={rightPanel === id}
                  onClick={() => setRightPanel(id)}
                >
                  {label}
                </ToolButton>
              ))}
            </div>
          )}
          <div className="min-h-0 flex-1 overflow-hidden" data-editor-fields>
            {rightPanel === "editor" && effectiveSelected ? (
              <SegmentEditor
                key={effectiveSelected.id}
                projectId={projectId}
                segment={effectiveSelected}
                segments={segments}
                styles={styles}
                placements={placements}
                fonts={fonts}
                canvas={canvas}
              />
            ) : rightPanel === "editor" ? (
              <div className="flex items-center justify-center flex-1 text-fs-2 text-[var(--text-muted)]">
                No segment selected
              </div>
            ) : rightPanel === "styles" ? (
              <StylesTab />
            ) : rightPanel === "placements" ? (
              <PlacementsTab />
            ) : rightPanel === "fonts" ? (
              <FontsTab fonts={fonts} removeFont={removeFont} />
            ) : rightPanel === "settings" ? (
              <SettingsPanel project={project} projectId={projectId} onUpdateField={updateField} />
            ) : null}
          </div>
        </section>
      </div>

      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          preload="metadata"
          onLoadedMetadata={(event) => {
            const { duration } = event.currentTarget;
            if (Number.isFinite(duration)) {
              setAudioMetadata({ url: audioUrl, duration: Math.round(duration * 1000) });
            }
          }}
        />
      )}

      {/* ---- Status bar (single source of truth for save state) ---- */}
      {saveError && (
        <p role="alert" className="shrink-0 break-words px-3 py-1 text-fs-1 text-[var(--error)]" data-testid="save-error">
          {saveError}
        </p>
      )}
      <div className="min-h-11 bg-[var(--surface-1)] border-t border-[var(--border)] flex items-center px-3 gap-2 shrink-0 lg:min-h-8 lg:gap-4 lg:px-4">
        <span className="hidden min-[360px]:inline whitespace-nowrap text-fs-1 text-[var(--text-muted)] font-mono">
          {canvas.width}×{canvas.height} · {canvas.fps} fps
        </span>
        <span className="whitespace-nowrap text-fs-1 text-[var(--text-muted)]">
          {segments.length} segment{segments.length !== 1 ? "s" : ""}
        </span>
        <div className="flex-1" />
        <StatusPill
          status={status}
          onClick={status === "dirty" || status === "error" ? handleSave : undefined}
          className={status === "dirty" || status === "error" ? "min-h-11 whitespace-nowrap lg:min-h-0" : "whitespace-nowrap"}
          label={
            status === "saving"
              ? "Saving"
              : status === "dirty"
                ? "Save changes"
                : status === "error"
                  ? "Save failed — retry"
                  : "All changes saved"
          }
        />
      </div>
      <nav aria-label="Editor tools" className="grid grid-cols-4 gap-1 border-t border-[var(--border)] bg-[var(--surface-1)] p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shrink-0 lg:hidden">
        <ToolButton
          className="h-12 flex-col gap-1 px-1 text-xs"
          onClick={(event) => handleAddSegment(event.currentTarget)}
          disabled={isAdding}
          aria-busy={isAdding || undefined}
          data-testid="add-segment-compact"
        >
          {isAdding ? <Spinner size={16} /> : <Plus aria-hidden="true" />}
          Add segment
        </ToolButton>
        {COMPACT_TOOLS.map(({ id, label, icon: Icon }) => (
          <ToolButton
            key={id}
            variant="ghost"
            className="h-12 flex-col gap-1 px-1 text-xs aria-expanded:inset-ring-1 aria-expanded:inset-ring-[var(--accent-cool)]"
            disabled={id === "edit" && !effectiveSelected}
            aria-expanded={compactPanel === id}
            aria-controls={id === "segments" ? "editor-segments" : "editor-inspector"}
            onClick={(event) => openCompactPanel(id, event.currentTarget)}
          >
            <Icon aria-hidden="true" />
            {label}
          </ToolButton>
        ))}
      </nav>
    </div>
  );
}

// ---- Helper functions -------------------------------------------------------

function formatRange(start: string, end: string) {
  function shorten(ts: string) {
    return ts.replace(/^00:/, "");
  }
  return `${shorten(start)} – ${shorten(end)}`;
}

// ---- FontsTab (wraps FontList + FontBrowser) --------------------------------

function FontsTab({ fonts, removeFont }: { fonts: Font[]; removeFont: (id: string) => void }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showBrowser, setShowBrowser] = useState(false);

  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 min-h-0 overflow-hidden">
        {showBrowser ? (
          <FontBrowser onClose={() => setShowBrowser(false)} />
        ) : (
          <FontList fonts={fonts} selectedId={selectedId} onSelect={setSelectedId} />
        )}
      </div>
      <div className="px-3 py-2 border-t border-[var(--border)] flex gap-2">
        <Button
          size="sm"
          variant="secondary"
          fullWidth
          onClick={() => setShowBrowser(!showBrowser)}
        >
          {showBrowser ? "Close Browser" : "Browse Google Fonts"}
        </Button>
        {selectedId && !showBrowser && (
          <Button
            size="sm"
            variant="danger"
            onClick={() => { removeFont(selectedId); setSelectedId(null); }}
            title="Remove font"
          >
            Remove
          </Button>
        )}
      </div>
    </div>
  );
}

// ---- Settings panel ---------------------------------------------------------

function SettingsPanel({ project, projectId, onUpdateField }: {
  project: Project & { id: string };
  projectId: string;
  onUpdateField: (path: string, value: unknown) => void;
}) {
  const bg = project.assets?.background;
  const [bgMode, setBgMode] = useState<"upload" | "url">(
    bg?.path?.startsWith("projects/") ? "upload" : "url"
  );
  const [audioMode, setAudioMode] = useState<"upload" | "url">(
    (project.assets?.audio ?? "").startsWith("projects/") ? "upload" : "url"
  );

  return (
    <div className="p-4 overflow-y-auto h-full" data-testid="settings-panel">
      <h2 className="text-fs-3 font-semibold text-[var(--text)] mb-4">
        Project Settings
      </h2>

      <div className="flex flex-col gap-5">
        <Section title="General">
          <SettingsField
            label="Name"
            value={project.name ?? ""}
            onChange={(v) => onUpdateField("name", v || undefined)}
          />
        </Section>

        <Section title="Canvas">
          <div className="flex gap-3 flex-wrap">
            <SettingsFieldNum
              label="Width"
              value={project.canvas.width}
              onChange={(v) => onUpdateField("canvas.width", v)}
            />
            <SettingsFieldNum
              label="Height"
              value={project.canvas.height}
              onChange={(v) => onUpdateField("canvas.height", v)}
            />
            <SettingsFieldNum
              label="FPS"
              value={project.canvas.fps}
              onChange={(v) => onUpdateField("canvas.fps", v)}
            />
          </div>
        </Section>

        <Section title="Background">
          <ModeToggle value={bgMode} onChange={setBgMode} />
          {bgMode === "upload" ? (
            <AssetUploader
              label="Background image/video"
              fieldPath="assets.background.path"
              currentValue={bg?.path}
              accept="image/*,video/*"
              assetType="background"
            />
          ) : (
            <SettingsField
              label="Background URL"
              value={bg?.path ?? ""}
              onChange={(v) => onUpdateField("assets.background.path", v)}
              placeholder="https://example.com/bg.jpg"
            />
          )}
          <div className="flex flex-col gap-1">
            <label className="text-fs-2 text-[var(--text-muted)] font-medium">
              Fit
            </label>
            <select
              value={bg?.fit ?? "cover"}
              onChange={(e) => onUpdateField("assets.background.fit", e.target.value)}
              className="bg-[var(--surface-2)] text-[var(--text)] border border-[var(--border)] rounded-md px-3 py-1.5 text-fs-3 focus:outline-none focus:border-[var(--brand-primary)] focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)]"
            >
              {["cover", "contain"].map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          </div>
        </Section>

        <Section title="Audio">
          <ModeToggle value={audioMode} onChange={setAudioMode} />
          {audioMode === "upload" ? (
            <AssetUploader
              label="Audio file"
              fieldPath="assets.audio"
              currentValue={project.assets?.audio ?? ""}
              accept="audio/*"
              assetType="audio"
            />
          ) : (
            <SettingsField
              label="Audio URL"
              value={project.assets?.audio ?? ""}
              onChange={(v) => onUpdateField("assets.audio", v || undefined)}
              placeholder="https://example.com/audio.mp3"
            />
          )}
        </Section>
      </div>
    </div>
  );
}

// ---- Shared mini-components for SettingsPanel ----

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="text-fs-1 font-semibold text-[var(--text-muted)] uppercase tracking-[0.14em] mb-2">
        {title}
      </h3>
      <div className="flex flex-col gap-3">{children}</div>
    </div>
  );
}

function ModeToggle({
  value,
  onChange,
}: {
  value: "upload" | "url";
  onChange: (v: "upload" | "url") => void;
}) {
  return (
    <div className="flex gap-1 mb-1" role="radiogroup">
      {(["upload", "url"] as const).map((mode) => {
        const active = value === mode;
        return (
          <button
            key={mode}
            role="radio"
            aria-checked={active}
            onClick={() => onChange(mode)}
            className={[
              "text-fs-1 px-2.5 py-1 rounded-sm transition-colors",
              "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]",
              active
                ? "bg-[var(--accent-cool)] text-[var(--text-on-accent)]"
                : "bg-[var(--surface-2)] text-[var(--text-muted)] hover:text-[var(--text)]",
            ].join(" ")}
          >
            {mode === "upload" ? "Upload" : "URL"}
          </button>
        );
      })}
    </div>
  );
}

function SettingsField({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-fs-2 text-[var(--text-muted)] font-medium">
        {label}
      </span>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="bg-[var(--surface-2)] text-[var(--text)] border border-[var(--border)] rounded-md px-3 py-1.5 text-fs-3 focus:outline-none focus:border-[var(--brand-primary)] focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)] placeholder:text-[var(--text-faint)] transition-colors duration-[120ms] ease-[var(--ease-out-soft)]"
      />
    </label>
  );
}

function SettingsFieldNum({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-fs-2 text-[var(--text-muted)] font-medium">
        {label}
      </span>
      <input
        type="number"
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="bg-[var(--surface-2)] text-[var(--text)] border border-[var(--border)] rounded-md px-3 py-1.5 text-fs-3 w-24 focus:outline-none focus:border-[var(--brand-primary)] focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)] transition-colors duration-[120ms] ease-[var(--ease-out-soft)]"
      />
    </label>
  );
}
