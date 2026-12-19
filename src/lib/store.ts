"use client";
import { create } from "zustand";
import type { AdjKey } from "./metrics";
import { DEFAULT_ADJ } from "./metrics";
import type { Dataset } from "./types";

export type ChatPart =
  | { kind: "text"; text: string }
  | { kind: "tool"; id: string; name: string; input: unknown; output?: unknown; error?: boolean }
  | { kind: "chart"; id: string; spec: ChartSpec };

export interface ChartSpec {
  type: "bar" | "line" | "stacked_bar" | "waterfall";
  title: string;
  unit: string;
  source: string;
  categories: string[];
  series: { name: string; data: number[] }[];
}

export interface ChatMessage {
  role: "user" | "assistant";
  parts: ChatPart[];
  error?: string;
  usage?: { input: number; output: number; cacheRead: number };
}

interface State {
  ds: Dataset | null;
  adj: AdjKey[];
  consent: boolean;
  chat: ChatMessage[];
  setDs: (ds: Dataset | null) => void;
  toggleAdj: (k: AdjKey) => void;
  setConsent: (v: boolean) => void;
  setChat: (fn: (c: ChatMessage[]) => ChatMessage[]) => void;
}

export const useStore = create<State>((set) => ({
  ds: null,
  adj: DEFAULT_ADJ,
  consent: false,
  chat: [],
  setDs: (ds) => set({ ds, chat: [] }),
  toggleAdj: (k) => set((s) => ({ adj: s.adj.includes(k) ? s.adj.filter((x) => x !== k) : [...s.adj, k] })),
  setConsent: (consent) => set({ consent }),
  setChat: (fn) => set((s) => ({ chat: fn(s.chat) })),
}));
