// 展場互動平面圖（SVG）。手勢／縮放／飛行定位邏輯沿用 NextBit FloorPlan；繪製層依行政大樓 2 樓平面圖重畫。
// 互動：單指拖曳、雙指縮放、滾輪縮放、雙擊放大、鍵盤（方向鍵 / + − / 0 重置 / Tab 選展架 / Enter 開啟 / Esc 關閉）。

import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { Booth, Project } from './types';
import {
  CONTENT,
  ENTRANCE,
  HALL,
  LABEL_GAP,
  LABEL_MAX_UNITS,
  OUTLETS,
  OUTSIDE_LABELS,
  PILLARS,
  TOP_FIXTURE,
} from './venue';
import type { Rect } from './venue';
import { wrapLabel } from './display';

export interface ExhibitMapHandle {
  /** 把展架移到可視區中央；bottomInset 為下方被資訊卡遮住的像素。 */
  focusBooth: (boothId: string, opts?: { bottomInset?: number; zoom?: number }) => void;
  reset: () => void;
  zoomBy: (factor: number) => void;
}

interface Props {
  booths: Booth[];
  projectByBooth: Map<string, Project>;
  selectedBoothId: string | null;
  onSelect: (boothId: string | null) => void;
  /** 搜尋符合的展架；null＝未搜尋。 */
  matchIds: Set<string> | null;
  onScaleChange?: (showsNames: boolean) => void;
}

const MIN_K = 0.9;
const MAX_K = 6;
/** 比例尺達此值才顯示作品簡稱（約 8.5px 字）。 */
const NAME_MIN_SCALE = 3;

interface VB {
  x: number;
  y: number;
  w: number;
  h: number;
}

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export const ExhibitMap = forwardRef<ExhibitMapHandle, Props>(function ExhibitMap(
  { booths, projectByBooth, selectedBoothId, onSelect, matchIds, onScaleChange },
  ref,
) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [vb, setVb] = useState<VB>({ ...CONTENT });
  const vbRef = useRef(vb);
  vbRef.current = vb;
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const anim = useRef<number | null>(null);
  const interacted = useRef(false);
  const insetRef = useRef(0);

  // ---- 幾何換算（沿用 NextBit） -------------------------------------------
  const fitScale = useCallback(() => {
    const { w, h } = sizeRef.current;
    return Math.min(w / (CONTENT.w + 4), h / (CONTENT.h + 4));
  }, []);

  const vbFor = useCallback((ux: number, uy: number, s: number, bottomInset = 0): VB => {
    const { w, h } = sizeRef.current;
    const cy = Math.max(80, h - bottomInset) / 2;
    return { x: ux - w / 2 / s, y: uy - cy / s, w: w / s, h: h / s };
  }, []);

  const clampVb = useCallback(
    (v: VB): VB => {
      const fs = fitScale();
      const s = sizeRef.current.w / v.w;
      let k = s / fs;
      let out = v;
      if (k < MIN_K || k > MAX_K) {
        k = Math.min(MAX_K, Math.max(MIN_K, k));
        const cx = v.x + v.w / 2;
        const cy = v.y + v.h / 2;
        const ns = fs * k;
        const w = sizeRef.current.w / ns;
        const h = sizeRef.current.h / ns;
        out = { x: cx - w / 2, y: cy - h / 2, w, h };
      }
      // 畫面中心保持在展場範圍內（垂直方向多留可視高度的 1/4，容納下方資訊卡造成的偏移）。
      const slack = out.h * 0.25;
      const cx = Math.min(CONTENT.x + CONTENT.w, Math.max(CONTENT.x, out.x + out.w / 2));
      const cy = Math.min(CONTENT.y + CONTENT.h + slack, Math.max(CONTENT.y, out.y + out.h / 2));
      return { ...out, x: cx - out.w / 2, y: cy - out.h / 2 };
    },
    [fitScale],
  );

  const stopAnim = () => {
    if (anim.current !== null) cancelAnimationFrame(anim.current);
    anim.current = null;
  };

  const animateTo = useCallback((target: VB) => {
    stopAnim();
    const from = vbRef.current;
    if (prefersReducedMotion() || from.w === 0) {
      setVb(target);
      return;
    }
    const start = performance.now();
    const dur = 280;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / dur);
      const e = 1 - Math.pow(1 - t, 3);
      setVb({
        x: from.x + (target.x - from.x) * e,
        y: from.y + (target.y - from.y) * e,
        w: from.w + (target.w - from.w) * e,
        h: from.h + (target.h - from.h) * e,
      });
      anim.current = t < 1 ? requestAnimationFrame(step) : null;
    };
    anim.current = requestAnimationFrame(step);
  }, []);

  const homeVb = useCallback(
    () => vbFor(CONTENT.x + CONTENT.w / 2, CONTENT.y + CONTENT.h / 2, fitScale()),
    [vbFor, fitScale],
  );

  const reset = useCallback(() => {
    if (!sizeRef.current.w) return;
    insetRef.current = 0;
    interacted.current = false;
    animateTo(homeVb());
  }, [animateTo, homeVb]);

  const pendingFocus = useRef<{ boothId: string; opts?: { bottomInset?: number; zoom?: number } } | null>(null);
  const boothsRef = useRef(booths);
  boothsRef.current = booths;

  const focusBooth = useCallback(
    (boothId: string, opts?: { bottomInset?: number; zoom?: number }) => {
      const b = boothsRef.current.find((x) => x.id === boothId);
      if (!b) return;
      if (!sizeRef.current.w) {
        // 尚未量到畫布尺寸（例如深連結剛載入）：量到後再定位。
        pendingFocus.current = { boothId, opts };
        return;
      }
      pendingFocus.current = null;
      interacted.current = true;
      const inset = Math.max(0, Math.min(opts?.bottomInset ?? 0, sizeRef.current.h - 120));
      insetRef.current = inset;
      const fs = fitScale();
      // 只放大到看得見作品名稱（手機約 1.6 倍；桌機原本就看得到則不放大）；已經更大則維持。
      const cur = sizeRef.current.w / vbRef.current.w;
      const s = Math.max(cur, Math.min(fs * MAX_K, NAME_MIN_SCALE * (opts?.zoom ?? 1.15)));
      // 以展架＋名稱標籤的中心為準。
      const labelShift = b.side === 'left' ? 16 : -16;
      animateTo(vbFor(b.x + b.w / 2 + labelShift, b.y + b.h / 2, s, inset));
    },
    [animateTo, fitScale, vbFor],
  );

  const focusRef = useRef(focusBooth);
  focusRef.current = focusBooth;

  const zoomAt = useCallback(
    (factor: number, px: number, py: number, base?: VB) => {
      const v = base ?? vbRef.current;
      const s = sizeRef.current.w / v.w;
      const ux = v.x + px / s;
      const uy = v.y + py / s;
      const ns = s * factor;
      const w = sizeRef.current.w / ns;
      const h = sizeRef.current.h / ns;
      return clampVb({ x: ux - px / ns, y: uy - py / ns, w, h });
    },
    [clampVb],
  );

  const zoomBy = useCallback(
    (factor: number) => {
      const { w, h } = sizeRef.current;
      interacted.current = true;
      animateTo(zoomAt(factor, w / 2, (h - insetRef.current) / 2));
    },
    [animateTo, zoomAt],
  );

  useImperativeHandle(ref, () => ({ focusBooth, reset, zoomBy }), [focusBooth, reset, zoomBy]);

  // ---- 尺寸追蹤 ------------------------------------------------------------
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      const prev = sizeRef.current;
      sizeRef.current = { w: width, h: height };
      setSize({ w: width, h: height });
      if (width > 0 && height > 0 && (!interacted.current || prev.w === 0)) {
        setVb(homeVb());
        const pf = pendingFocus.current;
        if (pf) requestAnimationFrame(() => focusRef.current(pf.boothId, pf.opts));
      } else if (prev.w > 0) {
        const v = vbRef.current;
        const s = prev.w / v.w;
        const cx = v.x + v.w / 2;
        const cy = v.y + v.h / 2;
        setVb({ x: cx - width / 2 / s, y: cy - height / 2 / s, w: width / s, h: height / s });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [homeVb]);

  // ---- 手勢（沿用 NextBit） --------------------------------------------------
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef({
    moved: false,
    startX: 0,
    startY: 0,
    target: null as string | null,
    pinchDist: 0,
    pinchVb: null as VB | null,
    pinchMid: { x: 0, y: 0 },
    lastTap: 0,
    lastTapX: 0,
    lastTapY: 0,
  });
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const localPoint = (e: { clientX: number; clientY: number }) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    stopAnim();
    const p = localPoint(e);
    pointers.current.set(e.pointerId, p);
    const g = gesture.current;
    if (pointers.current.size === 1) {
      g.moved = false;
      g.startX = p.x;
      g.startY = p.y;
      const el = (e.target as Element).closest('[data-booth]');
      g.target = el ? el.getAttribute('data-booth') : null;
    } else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      g.pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      g.pinchMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      g.pinchVb = vbRef.current;
      g.moved = true;
    }
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!pointers.current.has(e.pointerId) || !svgRef.current) return;
      const prev = pointers.current.get(e.pointerId)!;
      const p = localPoint(e);
      pointers.current.set(e.pointerId, p);
      const g = gesture.current;
      if (pointers.current.size === 1) {
        if (!g.moved && Math.hypot(p.x - g.startX, p.y - g.startY) < 6) return;
        g.moved = true;
        interacted.current = true;
        const v = vbRef.current;
        const s = sizeRef.current.w / v.w;
        setVb(clampVb({ ...v, x: v.x - (p.x - prev.x) / s, y: v.y - (p.y - prev.y) / s }));
      } else if (pointers.current.size === 2 && g.pinchVb) {
        interacted.current = true;
        const [a, b] = [...pointers.current.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const zoomed = zoomAt(dist / g.pinchDist, g.pinchMid.x, g.pinchMid.y, g.pinchVb);
        const s = sizeRef.current.w / zoomed.w;
        setVb(clampVb({ ...zoomed, x: zoomed.x - (mid.x - g.pinchMid.x) / s, y: zoomed.y - (mid.y - g.pinchMid.y) / s }));
      }
    };
    const onUp = (e: PointerEvent) => {
      if (!pointers.current.has(e.pointerId)) return;
      pointers.current.delete(e.pointerId);
      const g = gesture.current;
      if (pointers.current.size === 1) {
        g.pinchVb = null;
        return;
      }
      if (pointers.current.size > 0 || g.moved || e.type === 'pointercancel') return;
      const p = svgRef.current ? localPoint(e) : { x: 0, y: 0 };
      if (g.target) {
        onSelectRef.current(g.target);
        g.lastTap = 0;
        return;
      }
      const now = performance.now();
      if (now - g.lastTap < 320 && Math.hypot(p.x - g.lastTapX, p.y - g.lastTapY) < 30) {
        interacted.current = true;
        animateTo(zoomAt(2, p.x, p.y));
        g.lastTap = 0;
      } else {
        g.lastTap = now;
        g.lastTapX = p.x;
        g.lastTapY = p.y;
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [clampVb, zoomAt, animateTo]);

  // 滾輪縮放（非 passive，避免頁面捲動）。桌機只有在地圖上時才攔截。
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      interacted.current = true;
      stopAnim();
      const p = localPoint(e);
      setVb(zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0022)), p.x, p.y));
    };
    // 觸控點選後資訊卡會出現在手指位置：取消瀏覽器補發的 click，避免誤觸資訊卡上的按鈕（ghost click）。
    const onTouchEnd = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchend', onTouchEnd);
    };
  }, [zoomAt]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const v = vbRef.current;
    const stepU = v.w * 0.12;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-stepU, 0],
      ArrowRight: [stepU, 0],
      ArrowUp: [0, -stepU],
      ArrowDown: [0, stepU],
    };
    if (moves[e.key]) {
      e.preventDefault();
      interacted.current = true;
      const [dx, dy] = moves[e.key];
      animateTo(clampVb({ ...v, x: v.x + dx, y: v.y + dy }));
    } else if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      zoomBy(1.4);
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      zoomBy(1 / 1.4);
    } else if (e.key === '0') {
      e.preventDefault();
      reset();
    } else if (e.key === 'Escape') {
      onSelect(null);
    }
  };

  useEffect(() => () => stopAnim(), []);

  // ---- 渲染 ------------------------------------------------------------------
  const scale = size.w && vb.w ? size.w / vb.w : 1;
  const showNames = scale >= NAME_MIN_SCALE;
  useEffect(() => onScaleChange?.(showNames), [showNames, onScaleChange]);

  const boothLayer = useMemo(
    () => (
      <BoothLayer
        booths={booths}
        projectByBooth={projectByBooth}
        selectedBoothId={selectedBoothId}
        matchIds={matchIds}
        showNames={showNames}
        onSelect={onSelect}
      />
    ),
    [booths, projectByBooth, selectedBoothId, matchIds, showNames, onSelect],
  );

  return (
    <div ref={wrapRef} className="map-canvas">
      <svg
        ref={svgRef}
        viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
        preserveAspectRatio="xMidYMid meet"
        className="map-svg"
        onPointerDown={onPointerDown}
        onKeyDown={onKeyDown}
        tabIndex={0}
        role="application"
        aria-roledescription="互動平面圖"
        aria-label="行政大樓 2 樓展場平面圖。方向鍵移動、加號減號縮放、0 重置；按 Tab 依序選取展架。"
      >
        <VenueLayer />
        {boothLayer}
      </svg>
    </div>
  );
});

// ---------------------------------------------------------------------------
// 場地（靜態）
// ---------------------------------------------------------------------------
const VenueLayer = memo(function VenueLayer() {
  const H = HALL;
  const bottom = H.y + H.h;
  const walls = `M${ENTRANCE.x1} ${bottom} H${H.x} V${H.y} H${H.x + H.w} V${bottom} H${ENTRANCE.x2}`;
  const cellW = TOP_FIXTURE.w / TOP_FIXTURE.cells;
  return (
    <g>
      <defs>
        <pattern id="m-grid" width="6" height="6" patternUnits="userSpaceOnUse">
          <path d="M6 0H0V6" fill="none" stroke="var(--map-grid)" strokeWidth="0.25" />
        </pattern>
        <pattern id="m-hatch" width="2.2" height="2.2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="2.2" stroke="var(--map-pillar-line)" strokeWidth="0.7" />
        </pattern>
      </defs>

      {/* 地板 */}
      <rect x={H.x} y={H.y} width={H.w} height={H.h} fill="var(--map-floor)" />
      <rect x={H.x} y={H.y} width={H.w} height={H.h} fill="url(#m-grid)" />

      {/* 牆面（保留大門口） */}
      <path d={walls} fill="none" stroke="var(--map-wall)" strokeWidth={1.1} strokeLinejoin="round" />

      {/* 柱 */}
      {PILLARS.map((p, i) => (
        <g key={i} pointerEvents="none">
          <rect x={p.x} y={p.y} width={p.w} height={p.h} fill="var(--map-pillar)" />
          <rect x={p.x} y={p.y} width={p.w} height={p.h} fill="url(#m-hatch)" />
          <text x={p.x + p.w / 2} y={p.y + p.h / 2} textAnchor="middle" dominantBaseline="central" className="m-pillar">柱</text>
        </g>
      ))}

      {/* 上方四格設施（依原圖外形） */}
      <g pointerEvents="none">
        {Array.from({ length: TOP_FIXTURE.cells }, (_, i) => (
          <rect
            key={i}
            x={TOP_FIXTURE.x + i * cellW}
            y={TOP_FIXTURE.y}
            width={cellW}
            height={TOP_FIXTURE.h}
            fill="var(--map-fixture)"
            stroke="var(--map-fixture-line)"
            strokeWidth={0.4}
          />
        ))}
        <line
          x1={TOP_FIXTURE.baseX1}
          x2={TOP_FIXTURE.baseX2}
          y1={TOP_FIXTURE.baseY}
          y2={TOP_FIXTURE.baseY}
          stroke="var(--map-fixture-base)"
          strokeWidth={0.9}
          strokeLinecap="round"
        />
      </g>

      {/* 壁插 */}
      {OUTLETS.map((o, i) => (
        <g key={i} pointerEvents="none">
          <rect x={o.x - 1.3} y={o.y} width={2.6} height={1.6} rx={0.3} fill="var(--map-outlet)" />
          <text x={o.x} y={o.y - 1.6} textAnchor="middle" className="m-note">壁插</text>
        </g>
      ))}

      {/* 大門口 */}
      <g pointerEvents="none">
        <line x1={ENTRANCE.x1} x2={ENTRANCE.x2} y1={ENTRANCE.y} y2={ENTRANCE.y} stroke="var(--map-entrance)" strokeWidth={0.6} strokeDasharray="1.6 1.2" />
        <path
          d={`M${ENTRANCE.labelX - 3.2} ${ENTRANCE.y - 6.5} L${ENTRANCE.labelX} ${ENTRANCE.y - 10} L${ENTRANCE.labelX + 3.2} ${ENTRANCE.y - 6.5}`}
          fill="none"
          stroke="var(--map-entrance)"
          strokeWidth={0.9}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <text x={ENTRANCE.labelX} y={ENTRANCE.labelY} textAnchor="middle" className="m-entrance">大門口</text>
        <text x={ENTRANCE.labelX} y={ENTRANCE.labelY + 4.6} textAnchor="middle" className="m-note">入口</text>
      </g>

      {/* 外側標示 */}
      {OUTSIDE_LABELS.map((l) => (
        <text key={l.text} x={l.x} y={l.y} className="m-outside" style={{ writingMode: 'vertical-rl' }} textAnchor="start">
          {l.text}
        </text>
      ))}
    </g>
  );
});

// ---------------------------------------------------------------------------
// 展架
// ---------------------------------------------------------------------------
const BOARD_W = 1.2;

function hitRect(b: Booth): Rect {
  // 點擊區：展架本體＋名稱標籤區，上下延伸至相鄰間隙（手機至少約 44px 高）。
  const ext = 34;
  const x = b.side === 'left' ? b.x : b.x - ext;
  return { x, y: b.y - 1.7, w: b.w + ext, h: b.h + 3.4 };
}

const BoothLayer = memo(function BoothLayer({
  booths,
  projectByBooth,
  selectedBoothId,
  matchIds,
  showNames,
  onSelect,
}: {
  booths: Booth[];
  projectByBooth: Map<string, Project>;
  selectedBoothId: string | null;
  matchIds: Set<string> | null;
  showNames: boolean;
  onSelect: (id: string | null) => void;
}) {
  return (
    <g>
      {booths.map((b) => {
        const p = projectByBooth.get(b.id);
        const selected = b.id === selectedBoothId;
        const dim = matchIds !== null && !matchIds.has(b.id);
        const group = p?.group ?? null;
        const hr = hitRect(b);
        const boardX = b.board === 'left' ? b.x : b.x + b.w - BOARD_W;
        const cx = b.x + b.w / 2;
        const cy = b.y + b.h / 2;
        const labelX = b.side === 'left' ? b.x + b.w + LABEL_GAP : b.x - LABEL_GAP;
        const anchor = b.side === 'left' ? 'start' : 'end';
        const lines = p ? wrapLabel(p.short_name || p.project_name, LABEL_MAX_UNITS, 2) : [];
        const aria = p
          ? `展架 ${b.id}，${p.report_number}，${p.organization}，${p.short_name || p.project_name}`
          : `展架 ${b.id}，未安排作品`;
        return (
          <g
            key={b.id}
            data-booth={b.id}
            className={`m-booth${selected ? ' is-selected' : ''}${group ? ` g-${group}` : ' is-empty'}`}
            opacity={dim ? 0.28 : 1}
            role="button"
            tabIndex={0}
            aria-label={aria}
            aria-pressed={selected}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                onSelect(b.id);
              }
            }}
          >
            <rect x={hr.x} y={hr.y} width={hr.w} height={hr.h} fill="transparent" className="m-hit" />
            {selected && (
              <rect x={b.x - 1.4} y={b.y - 1.4} width={b.w + 2.8} height={b.h + 2.8} rx={1.6} className="m-ring" />
            )}
            <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={0.8} className="m-booth-body" />
            <rect x={boardX} y={b.y} width={BOARD_W} height={b.h} className="m-booth-board" />
            {p ? (
              <text x={cx + (b.board === 'left' ? 0.6 : -0.6)} y={cy} textAnchor="middle" dominantBaseline="central" className="m-num">
                {p.report_number}
              </text>
            ) : (
              <text x={cx} y={cy} textAnchor="middle" dominantBaseline="central" className="m-num-empty">
                {b.id}
              </text>
            )}
            {showNames && p && (
              <g className="m-label">
                <text x={labelX} y={cy - (lines.length - 1) * 1.9 - 3.6} textAnchor={anchor} className="m-label-booth">
                  {b.id}・{p.organization.length > 9 ? p.organization.slice(0, 9) + '…' : p.organization}
                </text>
                {lines.map((ln, i) => (
                  <text key={i} x={labelX} y={cy - (lines.length - 1) * 1.9 + i * 3.8 + 0.6} textAnchor={anchor} dominantBaseline="central" className="m-label-name">
                    {ln}
                  </text>
                ))}
              </g>
            )}
            <title>{aria}</title>
          </g>
        );
      })}
    </g>
  );
});
