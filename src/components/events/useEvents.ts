'use client';
import { useMemo } from 'react';
import { useLibrary } from '../LibraryProvider';
import { demoEvents, liveEvents, type EventsRepo } from '@/lib/data/events';

/** 같이 읽기 데이터: 실서비스면 Supabase, 데모면 이 브라우저 */
export function useEvents(): EventsRepo {
  const { mode } = useLibrary();
  return useMemo(() => (mode === 'live' ? liveEvents() : demoEvents()), [mode]);
}
export const md = (t: number) => { const d = new Date(t); return `${d.getMonth() + 1}.${d.getDate()}(${'일월화수목금토'[d.getDay()]})`; };
export const dday = (t: number, now = Date.now()) => Math.ceil((t - now) / 864e5);
