// 顯示規則（純函式，供元件與 test_display.ts 使用）。
// 時間一律為台灣時間，直接顯示資料中的 HH:MM，不做時區換算、不自行推算。

import type { Project } from './types';

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

/** 'YYYY-MM-DD' → Date（以日期本身計算星期，不受瀏覽器時區影響）。 */
function parseDate(d: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (!m) return null;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
}

export function weekday(d: string): string {
  const dt = parseDate(d);
  return dt ? WEEKDAYS[dt.getUTCDay()] : '';
}

/** 2026-12-17 → 12/17（四） */
export function formatDate(d: string): string {
  const dt = parseDate(d);
  if (!dt) return d;
  return `${dt.getUTCMonth() + 1}/${dt.getUTCDate()}（${weekday(d)}）`;
}

/** 2026-12-17 → 2026 年 12 月 17 日（四） */
export function formatDateLong(d: string): string {
  const dt = parseDate(d);
  if (!dt) return d;
  return `${dt.getUTCFullYear()} 年 ${dt.getUTCMonth() + 1} 月 ${dt.getUTCDate()} 日（${weekday(d)}）`;
}

export function timeRange(start: string, end: string): string {
  return `${start}–${end}`;
}

export type Schedule =
  | { kind: 'time'; time: string; session: string }
  | { kind: 'session'; session: string }
  | { kind: 'pending' };

/**
 * 發表時段顯示規則（需求書 5.5）：
 * - 有開始與結束時間 → 顯示時段
 * - 只有分站／區段 → 「發表時段待確認」＋「本組所屬發表區段」
 * - 都沒有 → 「發表時段待確認」
 */
export function scheduleOf(p: Pick<Project, 'start_time' | 'end_time' | 'session_name'>): Schedule {
  const session = (p.session_name || '').trim();
  if (p.start_time && p.end_time) return { kind: 'time', time: timeRange(p.start_time, p.end_time), session };
  if (session) return { kind: 'session', session };
  return { kind: 'pending' };
}

export const TEXT = {
  posterPending: '海報待補',
  timePending: '發表時段待確認',
  sessionOnly: '本組所屬發表區段',
  descPending: '簡介待補',
} as const;

/** 僅接受 http(s) 連結；其餘（空白、javascript: 等）視為未提供。 */
export function safeHref(u: string | undefined | null): string | null {
  const s = (u || '').trim();
  if (!s) return null;
  try {
    const url = new URL(s);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

/** 文字寬度（全形 1、半形 0.55），用於平面圖標籤換行。 */
function units(ch: string): number {
  return /[\u0000-ÿ]/.test(ch) ? 0.55 : 1;
}

/** 依寬度拆行；超過 maxLines 以「…」結尾。 */
export function wrapLabel(text: string, maxUnits: number, maxLines: number): string[] {
  const chars = [...text.replace(/\s+/g, ' ').trim()];
  const lines: string[] = [];
  let cur = '';
  let w = 0;
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    const u = units(c);
    if (w + u > maxUnits && cur) {
      if (lines.length === maxLines - 1) {
        lines.push(cur.replace(/[\s｜|：:（(／/]+$/, '') + '…');
        return lines;
      }
      lines.push(cur.trimEnd());
      cur = c === ' ' ? '' : c;
      w = c === ' ' ? 0 : u;
    } else {
      cur += c;
      w += u;
    }
  }
  if (cur) lines.push(cur.trimEnd());
  return lines;
}

/** 簡易搜尋：報告編號、參賽單位、作品名稱、簡稱（不分大小寫）。 */
export function matches(p: Project, q: string): boolean {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  return [p.report_number, p.organization, p.project_name, p.short_name, p.booth_id]
    .join(' ')
    .toLowerCase()
    .includes(s);
}
