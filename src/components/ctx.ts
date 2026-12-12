'use client';
import { createContext, useContext, type ReactNode } from 'react';
import type { AppState, Doc } from '../lib/types';

export interface ReviewOpts {
  title: string; desc: string; rows: [ReactNode, ReactNode][];
  okFn: () => void; okLabel?: string; backFn?: () => void;
}
export interface EvDraft { foto: string | null; wajah: string | null; cam: 'foto' | 'wajah' | null; err: Record<string, string> }

export interface DotsCtx {
  st: AppState; me: AppState['me']; docs: Doc[];
  refresh: () => Promise<AppState>;
  api: (method: string, url: string, body?: any) => Promise<any>;
  toast: (m: string, t?: 'err') => void;
  openModal: (n: ReactNode) => void; closeModal: () => void;
  askReview: (o: ReviewOpts) => void;
  openDetail: (id: string) => void;
  act: (t: string, id: string) => void;
  delDoc: (id: string) => void;
  getDoc: (id: string) => Doc | undefined;
  can: (t: string, d: Doc) => boolean;
  view: string; setView: (v: string) => void;
  ps: number; setPs: (n: number) => void;
  recent: string[]; setRecent: (f: (r: string[]) => string[]) => void;
  ev: EvDraft; setEv: (f: (e: EvDraft) => EvDraft) => void;
  dark: boolean; toggleTheme: () => void;
}
export const Ctx = createContext<DotsCtx | null>(null);
export const useDots = () => useContext(Ctx) as DotsCtx;
