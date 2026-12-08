"use client";

import { Pause, Play } from "lucide-react";
import { millisToTs } from "@verseline/shared";
import { Button } from "@/components/shadcn/button";
import { Slider } from "@/components/shadcn/slider";

interface PlaybackControlsProps {
  playing: boolean;
  currentTimeMs: number;
  durationMs: number;
  playbackRate: number;
  onPlayPause: () => void;
  onSeek: (ms: number) => void;
  onRateChange: (rate: number) => void;
}

const RATE_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

function formatShort(ms: number): string {
  const ts = millisToTs(Math.round(ms));
  return ts.startsWith("00:") ? ts.slice(3) : ts;
}

export default function PlaybackControls({
  playing,
  currentTimeMs,
  durationMs,
  playbackRate,
  onPlayPause,
  onSeek,
  onRateChange,
}: PlaybackControlsProps) {
  const time = formatShort(currentTimeMs);
  const duration = formatShort(durationMs);

  return (
    <div
      className="flex items-center gap-2 px-2 bg-[var(--surface-1)] border-t border-[var(--border)] lg:gap-3 lg:px-3"
      data-testid="playback-controls"
    >
      <Button
        size="icon"
        variant={playing ? "default" : "ghost"}
        aria-label={playing ? "Pause" : "Play"}
        onClick={onPlayPause}
        disabled={durationMs <= 0}
        data-testid="play-pause"
      >
        {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
      </Button>

      <span
        className="text-fs-2 font-mono text-[var(--text-muted)] tabular-nums shrink-0"
        data-testid="time-display"
        title={`${time} / ${duration}`}
      >
        <span className="lg:hidden">{time.split(".")[0]} / {duration.split(".")[0]}</span>
        <span className="hidden lg:inline">{time} / {duration}</span>
      </span>

      <Slider
        className="h-11 min-w-0 flex-1"
        max={Math.max(1, durationMs)}
        value={[Math.min(currentTimeMs, durationMs)]}
        onValueChange={([value]) => onSeek(value)}
        aria-label="Playback position"
        aria-valuetext={time}
        disabled={durationMs <= 0}
      />

      <select
        value={playbackRate}
        onChange={(e) => onRateChange(parseFloat(e.target.value))}
        aria-label="Playback rate"
        className="min-h-11 min-w-11 text-fs-2 bg-transparent text-[var(--text-muted)] hover:text-[var(--text)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus-ring)] cursor-pointer shrink-0 px-1 rounded-sm font-mono"
      >
        {RATE_OPTIONS.map((r) => (
          <option key={r} value={r}>
            {r}x
          </option>
        ))}
      </select>
    </div>
  );
}
