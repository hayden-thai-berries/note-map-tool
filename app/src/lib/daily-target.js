/* The daily hours target, remembered in this browser (localStorage) and shared by every component that uses it. */
import { useSyncExternalStore } from 'react';
import { DEFAULT_TARGET } from './timesheet.js';

const KEY = 'dailyTarget';
const listeners = new Set();
const validDays = (d) => Array.isArray(d) && d.every((x) => Number.isInteger(x) && x >= 0 && x <= 6) && new Set(d).size === d.length;

function loadTarget() {
  try {
    const t = JSON.parse(localStorage.getItem(KEY));
    if (typeof t?.hours === 'number' && t.hours > 0 && t.hours <= 24 && validDays(t.days)) return { hours: t.hours, days: [...t.days] };
  } catch {}
  return { hours: DEFAULT_TARGET.hours, days: [...DEFAULT_TARGET.days] };
}

let current = loadTarget();

export function saveTarget(t) {
  try { localStorage.setItem(KEY, JSON.stringify(t)); } catch {}
  current = t;
  listeners.forEach((l) => l());
}

const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
const getSnapshot = () => current;

export function useDailyTarget() {
  const target = useSyncExternalStore(subscribe, getSnapshot);
  return [target, saveTarget];
}
