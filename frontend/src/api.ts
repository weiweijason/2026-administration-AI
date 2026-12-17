// 2026 行政 AI 應用競賽 API 客戶端（沿用 NextBit：同源 /api，開發時由 Vite proxy 轉發）。

import type { Booth, EventInfo, Project } from './types';

const BASE = '';

export class ApiError extends Error {
  status: number;
  /** 資料檢查未通過時的錯誤清單（HTTP 422）。 */
  errors: string[];
  constructor(status: number, body: string) {
    let message = body;
    let errors: string[] = [];
    try {
      const j = JSON.parse(body);
      const d = j?.detail;
      if (typeof d === 'string') message = d;
      else if (d && typeof d === 'object' && !Array.isArray(d)) {
        message = d.message ?? message;
        errors = Array.isArray(d.errors) ? d.errors : [];
      } else if (Array.isArray(d)) {
        // FastAPI 欄位驗證錯誤
        message = '欄位格式錯誤';
        errors = d.map((x: { loc?: unknown[]; msg?: string }) => `${(x.loc ?? []).slice(1).join('.')}：${x.msg ?? ''}`);
      }
    } catch {
      /* 非 JSON */
    }
    super(message || `HTTP ${status}`);
    this.status = status;
    this.errors = errors;
  }
}

async function http<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(init?.headers || {}) },
  });
  if (!res.ok) throw new ApiError(res.status, await res.text().catch(() => res.statusText));
  return res.json() as Promise<T>;
}

export const api = {
  health: () => http<{ status: string }>('/api/health'),
  getEvent: () => http<EventInfo>('/api/public/event'),
  getBooths: () => http<Booth[]>('/api/public/booths'),
  getProjects: () => http<Project[]>('/api/public/projects'),

  login: (username: string, password: string) =>
    http<{ token: string; expires_at: number; username: string }>('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  /** 管理後台（需登入 token）。 */
  admin: (token: string) => {
    const headers = { Authorization: `Bearer ${token}` };
    const json = (method: string, body?: unknown) => ({ method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    return {
      me: () => http<{ username: string }>('/api/admin/me', { headers }),
      status: () => http<AdminStatus>('/api/admin/status', { headers }),
      projects: () => http<Project[]>('/api/admin/projects', { headers }),
      createProject: (p: Project) => http<Project>('/api/admin/projects', json('POST', p)),
      updateProject: (p: Project, swapBooth = false) =>
        http<Project>(`/api/admin/projects/${encodeURIComponent(p.project_id)}${swapBooth ? '?swap_booth=true' : ''}`, json('PUT', p)),
      deleteProject: (pid: string) => http<{ deleted: string }>(`/api/admin/projects/${encodeURIComponent(pid)}`, json('DELETE')),
      swap: (a: string, b: string, kind: 'order' | 'booth' = 'order') =>
        http<{ ok: boolean }>('/api/admin/projects/swap', json('POST', { project_a: a, project_b: b, kind })),
      event: () => http<EventInfo>('/api/admin/event', { headers }),
      updateEvent: (e: EventInfo) => http<EventInfo>('/api/admin/event', json('PUT', e)),
      history: () => http<HistoryItem[]>('/api/admin/history', { headers }),
      restore: (id: string) => http<{ restored: string }>(`/api/admin/history/${encodeURIComponent(id)}/restore`, json('POST')),
    };
  },
};

export interface AdminStatus {
  projects: number;
  booths: number;
  empty_booths: string[];
  booth_mapping_confirmed: boolean;
  errors: string[];
  warnings: string[];
}

export interface HistoryItem {
  id: string;
  file: 'projects.json' | 'event.json';
  saved_at: number;
  user: string;
  note: string;
}
