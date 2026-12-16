// 2026 行政 AI 應用競賽 API 客戶端（沿用 NextBit：同源 /api，開發時由 Vite proxy 轉發）。

import type { Booth, EventInfo, Project } from './types';

const BASE = '';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message || `HTTP ${status}`);
    this.status = status;
  }
}

async function http<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new ApiError(res.status, await res.text().catch(() => res.statusText));
  return res.json() as Promise<T>;
}

export const api = {
  health: () => http<{ status: string }>('/api/health'),
  getEvent: () => http<EventInfo>('/api/public/event'),
  getBooths: () => http<Booth[]>('/api/public/booths'),
  getProjects: () => http<Project[]>('/api/public/projects'),
};
