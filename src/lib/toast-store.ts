'use client';

import { useSyncExternalStore } from 'react';

export type ToastTone = 'neutral' | 'accent';

export interface ToastMessage {
  id: number;
  message: string;
  tone: ToastTone;
}

let nextToastId = 1;
let toasts: readonly ToastMessage[] = [];
const listeners = new Set<() => void>();
const timers = new Map<number, number>();

function emit(): void {
  listeners.forEach((listener) => listener());
}

export function dismissToast(id: number): void {
  const timer = timers.get(id);
  if (timer !== undefined) {
    window.clearTimeout(timer);
    timers.delete(id);
  }
  const updated = toasts.filter((item) => item.id !== id);
  if (updated.length !== toasts.length) {
    toasts = updated;
    emit();
  }
}

export function pushToast(message: string, tone: ToastTone = 'neutral', durationMs = 3400): number {
  // Dedupe: identical message already visible -> refresh its timer instead
  // of stacking duplicates (e.g. repeated vote failures).
  const existing = toasts.find((item) => item.message === message && item.tone === tone);
  if (existing) {
    if (typeof window !== 'undefined') {
      const oldTimer = timers.get(existing.id);
      if (oldTimer !== undefined) window.clearTimeout(oldTimer);
      timers.set(
        existing.id,
        window.setTimeout(() => dismissToast(existing.id), durationMs),
      );
    }
    return existing.id;
  }
  const id = nextToastId++;
  const next = [...toasts.slice(-2), { id, message, tone }];
  toasts = next;
  emit();

  if (typeof window !== 'undefined') {
    const timer = window.setTimeout(() => {
      dismissToast(id);
    }, durationMs);
    timers.set(id, timer);
  }

  return id;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const EMPTY_TOASTS: readonly ToastMessage[] = [];

function getSnapshot(): readonly ToastMessage[] {
  return toasts;
}

function getServerSnapshot(): readonly ToastMessage[] {
  return EMPTY_TOASTS;
}

export function useToasts(): readonly ToastMessage[] {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
