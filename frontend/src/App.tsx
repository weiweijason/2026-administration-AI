// 2026 行政 AI 應用競賽互動海報展 — 主應用（單頁）。
// 版面：刊頭（活動資訊）→ 展場平面圖＋作品清單／資訊卡 → 決賽議程。
// 深連結：#/p/P001（以固定作品 ID 分享，報告編號變動不影響）。
// 管理後台：#/admin（或 /admin），獨立載入，訪客端不下載後台程式。

import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarRange, Info, Maximize2, Minus, Plus, RotateCcw, Search, Trophy, X } from 'lucide-react';
import { ExhibitMap } from './ExhibitMap';
import type { ExhibitMapHandle } from './ExhibitMap';
import { ProjectCard } from './ProjectCard';
import { useEventData } from './useEventData';
import type { EventInfo, GroupId, Project } from './types';
import { TEXT, formatDate, matches, scheduleOf, timeRange } from './display';

const GROUP_IDS: GroupId[] = ['A', 'B'];

function readHashProject(): string | null {
  const m = /^#\/p\/([A-Za-z0-9_-]+)$/.exec(window.location.hash);
  return m ? m[1].toUpperCase() : null;
}

function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const f = () => setOn(mq.matches);
    mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, [query]);
  return on;
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const Admin = lazy(() => import('./Admin'));

function useIsAdminRoute(): boolean {
  const [on, setOn] = useState(() => window.location.hash.startsWith('#/admin'));
  useEffect(() => {
    const f = () => setOn(window.location.hash.startsWith('#/admin'));
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  return on;
}

export default function App() {
  const admin = useIsAdminRoute();
  if (admin) {
    return (
      <Suspense fallback={<p className="adm-loading">載入管理後台…</p>}>
        <Admin />
      </Suspense>
    );
  }
  return <Exhibition />;
}

function Exhibition() {
  const { event, booths, projects, status, projectByBooth, projectById, reload } = useEventData();
  const desktop = useMedia('(min-width: 1024px)');
  const [selectedId, setSelectedId] = useState<string | null>(readHashProject);
  const [query, setQuery] = useState('');
  const [showsNames, setShowsNames] = useState(false);
  const mapRef = useRef<ExhibitMapHandle>(null);
  const mapSectionRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const pendingFocus = useRef<{ scroll: boolean } | null>(null);

  useEffect(() => {
    document.title = '2026 行政 AI 應用競賽｜互動海報展';
  }, []);

  const selected = selectedId ? projectById.get(selectedId) ?? null : null;
  const index = selected ? projects.indexOf(selected) : -1;
  const prev = index > 0 ? projects[index - 1] : null;
  const next = index >= 0 && index < projects.length - 1 ? projects[index + 1] : null;

  // 網址同步（replaceState：切換作品不堆疊瀏覽紀錄）。
  useEffect(() => {
    const want = selectedId ? `#/p/${selectedId}` : '';
    if (window.location.hash !== want && (selectedId || window.location.hash.startsWith('#/p/'))) {
      history.replaceState(null, '', want || window.location.pathname + window.location.search);
    }
  }, [selectedId]);
  useEffect(() => {
    const f = () => {
      const id = readHashProject();
      if (id) {
        pendingFocus.current = { scroll: true };
        setSelectedId(id);
      }
    };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  // 深連結開啟時：資料載入後定位。
  useEffect(() => {
    if (status === 'ready' && selectedId && !pendingFocus.current) pendingFocus.current = { scroll: true };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  const select = useCallback((p: Project | null, opts: { fromMap?: boolean } = {}) => {
    if (p && !returnFocus.current) returnFocus.current = document.activeElement as HTMLElement | null;
    pendingFocus.current = p ? { scroll: !opts.fromMap } : null;
    setSelectedId(p ? p.project_id : null);
  }, []);

  const close = useCallback(() => {
    setSelectedId(null);
    const el = returnFocus.current;
    returnFocus.current = null;
    if (el && document.contains(el)) el.focus({ preventScroll: true });
  }, []);

  const onMapSelect = useCallback(
    (boothId: string | null) => {
      if (!boothId) return close();
      const p = projectByBooth.get(boothId);
      if (p) select(p, { fromMap: true });
    },
    [projectByBooth, select, close],
  );

  // 選取後：（必要時）捲到地圖 → 展架移到未被資訊卡遮住的區域 → 焦點移到資訊卡標題。
  useEffect(() => {
    const req = pendingFocus.current;
    if (!selected || !req || status !== 'ready') return;
    pendingFocus.current = null;
    let t = 0;
    const run = () => {
      let inset = 0;
      if (!desktop && sheetRef.current && mapSectionRef.current) {
        const sheetTop = sheetRef.current.getBoundingClientRect().top;
        const mapBox = mapSectionRef.current.querySelector('.map-canvas')?.getBoundingClientRect();
        if (mapBox) inset = Math.max(0, mapBox.bottom - sheetTop);
      }
      mapRef.current?.focusBooth(selected.booth_id, { bottomInset: inset });
      titleRef.current?.focus({ preventScroll: true });
    };
    // 手機一律把地圖對齊頂部列下方（資訊卡占下半部，展架才能落在可見區）。
    // 手機對齊地圖框（圖例與標題捲到頂部列後方），讓地圖工具與展架都在資訊卡上方。
    const target = desktop ? mapSectionRef.current : mapSectionRef.current?.querySelector<HTMLElement>('.map-frame');
    if ((req.scroll || !desktop) && target) {
      const box = target.getBoundingClientRect();
      const needs = desktop ? box.top < 0 || box.top > window.innerHeight * 0.5 : Math.abs(box.top - 64) > 8;
      if (needs) {
        target.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
        t = window.setTimeout(run, reducedMotion() ? 30 : 420);
        return () => window.clearTimeout(t);
      }
    }
    const r = requestAnimationFrame(run);
    return () => cancelAnimationFrame(r);
  }, [selected, desktop, status]);

  // Esc 關閉資訊卡。
  useEffect(() => {
    if (!selected) return;
    const f = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [selected, close]);

  const backToMap = useCallback(() => {
    setSelectedId(null);
    returnFocus.current = null;
    mapSectionRef.current?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
    requestAnimationFrame(() => {
      mapRef.current?.reset();
      mapSectionRef.current?.querySelector<SVGElement>('.map-svg')?.focus({ preventScroll: true });
    });
  }, []);

  const matchIds = useMemo(() => {
    if (!query.trim()) return null;
    return new Set(projects.filter((p) => matches(p, query)).map((p) => p.booth_id));
  }, [projects, query]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { A: 0, B: 0 };
    for (const p of projects) c[p.group] = (c[p.group] ?? 0) + 1;
    return c;
  }, [projects]);

  const list = (
    <ProjectList
      projects={projects}
      event={event}
      query={query}
      setQuery={setQuery}
      selectedId={selectedId}
      onPick={(p) => select(p)}
      status={status}
    />
  );

  return (
    <div className="page">
      <a className="skip-link" href="#exhibit">
        跳至展場平面圖
      </a>
      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="#top" aria-label="回到頁首">
            <BrandMark />
            <span className="brand-text">
              <span className="brand-year">2026</span> 行政 AI 應用競賽
            </span>
          </a>
          <nav className="topnav" aria-label="頁面導覽">
            <a href="#exhibit">展場</a>
            <a href="#projects">作品</a>
            <a href="#agenda">
              <span className="nav-long">決賽</span>議程
            </a>
          </nav>
        </div>
      </header>

      <main id="top">
        <Hero event={event} counts={counts} status={status} />

        <section id="exhibit" className="section exhibit" aria-labelledby="exhibit-title" ref={mapSectionRef}>
          <div className="exhibit-grid">
            <div className="map-col">
              <div className="section-head">
                <p className="section-index">01</p>
                <div>
                  <h2 id="exhibit-title" className="section-title">展場平面圖</h2>
                  <p className="section-sub">{event ? event.exhibition.venue : '行政大樓 2 樓'}｜點選展架查看作品</p>
                </div>
              </div>

              <div className="map-card">
                <div className="map-legend" aria-label="圖例">
                  {GROUP_IDS.map((g) => (
                    <span key={g} className="legend-item">
                      <i className={`legend-swatch g-${g}`} aria-hidden>
                        {g}
                      </i>
                      {event?.groups[g]?.label ?? `${g} 組`}・{event?.groups[g]?.name ?? ''}
                    </span>
                  ))}
                  <span className="legend-item">
                    <i className="legend-swatch legend-selected" aria-hidden />
                    選取中
                  </span>
                </div>

                <div className="map-frame">
                  {status === 'ready' && (
                    <ExhibitMap
                      ref={mapRef}
                      booths={booths}
                      projectByBooth={projectByBooth}
                      selectedBoothId={selected?.booth_id ?? null}
                      onSelect={onMapSelect}
                      matchIds={matchIds}
                      onScaleChange={setShowsNames}
                    />
                  )}
                  {status === 'loading' && <div className="map-state" role="status">展場資料載入中…</div>}
                  {status === 'error' && (
                    <div className="map-state" role="alert">
                      <p>暫時無法取得展場資料。</p>
                      <button type="button" className="btn btn-secondary" onClick={reload}>
                        重新載入
                      </button>
                    </div>
                  )}
                  {status === 'ready' && (
                    <div className="map-tools" role="toolbar" aria-label="平面圖工具">
                      <button type="button" className="tool-btn" onClick={() => mapRef.current?.zoomBy(1.4)} aria-label="放大">
                        <Plus size={20} aria-hidden />
                      </button>
                      <button type="button" className="tool-btn" onClick={() => mapRef.current?.zoomBy(1 / 1.4)} aria-label="縮小">
                        <Minus size={20} aria-hidden />
                      </button>
                      <button type="button" className="tool-btn" onClick={() => mapRef.current?.reset()} aria-label="重置平面圖（顯示全場）">
                        <RotateCcw size={18} aria-hidden />
                      </button>
                    </div>
                  )}
                  {status === 'ready' && !showsNames && (
                    <p className="map-hint" aria-hidden>
                      <Maximize2 size={13} aria-hidden /> {desktop ? '滾輪或 ＋ 放大顯示作品名稱' : '雙指放大顯示作品名稱'}
                    </p>
                  )}
                </div>

                {event && !event.booth_mapping_confirmed && (
                  <p className="map-note">
                    <Info size={14} aria-hidden /> 展架配置為暫定，實際位置以現場標示為準。
                  </p>
                )}
              </div>
            </div>

            <aside className="side-col" aria-label={selected && desktop ? '作品資訊' : '參賽作品'}>
              {desktop && selected && event ? (
                <ProjectCard
                  ref={titleRef}
                  project={selected}
                  event={event}
                  prev={prev}
                  next={next}
                  onSelect={(p) => select(p)}
                  onClose={close}
                  onBackToMap={backToMap}
                />
              ) : (
                desktop && list
              )}
            </aside>
          </div>
        </section>

        {!desktop && <div className="section">{list}</div>}

        <Agenda event={event} projects={projects} selectedId={selectedId} onPick={(p) => select(p)} />
      </main>

      <footer className="footer">
        <p>
          {event?.organizer ?? '國立政治大學'}｜{event?.name ?? '2026 行政 AI 應用競賽'}
        </p>
        <p>所有時間為台灣時間（UTC+8）。活動資訊以主辦單位最終公告為準。</p>
      </footer>

      {!desktop && selected && event && (
        <div className="sheet" ref={sheetRef}>
          <ProjectCard
            ref={titleRef}
            project={selected}
            event={event}
            prev={prev}
            next={next}
            onSelect={(p) => select(p, { fromMap: true })}
            onClose={close}
            onBackToMap={backToMap}
          />
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden>
      <rect x="1.5" y="1.5" width="29" height="29" rx="7" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M9 22.5 L13.6 9.5 L18.2 22.5 M10.8 18 H16.4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M22.4 9.5 V22.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function Hero({ event, counts, status }: { event: EventInfo | null; counts: Record<string, number>; status: string }) {
  const ex = event?.exhibition;
  const fi = event?.final;
  return (
    <section className="hero" aria-labelledby="hero-title">
      <p className="hero-kicker">
        {event?.organizer ?? '國立政治大學'}
        <span aria-hidden> ／ </span>
        {event?.subtitle ?? '互動海報展'}
      </p>
      <h1 id="hero-title" className="hero-title">
        <span className="hero-year">2026</span>
        <span>行政 AI 應用競賽</span>
      </h1>
      <dl className="hero-facts" aria-busy={status === 'loading'}>
        <div className="hero-fact">
          <dt>
            <CalendarRange size={16} aria-hidden /> 海報展
          </dt>
          <dd className="hero-fact-main">{ex ? `${formatDate(ex.start_date)} – ${formatDate(ex.end_date)}` : '　'}</dd>
          <dd className="hero-fact-sub">{ex?.venue ?? '　'}</dd>
        </div>
        <div className="hero-fact">
          <dt>
            <Trophy size={16} aria-hidden /> 決賽
          </dt>
          <dd className="hero-fact-main">{fi ? `${formatDate(fi.date)} ${timeRange(fi.start_time, fi.end_time)}` : '　'}</dd>
          <dd className="hero-fact-sub">{fi?.venue ?? '　'}</dd>
        </div>
      </dl>
      {event && (
        <p className="hero-count">
          {GROUP_IDS.map((g, i) => (
            <span key={g}>
              {i > 0 && <span aria-hidden className="dot-sep">・</span>}
              <i className={`legend-swatch legend-swatch--sm g-${g}`} aria-hidden />
              {event.groups[g]?.label}・{event.groups[g]?.name} <b className="tabular">{counts[g] ?? 0}</b> 件
            </span>
          ))}
        </p>
      )}
    </section>
  );
}

function ProjectRow({ p, selected, onPick }: { p: Project; selected: boolean; onPick: (p: Project) => void }) {
  const s = scheduleOf(p);
  return (
    <li>
      <button type="button" className={`row${selected ? ' is-selected' : ''}`} aria-current={selected || undefined} onClick={() => onPick(p)}>
        <span className={`report-no g-${p.group}`}>{p.report_number}</span>
        <span className="row-main">
          <span className="row-title">{p.short_name || p.project_name}</span>
          <span className="row-meta">
            {p.organization}
            <span aria-hidden className="dot-sep">・</span>展架 {p.booth_id}
          </span>
        </span>
        <span className={`row-time tabular${s.kind === 'time' ? '' : ' is-pending'}`}>
          {s.kind === 'time' ? p.start_time : '待確認'}
        </span>
      </button>
    </li>
  );
}

function ProjectList({
  projects,
  event,
  query,
  setQuery,
  selectedId,
  onPick,
  status,
}: {
  projects: Project[];
  event: EventInfo | null;
  query: string;
  setQuery: (q: string) => void;
  selectedId: string | null;
  onPick: (p: Project) => void;
  status: string;
}) {
  const shown = projects.filter((p) => matches(p, query));
  return (
    <div id="projects" className="plist">
      <div className="section-head section-head--compact">
        <p className="section-index">02</p>
        <div>
          <h2 className="section-title">參賽作品</h2>
          <p className="section-sub">點選作品即在平面圖上標示展架</p>
        </div>
      </div>
      <label className="search">
        <Search size={18} aria-hidden />
        <span className="sr-only">搜尋作品</span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜尋報告編號、單位或作品名稱"
          enterKeyHint="search"
        />
        {query && (
          <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="清除搜尋">
            <X size={16} aria-hidden />
          </button>
        )}
      </label>
      <p className="sr-only" role="status">
        {query ? `找到 ${shown.length} 件作品` : ''}
      </p>
      {status === 'loading' && <div className="skeleton" aria-hidden />}
      {status === 'ready' && shown.length === 0 && (
        <p className="empty">
          找不到符合「{query}」的作品。
          <button type="button" className="link-btn" onClick={() => setQuery('')}>
            清除搜尋
          </button>
        </p>
      )}
      {GROUP_IDS.map((g) => {
        const items = shown.filter((p) => p.group === g);
        if (!items.length) return null;
        return (
          <section key={g} className="plist-group" aria-label={`${event?.groups[g]?.label ?? g}作品`}>
            <h3 className="plist-head">
              <i className={`legend-swatch legend-swatch--sm g-${g}`} aria-hidden />
              {event?.groups[g]?.label}
              <span className="plist-head-name">{event?.groups[g]?.name}</span>
              <span className="plist-head-count tabular">{items.length} 件</span>
            </h3>
            <ul className="rows">
              {items.map((p) => (
                <ProjectRow key={p.project_id} p={p} selected={p.project_id === selectedId} onPick={onPick} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function Agenda({
  event,
  projects,
  selectedId,
  onPick,
}: {
  event: EventInfo | null;
  projects: Project[];
  selectedId: string | null;
  onPick: (p: Project) => void;
}) {
  if (!event) return null;
  const sessions = new Set(event.agenda.map((a) => a.session_name).filter(Boolean));
  const orphans = projects.filter((p) => !p.session_name || !sessions.has(p.session_name));
  return (
    <section id="agenda" className="section agenda" aria-labelledby="agenda-title">
      <div className="section-head">
        <p className="section-index">03</p>
        <div>
          <h2 id="agenda-title" className="section-title">決賽議程</h2>
          <p className="section-sub">
            {formatDate(event.final.date)}｜{event.final.venue}
          </p>
        </div>
      </div>
      <ol className="timeline">
        {event.agenda.map((a, i) => {
          const items = a.session_name ? projects.filter((p) => p.session_name === a.session_name) : [];
          return (
            <li key={i} className={`tl-item${a.kind === 'break' ? ' is-break' : ''}${items.length ? ' has-items' : ''}`}>
              <p className="tl-time tabular">{timeRange(a.start_time, a.end_time)}</p>
              <div className="tl-body">
                <p className="tl-title">
                  {a.group && <i className={`legend-swatch legend-swatch--sm g-${a.group}`} aria-hidden />}
                  {a.title}
                  {items.length > 0 && <span className="tl-count tabular">{items.length} 組</span>}
                </p>
                {items.length > 0 && (
                  <ul className="rows rows--agenda">
                    {items.map((p) => (
                      <ProjectRow key={p.project_id} p={p} selected={p.project_id === selectedId} onPick={onPick} />
                    ))}
                  </ul>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {orphans.length > 0 && (
        <div className="agenda-pending">
          <h3 className="eyebrow">{TEXT.timePending}</h3>
          <ul className="rows">
            {orphans.map((p) => (
              <ProjectRow key={p.project_id} p={p} selected={p.project_id === selectedId} onPick={onPick} />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
