"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Minus, Plus } from "lucide-react";
import { millisToTs, tsToMillis } from "@verseline/shared";
import { Button } from "@/components/shadcn/button";

interface TimelineBarProps {
  segments: Array<{ id?: string; start: string; end: string; blocks: Array<{ text?: string }> }>;
  currentTimeMs: number;
  durationMs: number;
  selectedId: string | null;
  onSelectSegment: (id: string) => void;
  onSeek: (ms: number) => void;
}

const RULER_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600];
const MAX_ZOOM = 3;

export default function TimelineBar({
  segments,
  currentTimeMs,
  durationMs,
  selectedId,
  onSelectSegment,
  onSeek,
}: TimelineBarProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [trackWidth, setTrackWidth] = useState(0);
  const [zoom, setZoom] = useState(0);
  const hasDuration = durationMs > 0;

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const observer = new ResizeObserver(([entry]) => setTrackWidth(entry.contentRect.width));
    observer.observe(track);
    return () => observer.disconnect();
  }, [hasDuration]);

  const ticks = useMemo(() => {
    const minimumStep = durationMs / (1000 * Math.max(1, Math.floor(trackWidth / 72)));
    const step = RULER_STEPS.find((candidate) => candidate >= minimumStep)
      ?? 3600 * Math.ceil(minimumStep / 3600);
    const labels: number[] = [];
    for (let second = 0; second * 1000 < durationMs; second += step) {
      const x = (second * 1000 / durationMs) * trackWidth;
      if (second === 0 || x < trackWidth - 44) labels.push(second * 1000);
    }
    return labels;
  }, [durationMs, trackWidth]);

  const playhead = hasDuration ? Math.min(currentTimeMs / durationMs, 1) : 0;

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || !viewport.clientWidth) return;
    const x = playhead * trackWidth;
    if (x < viewport.scrollLeft || x >= viewport.scrollLeft + viewport.clientWidth) {
      viewport.scrollLeft = x - viewport.clientWidth / 2;
    }
  }, [playhead, trackWidth]);

  const zoomFactor = 2 ** zoom;
  const compactWidth = Math.min(durationMs * 0.048, 16000) * zoomFactor;
  const widths = {
    "--timeline-compact-width": `max(${zoomFactor * 100}%, ${compactWidth}px)`,
    "--timeline-wide-width": `${zoomFactor * 100}%`,
  } as CSSProperties;

  return (
    <section aria-label="Timeline" className="border-t border-[var(--border)] bg-[var(--timeline-bg)]">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-2 lg:px-3">
        <h2 className="font-sans text-fs-2 font-medium">Timeline</h2>
        {hasDuration && (
          <div role="group" aria-label="Timeline zoom" className="flex gap-1">
            <Button variant="ghost" size="icon" className="lg:size-8" aria-label="Zoom out timeline" title="Zoom out" disabled={zoom === 0} onClick={() => setZoom(zoom - 1)}>
              <Minus aria-hidden="true" />
            </Button>
            <Button variant="ghost" size="icon" className="lg:size-8" aria-label="Zoom in timeline" title="Zoom in" disabled={zoom === MAX_ZOOM} onClick={() => setZoom(zoom + 1)}>
              <Plus aria-hidden="true" />
            </Button>
          </div>
        )}
      </div>

      {hasDuration ? (
        <div ref={viewportRef} className="overflow-x-auto overscroll-x-contain">
          <div
            ref={trackRef}
            className="relative h-[4.5rem] w-[var(--timeline-compact-width)] cursor-crosshair lg:w-[var(--timeline-wide-width)]"
            style={widths}
            data-testid="timeline-bar"
            onClick={(event) => {
              if (event.target !== event.currentTarget) return;
              const rect = event.currentTarget.getBoundingClientRect();
              const position = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
              onSeek(Math.round(position * durationMs));
            }}
          >
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-5 border-b border-[var(--border)]">
              {ticks.map((time) => (
                <span
                  key={time}
                  className="absolute bottom-0 border-l border-[var(--border-strong)] pl-1 font-mono text-fs-1 text-[var(--text-muted)]"
                  style={{ left: `${time / durationMs * 100}%` }}
                >
                  {millisToTs(time).replace(/^00:/, "").split(".")[0]}
                </span>
              ))}
            </div>

            {segments.map((segment, index) => {
              const startMs = tsToMillis(segment.start);
              const endMs = tsToMillis(segment.end);
              const isSelected = segment.id != null && segment.id === selectedId;
              const label = segment.blocks.find((block) => block.text)?.text || `Segment ${index + 1}`;

              return (
                <button
                  type="button"
                  key={segment.id ?? index}
                  data-testid={`timeline-segment-${index}`}
                  data-selected={isSelected || undefined}
                  aria-label={`Segment ${index + 1}${label === `Segment ${index + 1}` ? "" : `: ${label}`}`}
                  aria-pressed={isSelected}
                  style={{
                    left: `${startMs / durationMs * 100}%`,
                    width: `${(endMs - startMs) / durationMs * 100}%`,
                  }}
                  className="absolute top-6 bottom-1 min-w-0.5 truncate rounded-sm bg-[var(--segment-default)] text-left text-xs text-[var(--text)] indent-2 hover:brightness-110 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus-ring)] aria-pressed:bg-[var(--segment-selected)] aria-pressed:text-[var(--text-on-accent)] aria-pressed:inset-ring-1 aria-pressed:inset-ring-[var(--text-on-accent)]"
                  onClick={() => segment.id && onSelectSegment(segment.id)}
                >
                  {label}
                </button>
              );
            })}

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-[var(--playhead)]"
              style={{ left: `clamp(0px, ${playhead * 100}%, calc(100% - 2px))` }}
            />
          </div>
        </div>
      ) : (
        <p className="grid h-16 place-items-center text-fs-2 text-[var(--text-muted)]">
          Add a segment to begin
        </p>
      )}
    </section>
  );
}
