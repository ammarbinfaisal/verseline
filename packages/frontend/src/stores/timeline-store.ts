import { create } from "zustand";
import type { Segment } from "@verseline/shared";
import { api } from "@/lib/api";

type SegmentFields = Partial<Pick<Segment, "start" | "end" | "notes" | "blocks">>;

interface TimelineState {
  segments: Segment[];
  loading: boolean;
  pendingEdits: number;

  loadSegments: (projectId: string) => Promise<void>;
  updateSegment: (segId: string, updates: SegmentFields) => Promise<void>;
  splitSegment: (segId: string, blockIndex: number, texts: string[]) => Promise<void>;
  deleteSegment: (segId: string) => Promise<void>;
  createSegment: (projectId: string, data: Partial<Segment>) => Promise<Segment>;
}

// Store project ID alongside so actions can reference it without needing it passed again
let _projectId: string | null = null;
const segmentEdits = new Map<string, { confirmed: Segment; latest?: Promise<void> }>();

export const useTimelineStore = create<TimelineState>((set, get) => ({
  segments: [],
  loading: false,
  pendingEdits: 0,

  async loadSegments(projectId) {
    _projectId = projectId;
    set({ loading: true, segments: [], pendingEdits: 0 });
    try {
      const segs = await api.segments.list(projectId, "draft");
      if (_projectId === projectId) set({ segments: segs, loading: false });
    } catch (err) {
      if (_projectId === projectId) set({ loading: false });
      throw err;
    }
  },

  async updateSegment(segId, updates) {
    const projectId = _projectId;
    const segment = get().segments.find((item) => item.id === segId);
    if (!projectId || !segment) throw new Error("Segment not found");

    const existing = segmentEdits.get(segId);
    const queue = existing ?? { confirmed: segment };
    // Send edits in order, while immediately updating the controls and preview.
    const previous = queue.latest?.catch(() => {}) ?? Promise.resolve();
    const request = previous.then(async () => {
      try {
        queue.confirmed = await api.segments.update(projectId, segId, updates);
      } finally {
        if (queue.latest === request) {
          segmentEdits.delete(segId);
          if (_projectId === projectId) {
            set((state) => ({
              segments: state.segments.map((item) => item.id === segId ? queue.confirmed : item),
              pendingEdits: Math.max(0, state.pendingEdits - 1),
            }));
          }
        }
      }
    });
    queue.latest = request;
    segmentEdits.set(segId, queue);
    set((state) => ({
      segments: state.segments.map((item) => item.id === segId ? { ...item, ...updates } : item),
      pendingEdits: state.pendingEdits + (existing ? 0 : 1),
    }));
    return request;
  },

  async splitSegment(segId, blockIndex, texts) {
    const projectId = _projectId;
    if (!projectId) throw new Error("No project loaded");
    await segmentEdits.get(segId)?.latest;
    const newSegs = await api.segments.split(projectId, segId, { blockIndex, texts });
    if (_projectId !== projectId) return;
    set((state) => {
      const idx = state.segments.findIndex((s) => s.id === segId);
      if (idx < 0) return { segments: [...state.segments, ...newSegs] };
      const next = [
        ...state.segments.slice(0, idx),
        ...newSegs,
        ...state.segments.slice(idx + 1),
      ];
      return { segments: next };
    });
  },

  async deleteSegment(segId) {
    const projectId = _projectId;
    if (!projectId) throw new Error("No project loaded");
    await segmentEdits.get(segId)?.latest;
    await api.segments.delete(projectId, segId);
    if (_projectId !== projectId) return;
    set((state) => ({
      segments: state.segments.filter((s) => s.id !== segId),
    }));
  },

  async createSegment(projectId, data) {
    const seg = await api.segments.create(projectId, data);
    if (_projectId === projectId) set((state) => ({ segments: [...state.segments, seg] }));
    return seg;
  },

}));
