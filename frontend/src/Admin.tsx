// 2026 行政 AI 應用競賽 — 管理後台（#/admin 或 /admin）。
// 登入機制沿用 NextBit（帳密由主機注入、token 8 小時），但帳密與資料皆獨立，不與 NextBit 共用。
// 功能：作品資料（編輯／新增／刪除／交換報告順序）、活動資訊與議程、資料檢查、版本紀錄還原。

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  ExternalLink,
  History,
  ListChecks,
  LogOut,
  CalendarCog,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  FileStack,
} from 'lucide-react';
import { api, ApiError } from './api';
import type { AdminStatus, HistoryItem } from './api';
import type { AgendaItem, Booth, EventInfo, GroupId, Project } from './types';
import { safeHref } from './display';

const TOKEN_KEY = 'adminai_token';
type Tab = 'projects' | 'event' | 'status' | 'history';
type Client = ReturnType<typeof api.admin>;

export default function Admin() {
  const [token, setToken] = useState<string | null>(() => sessionStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState('');
  const client = useMemo(() => (token ? api.admin(token) : null), [token]);

  const logout = useCallback(() => {
    sessionStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUser('');
  }, []);

  useEffect(() => {
    document.title = '管理後台｜2026 行政 AI 應用競賽';
    if (!client) return;
    client
      .me()
      .then((r) => setUser(r.username))
      .catch(() => logout());
  }, [client, logout]);

  if (!client) return <Login onLogin={(t) => (sessionStorage.setItem(TOKEN_KEY, t), setToken(t))} />;
  return <Shell client={client} user={user} onLogout={logout} />;
}

// ---------------------------------------------------------------------------
// 登入
// ---------------------------------------------------------------------------
function Login({ onLogin }: { onLogin: (token: string) => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErr('');
    try {
      const r = await api.login(username, password);
      onLogin(r.token);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '無法連線，請稍後再試');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="adm-login-page">
      <form className="adm-login" onSubmit={submit} aria-labelledby="login-title">
        <p className="hero-kicker">2026 行政 AI 應用競賽</p>
        <h1 id="login-title" className="adm-login-title">管理後台</h1>
        <label className="field">
          <span className="field-label">帳號</span>
          <input autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
        </label>
        <label className="field">
          <span className="field-label">密碼</span>
          <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {err && (
          <p className="adm-error" role="alert">
            <AlertTriangle size={16} aria-hidden /> {err}
          </p>
        )}
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? '登入中…' : '登入'}
        </button>
        <a className="adm-back" href="#/">
          回到展覽網站
        </a>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 外框與分頁
// ---------------------------------------------------------------------------
const TABS: { id: Tab; label: string; icon: ReactNode }[] = [
  { id: 'projects', label: '作品資料', icon: <FileStack size={17} aria-hidden /> },
  { id: 'event', label: '活動與議程', icon: <CalendarCog size={17} aria-hidden /> },
  { id: 'status', label: '資料檢查', icon: <ListChecks size={17} aria-hidden /> },
  { id: 'history', label: '版本紀錄', icon: <History size={17} aria-hidden /> },
];

function Shell({ client, user, onLogout }: { client: Client; user: string; onLogout: () => void }) {
  const [tab, setTab] = useState<Tab>('projects');
  const [flash, setFlash] = useState<{ kind: 'ok' | 'err'; text: string; errors?: string[] } | null>(null);

  const report = useCallback(
    (e: unknown) => {
      if (e instanceof ApiError && e.status === 401) {
        onLogout();
        return;
      }
      setFlash({
        kind: 'err',
        text: e instanceof ApiError ? e.message : '操作失敗，請稍後再試',
        errors: e instanceof ApiError ? e.errors : [],
      });
    },
    [onLogout],
  );
  const ok = useCallback((text: string) => setFlash({ kind: 'ok', text }), []);

  return (
    <div className="adm">
      <header className="topbar">
        <div className="topbar-inner">
          <span className="brand">
            <span className="brand-text">行政 AI 競賽｜管理後台</span>
          </span>
          <div className="adm-user">
            <a className="btn btn-ghost" href="#/" target="_blank" rel="noopener">
              <ExternalLink size={15} aria-hidden /> 檢視網站
            </a>
            <span className="adm-user-name">{user}</span>
            <button type="button" className="btn btn-ghost" onClick={onLogout}>
              <LogOut size={15} aria-hidden /> 登出
            </button>
          </div>
        </div>
      </header>

      <main className="adm-main">
        <nav className="adm-tabs" aria-label="管理功能">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`adm-tab${tab === t.id ? ' is-active' : ''}`}
              aria-current={tab === t.id ? 'page' : undefined}
              onClick={() => {
                setTab(t.id);
                setFlash(null);
              }}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </nav>

        {flash && (
          <div className={`adm-flash adm-flash--${flash.kind}`} role={flash.kind === 'err' ? 'alert' : 'status'}>
            <p>
              {flash.kind === 'ok' ? <CheckCircle2 size={17} aria-hidden /> : <AlertTriangle size={17} aria-hidden />}
              {flash.text}
            </p>
            {flash.errors && flash.errors.length > 0 && (
              <ul>
                {flash.errors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            )}
            <button type="button" className="link-btn" onClick={() => setFlash(null)}>
              關閉
            </button>
          </div>
        )}

        {tab === 'projects' && <ProjectsPanel client={client} onError={report} onOk={ok} />}
        {tab === 'event' && <EventPanel client={client} onError={report} onOk={ok} />}
        {tab === 'status' && <StatusPanel client={client} onError={report} />}
        {tab === 'history' && <HistoryPanel client={client} onError={report} onOk={ok} />}
      </main>
    </div>
  );
}

interface PanelProps {
  client: Client;
  onError: (e: unknown) => void;
  onOk: (text: string) => void;
}

// ---------------------------------------------------------------------------
// 作品資料
// ---------------------------------------------------------------------------
const EMPTY: Project = {
  project_id: '',
  report_number: '',
  presentation_order: 0,
  booth_id: '',
  group: 'A',
  organization: '',
  short_name: '',
  project_name: '',
  short_description: '',
  poster_url: '',
  final_date: '',
  start_time: '',
  end_time: '',
  session_name: '',
  venue: '',
  demo_url: '',
};

function nextId(projects: Project[]): string {
  const n = Math.max(0, ...projects.map((p) => Number(p.project_id.replace(/\D/g, '')) || 0)) + 1;
  return `P${String(n).padStart(3, '0')}`;
}

function ProjectsPanel({ client, onError, onOk }: PanelProps) {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [booths, setBooths] = useState<Booth[]>([]);
  const [event, setEvent] = useState<EventInfo | null>(null);
  const [editing, setEditing] = useState<{ draft: Project; isNew: boolean; original: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [swapA, setSwapA] = useState('');
  const [swapB, setSwapB] = useState('');
  const [swapKind, setSwapKind] = useState<'order' | 'booth'>('order');

  const load = useCallback(async () => {
    try {
      const [ps, bs, ev] = await Promise.all([client.projects(), api.getBooths(), client.event()]);
      setProjects(ps);
      setBooths(bs);
      setEvent(ev);
      return ps;
    } catch (e) {
      onError(e);
      return null;
    }
  }, [client, onError]);

  useEffect(() => {
    load();
  }, [load]);

  const dirty = editing ? JSON.stringify(editing.draft) !== editing.original : false;
  const open = (draft: Project, isNew: boolean) => {
    if (dirty && !window.confirm('目前的修改尚未儲存，確定要放棄？')) return;
    setEditing({ draft, isNew, original: JSON.stringify(draft) });
    // 窄螢幕編輯區在清單下方：開啟後捲到編輯區。
    if (!window.matchMedia('(min-width: 1100px)').matches) {
      window.setTimeout(() => document.getElementById('editor-title')?.scrollIntoView({ block: 'start' }), 50);
    }
  };

  const save = async () => {
    if (!editing || busy) return;
    setBusy(true);
    try {
      const d = { ...editing.draft, presentation_order: Number(editing.draft.presentation_order) || 0 };
      // 展架已被其他作品使用：確認後兩件作品互換展架（展架全滿時唯一的換位方式）。
      const before = projects?.find((p) => p.project_id === d.project_id);
      const other =
        !editing.isNew && before && before.booth_id !== d.booth_id
          ? projects?.find((p) => p.project_id !== d.project_id && p.booth_id === d.booth_id)
          : undefined;
      if (other && !window.confirm(`展架 ${d.booth_id} 目前由 ${other.report_number}（${other.short_name || other.project_name}）使用。\n儲存後兩件作品互換展架：${other.report_number} 改到 ${before!.booth_id}。確定？`)) {
        return;
      }
      const saved = editing.isNew ? await client.createProject(d) : await client.updateProject(d, !!other);
      await load();
      setEditing({ draft: saved, isNew: false, original: JSON.stringify(saved) });
      onOk(
        other
          ? `已儲存 ${saved.project_id}（${saved.report_number}）：與 ${other.report_number} 互換展架（${saved.booth_id} ⇄ ${before!.booth_id}），網站已更新。`
          : `已儲存 ${saved.project_id}（${saved.report_number}），網站已更新。`,
      );
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!editing || editing.isNew || busy) return;
    const p = editing.draft;
    if (!window.confirm(`確定刪除 ${p.project_id}（${p.report_number}）${p.short_name || p.project_name}？\n刪除後可於「版本紀錄」還原。`)) return;
    setBusy(true);
    try {
      await client.deleteProject(p.project_id);
      setEditing(null);
      await load();
      onOk(`已刪除 ${p.project_id}。`);
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  };

  const swap = async () => {
    if (!swapA || !swapB || busy) return;
    setBusy(true);
    try {
      await client.swap(swapA, swapB, swapKind);
      const ps = await load();
      setSwapA('');
      setSwapB('');
      setEditing(null);
      const a = ps?.find((p) => p.project_id === swapA);
      const b = ps?.find((p) => p.project_id === swapB);
      onOk(
        swapKind === 'booth'
          ? `已交換展架：${a?.report_number} → ${a?.booth_id}、${b?.report_number} → ${b?.booth_id}（報告編號、時段、海報不變）。`
          : `已交換報告順序：${swapA} → ${a?.report_number}、${swapB} → ${b?.report_number}（展架、海報不變）。`,
      );
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  };

  if (!projects || !event) return <p className="adm-loading" role="status">載入中…</p>;
  const groupA = projects.find((p) => p.project_id === swapA)?.group;

  return (
    <div className="adm-split">
      <section className="adm-pane" aria-labelledby="plist-title">
        <div className="adm-pane-head">
          <h2 id="plist-title" className="adm-h2">作品（{projects.length}）</h2>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() =>
              open(
                {
                  ...EMPTY,
                  project_id: nextId(projects),
                  presentation_order: projects.length + 1,
                  final_date: event.final.date,
                  venue: event.final.venue,
                },
                true,
              )
            }
          >
            <Plus size={16} aria-hidden /> 新增作品
          </button>
        </div>
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">編號</th>
                <th scope="col">作品／單位</th>
                <th scope="col">展架</th>
                <th scope="col">時段</th>
                <th scope="col">海報</th>
              </tr>
            </thead>
            <tbody>
              {projects.map((p) => (
                <tr key={p.project_id} className={editing?.draft.project_id === p.project_id && !editing.isNew ? 'is-selected' : ''}>
                  <td>
                    <button type="button" className={`report-no g-${p.group}`} onClick={() => open(p, false)} aria-label={`編輯 ${p.report_number}`}>
                      {p.report_number}
                    </button>
                    <span className="adm-pid">{p.project_id}</span>
                  </td>
                  <td>
                    <button type="button" className="adm-cell-btn" onClick={() => open(p, false)}>
                      <span className="row-title">{p.short_name || p.project_name}</span>
                      <span className="row-meta">{p.organization}</span>
                    </button>
                  </td>
                  <td className="tabular">{p.booth_id}</td>
                  <td className="tabular">{p.start_time ? `${p.start_time}–${p.end_time}` : <span className="is-pending">待確認</span>}</td>
                  <td>{safeHref(p.poster_url) ? <span className="adm-badge adm-badge--ok">已提供</span> : <span className="adm-badge">待補</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <fieldset className="adm-swap">
          <legend className="adm-h3">
            <ArrowLeftRight size={16} aria-hidden /> 交換兩件作品
          </legend>
          <div className="adm-seg" role="radiogroup" aria-label="交換項目">
            {(
              [
                ['order', '報告順序'],
                ['booth', '展架位置'],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className={`adm-seg-opt${swapKind === k ? ' is-on' : ''}`}>
                <input
                  type="radio"
                  name="swap-kind"
                  value={k}
                  checked={swapKind === k}
                  onChange={() => (setSwapKind(k), setSwapB(''))}
                />
                {label}
              </label>
            ))}
          </div>
          <p className="adm-help">
            {swapKind === 'booth'
              ? '只交換兩件作品的展架位置（可跨組）；報告編號、時段、海報不變。'
              : '交換兩件同組作品的報告編號、發表順序與時段；作品、展架、海報不變。'}
          </p>
          <div className="adm-swap-row">
            <label className="field field--inline">
              <span className="sr-only">作品 1</span>
              <select value={swapA} onChange={(e) => (setSwapA(e.target.value), setSwapB(''))}>
                <option value="">選擇作品 1</option>
                {projects.map((p) => (
                  <option key={p.project_id} value={p.project_id}>
                    {p.report_number}｜{swapKind === 'booth' ? `${p.booth_id}｜` : ''}{p.short_name || p.project_name}
                  </option>
                ))}
              </select>
            </label>
            <ArrowLeftRight size={16} aria-hidden className="adm-swap-icon" />
            <label className="field field--inline">
              <span className="sr-only">作品 2</span>
              <select value={swapB} onChange={(e) => setSwapB(e.target.value)} disabled={!swapA}>
                <option value="">選擇作品 2</option>
                {projects
                  .filter((p) => (swapKind === 'booth' || p.group === groupA) && p.project_id !== swapA)
                  .map((p) => (
                    <option key={p.project_id} value={p.project_id}>
                      {p.report_number}｜{swapKind === 'booth' ? `${p.booth_id}｜` : ''}{p.short_name || p.project_name}
                    </option>
                  ))}
              </select>
            </label>
            <button type="button" className="btn btn-secondary btn-sm" disabled={!swapA || !swapB || busy} onClick={swap}>
              交換
            </button>
          </div>
        </fieldset>
      </section>

      <section className="adm-pane" aria-labelledby="editor-title">
        {editing ? (
          <ProjectEditor
            draft={editing.draft}
            isNew={editing.isNew}
            dirty={dirty}
            busy={busy}
            booths={booths}
            projects={projects}
            event={event}
            onChange={(draft) => setEditing({ ...editing, draft })}
            onSave={save}
            onDelete={remove}
            onCancel={() => {
              if (dirty && !window.confirm('目前的修改尚未儲存，確定要放棄？')) return;
              setEditing(null);
            }}
          />
        ) : (
          <div className="adm-empty">
            <h2 id="editor-title" className="adm-h2">編輯作品</h2>
            <p>從左側清單選擇作品編輯，或按「新增作品」。</p>
            <p className="adm-help">儲存前會自動檢查資料（重複編號、展架衝突、時段重疊等），並保留舊版本可還原。</p>
          </div>
        )}
      </section>
    </div>
  );
}

function Field({ label, hint, children, wide }: { label: string; hint?: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`field${wide ? ' field--wide' : ''}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

function ProjectEditor({
  draft,
  isNew,
  dirty,
  busy,
  booths,
  projects,
  event,
  onChange,
  onSave,
  onDelete,
  onCancel,
}: {
  draft: Project;
  isNew: boolean;
  dirty: boolean;
  busy: boolean;
  booths: Booth[];
  projects: Project[];
  event: EventInfo;
  onChange: (p: Project) => void;
  onSave: () => void;
  onDelete: () => void;
  onCancel: () => void;
}) {
  const set = <K extends keyof Project>(k: K, v: Project[K]) => onChange({ ...draft, [k]: v });
  const text = (k: keyof Project) => ({
    value: String(draft[k] ?? ''),
    onChange: (e: { target: { value: string } }) => set(k, e.target.value as never),
  });
  const occupant = (bid: string) => projects.find((p) => p.booth_id === bid && p.project_id !== draft.project_id);
  const sessions = [...new Set(event.agenda.map((a) => a.session_name).filter(Boolean))] as string[];

  return (
    <form
      className="adm-editor"
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
    >
      <div className="adm-pane-head">
        <h2 id="editor-title" className="adm-h2">
          {isNew ? '新增作品' : `編輯 ${draft.report_number || draft.project_id}`}
          {dirty && <span className="adm-dirty">未儲存</span>}
        </h2>
      </div>

      <h3 className="adm-h3">基本資料</h3>
      <div className="adm-grid">
        <Field label="固定作品 ID" hint={isNew ? '格式 P001；發布後不可變更' : '固定不可變更'}>
          <input {...text('project_id')} readOnly={!isNew} required pattern="[Pp]\d{3}" />
        </Field>
        <Field label="組別">
          <select value={draft.group} onChange={(e) => set('group', e.target.value as GroupId)}>
            {(Object.keys(event.groups) as GroupId[]).map((g) => (
              <option key={g} value={g}>
                {event.groups[g].label}｜{event.groups[g].name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="報告編號" hint="開頭須與組別相同，例如 A01">
          <input {...text('report_number')} required pattern="[ABab]\d{2}" />
        </Field>
        <Field label="發表順序">
          <input type="number" min={1} value={draft.presentation_order || ''} onChange={(e) => set('presentation_order', Number(e.target.value))} required />
        </Field>
        <Field label="展架位置" hint={isNew ? '左側 L01–L08、右側 R01–R07（皆由上而下）' : '選已使用的展架時，儲存後兩件作品互換展架'}>
          <select value={draft.booth_id} onChange={(e) => set('booth_id', e.target.value)} required>
            <option value="">選擇展架</option>
            {booths.map((b) => {
              const o = occupant(b.id);
              return (
                <option key={b.id} value={b.id}>
                  {b.id}
                  {o ? `（${o.report_number} 使用中${isNew ? '' : '，選此將互換'}）` : '（空）'}
                </option>
              );
            })}
          </select>
        </Field>
        <Field label="參賽單位">
          <input {...text('organization')} required />
        </Field>
        <Field label="提案簡稱" hint="平面圖與清單顯示；空白則用作品名稱" wide>
          <input {...text('short_name')} />
        </Field>
        <Field label="作品名稱" wide>
          <textarea rows={2} {...text('project_name')} required />
        </Field>
        <Field label="簡短介紹" hint="空白時網站顯示「簡介待補」；僅填經中心確認可公開的內容" wide>
          <textarea rows={4} {...text('short_description')} />
        </Field>
      </div>

      <h3 className="adm-h3">連結</h3>
      <div className="adm-grid">
        <Field label="海報 PDF 連結" hint="須以 https:// 開頭；空白顯示「海報待補」" wide>
          <input type="url" inputMode="url" placeholder="https://" {...text('poster_url')} />
        </Field>
        <Field label="Demo 連結（選填）" hint="空白則不顯示" wide>
          <input type="url" inputMode="url" placeholder="https://" {...text('demo_url')} />
        </Field>
      </div>

      <h3 className="adm-h3">決賽發表</h3>
      <div className="adm-grid">
        <Field label="決賽日期">
          <input type="date" {...text('final_date')} />
        </Field>
        <Field label="決賽地點">
          <input {...text('venue')} />
        </Field>
        <Field label="開始時間" hint="台灣時間；空白顯示「發表時段待確認」">
          <input type="time" {...text('start_time')} />
        </Field>
        <Field label="結束時間">
          <input type="time" {...text('end_time')} />
        </Field>
        <Field label="分站／區段" hint="須與「活動與議程」中的區段名稱一致" wide>
          <input list="session-list" {...text('session_name')} />
          <datalist id="session-list">
            {sessions.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </Field>
      </div>

      <div className="adm-actions">
        <button type="submit" className="btn btn-primary" disabled={busy || (!dirty && !isNew)}>
          <Save size={17} aria-hidden /> {busy ? '儲存中…' : '儲存並發布'}
        </button>
        <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>
          {dirty ? '放棄修改' : '關閉'}
        </button>
        {!isNew && (
          <button type="button" className="btn btn-danger" onClick={onDelete} disabled={busy}>
            <Trash2 size={16} aria-hidden /> 刪除
          </button>
        )}
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// 活動與議程
// ---------------------------------------------------------------------------
function EventPanel({ client, onError, onOk }: PanelProps) {
  const [ev, setEv] = useState<EventInfo | null>(null);
  const [orig, setOrig] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    client
      .event()
      .then((e) => (setEv(e), setOrig(JSON.stringify(e))))
      .catch(onError);
  }, [client, onError]);

  if (!ev) return <p className="adm-loading" role="status">載入中…</p>;
  const dirty = JSON.stringify(ev) !== orig;
  const setPath = (fn: (e: EventInfo) => void) => {
    const next = structuredClone(ev);
    fn(next);
    setEv(next);
  };
  const setAgenda = (i: number, patch: Partial<AgendaItem>) => setPath((e) => Object.assign(e.agenda[i], patch));

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const clean = structuredClone(ev);
      clean.agenda = clean.agenda.map((a) => {
        const o: AgendaItem = { start_time: a.start_time, end_time: a.end_time, title: a.title.trim() };
        if (a.kind) o.kind = a.kind;
        if (a.group) o.group = a.group;
        if (a.session_name?.trim()) o.session_name = a.session_name.trim();
        return o;
      });
      const saved = await client.updateEvent(clean);
      setEv(saved);
      setOrig(JSON.stringify(saved));
      onOk('活動資訊與議程已儲存，網站已更新。');
    } catch (err) {
      onError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="adm-pane adm-editor" onSubmit={save}>
      <div className="adm-pane-head">
        <h2 className="adm-h2">
          活動與議程 {dirty && <span className="adm-dirty">未儲存</span>}
        </h2>
      </div>

      <label className="adm-check">
        <input
          type="checkbox"
          checked={ev.booth_mapping_confirmed}
          onChange={(e) => setPath((x) => (x.booth_mapping_confirmed = e.target.checked))}
        />
        <span>
          <b>展架配置已經中心確認</b>
          <span className="field-hint">未勾選時，網站平面圖下方顯示「展架配置為暫定，實際位置以現場標示為準」。</span>
        </span>
      </label>

      <h3 className="adm-h3">活動資訊</h3>
      <div className="adm-grid">
        <Field label="活動名稱" wide>
          <input value={ev.name} onChange={(e) => setPath((x) => (x.name = e.target.value))} required />
        </Field>
        <Field label="副標">
          <input value={ev.subtitle} onChange={(e) => setPath((x) => (x.subtitle = e.target.value))} />
        </Field>
        <Field label="主辦單位">
          <input value={ev.organizer} onChange={(e) => setPath((x) => (x.organizer = e.target.value))} />
        </Field>
        <Field label="海報展開始日">
          <input type="date" value={ev.exhibition.start_date} onChange={(e) => setPath((x) => (x.exhibition.start_date = e.target.value))} required />
        </Field>
        <Field label="海報展結束日">
          <input type="date" value={ev.exhibition.end_date} onChange={(e) => setPath((x) => (x.exhibition.end_date = e.target.value))} required />
        </Field>
        <Field label="海報展地點" wide>
          <input value={ev.exhibition.venue} onChange={(e) => setPath((x) => (x.exhibition.venue = e.target.value))} />
        </Field>
        <Field label="決賽日期">
          <input type="date" value={ev.final.date} onChange={(e) => setPath((x) => (x.final.date = e.target.value))} required />
        </Field>
        <Field label="決賽地點">
          <input value={ev.final.venue} onChange={(e) => setPath((x) => (x.final.venue = e.target.value))} />
        </Field>
        <Field label="決賽開始">
          <input type="time" value={ev.final.start_time} onChange={(e) => setPath((x) => (x.final.start_time = e.target.value))} />
        </Field>
        <Field label="決賽結束">
          <input type="time" value={ev.final.end_time} onChange={(e) => setPath((x) => (x.final.end_time = e.target.value))} />
        </Field>
        {(Object.keys(ev.groups) as GroupId[]).map((g) => (
          <Field key={g} label={`${g} 組名稱`}>
            <input value={ev.groups[g].name} onChange={(e) => setPath((x) => (x.groups[g].name = e.target.value))} />
          </Field>
        ))}
      </div>

      <h3 className="adm-h3">決賽議程</h3>
      <p className="adm-help">「分站／區段」填寫後，該區段的作品會列在此段議程下（作品的區段名稱須一致）。</p>
      <div className="adm-table-wrap">
        <table className="adm-table adm-agenda">
          <thead>
            <tr>
              <th scope="col">開始</th>
              <th scope="col">結束</th>
              <th scope="col">標題</th>
              <th scope="col">組別</th>
              <th scope="col">分站／區段</th>
              <th scope="col">休息</th>
              <th scope="col">
                <span className="sr-only">操作</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {ev.agenda.map((a, i) => (
              <tr key={i}>
                <td>
                  <input type="time" aria-label={`第 ${i + 1} 列開始`} value={a.start_time} onChange={(e) => setAgenda(i, { start_time: e.target.value })} />
                </td>
                <td>
                  <input type="time" aria-label={`第 ${i + 1} 列結束`} value={a.end_time} onChange={(e) => setAgenda(i, { end_time: e.target.value })} />
                </td>
                <td>
                  <input aria-label={`第 ${i + 1} 列標題`} value={a.title} onChange={(e) => setAgenda(i, { title: e.target.value })} />
                </td>
                <td>
                  <select aria-label={`第 ${i + 1} 列組別`} value={a.group ?? ''} onChange={(e) => setAgenda(i, { group: (e.target.value || null) as GroupId | null })}>
                    <option value="">—</option>
                    <option value="A">A</option>
                    <option value="B">B</option>
                  </select>
                </td>
                <td>
                  <input aria-label={`第 ${i + 1} 列區段`} value={a.session_name ?? ''} onChange={(e) => setAgenda(i, { session_name: e.target.value })} />
                </td>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`第 ${i + 1} 列為休息時段`}
                    checked={a.kind === 'break'}
                    onChange={(e) => setAgenda(i, { kind: e.target.checked ? 'break' : null })}
                  />
                </td>
                <td>
                  <button type="button" className="icon-btn icon-btn--sm" aria-label={`刪除第 ${i + 1} 列`} onClick={() => setPath((x) => x.agenda.splice(i, 1))}>
                    <Trash2 size={15} aria-hidden />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button
        type="button"
        className="btn btn-secondary btn-sm adm-add-row"
        onClick={() => setPath((x) => x.agenda.push({ start_time: '', end_time: '', title: '' }))}
      >
        <Plus size={16} aria-hidden /> 新增議程列
      </button>

      <div className="adm-actions">
        <button type="submit" className="btn btn-primary" disabled={busy || !dirty}>
          <Save size={17} aria-hidden /> {busy ? '儲存中…' : '儲存並發布'}
        </button>
        {dirty && (
          <button type="button" className="btn btn-secondary" onClick={() => setEv(JSON.parse(orig))}>
            放棄修改
          </button>
        )}
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// 資料檢查
// ---------------------------------------------------------------------------
function StatusPanel({ client, onError }: { client: Client; onError: (e: unknown) => void }) {
  const [s, setS] = useState<AdminStatus | null>(null);
  useEffect(() => {
    client.status().then(setS).catch(onError);
  }, [client, onError]);
  if (!s) return <p className="adm-loading" role="status">載入中…</p>;
  return (
    <section className="adm-pane" aria-labelledby="status-title">
      <h2 id="status-title" className="adm-h2">資料檢查</h2>
      <dl className="adm-stats">
        <div>
          <dt>作品</dt>
          <dd className="tabular">{s.projects}</dd>
        </div>
        <div>
          <dt>展架</dt>
          <dd className="tabular">{s.booths}</dd>
        </div>
        <div>
          <dt>空展架</dt>
          <dd>{s.empty_booths.length ? s.empty_booths.join('、') : '無'}</dd>
        </div>
        <div>
          <dt>展架配置</dt>
          <dd>{s.booth_mapping_confirmed ? '已確認' : '暫定'}</dd>
        </div>
      </dl>
      <h3 className="adm-h3">錯誤（{s.errors.length}）</h3>
      {s.errors.length ? (
        <ul className="adm-issues adm-issues--err">
          {s.errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      ) : (
        <p className="adm-ok">
          <CheckCircle2 size={17} aria-hidden /> 沒有錯誤
        </p>
      )}
      <h3 className="adm-h3">待補／注意（{s.warnings.length}）</h3>
      <p className="adm-help">網站會以「待補」「待確認」顯示，不影響發布。</p>
      <ul className="adm-issues">
        {s.warnings.map((w) => (
          <li key={w}>{w}</li>
        ))}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------------------
// 版本紀錄
// ---------------------------------------------------------------------------
function HistoryPanel({ client, onError, onOk }: PanelProps) {
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => client.history().then(setItems).catch(onError), [client, onError]);
  useEffect(() => {
    load();
  }, [load]);

  const restore = async (h: HistoryItem) => {
    if (busy) return;
    if (!window.confirm(`確定將${h.file === 'projects.json' ? '作品資料' : '活動與議程'}還原到「${h.note}」之前的狀態？\n目前的資料會另存一個版本，可再還原。`)) return;
    setBusy(true);
    try {
      await client.restore(h.id);
      await load();
      onOk('已還原，網站已更新。');
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  };

  if (!items) return <p className="adm-loading" role="status">載入中…</p>;
  return (
    <section className="adm-pane" aria-labelledby="history-title">
      <h2 id="history-title" className="adm-h2">版本紀錄</h2>
      <p className="adm-help">每次儲存前會自動保留舊版本。「還原」會把資料回復到該次修改之前的狀態。</p>
      {items.length === 0 ? (
        <p className="adm-empty">尚無紀錄。</p>
      ) : (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">時間</th>
                <th scope="col">資料</th>
                <th scope="col">修改內容</th>
                <th scope="col">帳號</th>
                <th scope="col">
                  <span className="sr-only">操作</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((h) => (
                <tr key={h.id}>
                  <td className="tabular">{new Date(h.saved_at * 1000).toLocaleString('zh-TW', { hour12: false })}</td>
                  <td>{h.file === 'projects.json' ? '作品資料' : '活動與議程'}</td>
                  <td>{h.note}</td>
                  <td>{h.user}</td>
                  <td>
                    <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => restore(h)}>
                      <RotateCcw size={15} aria-hidden /> 還原
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
