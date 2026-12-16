// 作品資訊卡：手機為底部資訊卡（不遮住地圖工具），桌機置於右欄。

import { forwardRef } from 'react';
import { ArrowLeft, ArrowRight, CalendarDays, Clock, ExternalLink, FileText, Map as MapIcon, MapPin, Rows3, X } from 'lucide-react';
import type { EventInfo, Project } from './types';
import { TEXT, formatDate, safeHref, scheduleOf } from './display';

interface Props {
  project: Project;
  event: EventInfo;
  prev: Project | null;
  next: Project | null;
  onSelect: (p: Project) => void;
  onClose: () => void;
  onBackToMap: () => void;
}

export const ProjectCard = forwardRef<HTMLHeadingElement, Props>(function ProjectCard(
  { project: p, event, prev, next, onSelect, onClose, onBackToMap },
  titleRef,
) {
  const group = event.groups[p.group];
  const poster = safeHref(p.poster_url);
  const demo = safeHref(p.demo_url);
  const sched = scheduleOf(p);
  const showAlias = p.short_name && p.short_name.replace(/\s/g, '') !== p.project_name.replace(/\s/g, '');

  return (
    <section className="card" aria-labelledby="card-title" aria-live="polite">
      <header className="card-bar">
        <span className={`report-no report-no--lg g-${p.group}`} aria-label={`報告編號 ${p.report_number}`}>
          {p.report_number}
        </span>
        <div className="card-bar-meta">
          <span className="card-group">
            {group?.label ?? p.group}｜{group?.name ?? ''}
          </span>
          <span className="card-booth">展架 {p.booth_id}</span>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="關閉資訊卡">
          <X size={20} aria-hidden />
        </button>
      </header>

      <div className="card-body">
        <p className="card-org">{p.organization}</p>
        <h2 id="card-title" className="card-title" ref={titleRef} tabIndex={-1}>
          {p.project_name}
        </h2>
        {showAlias && <p className="card-alias">簡稱｜{p.short_name}</p>}

        {p.short_description.trim() ? (
          <p className="card-desc">{p.short_description}</p>
        ) : (
          <p className="card-desc is-pending">{TEXT.descPending}</p>
        )}

        <div className="card-actions">
          {poster ? (
            <a className="btn btn-primary" href={poster} target="_blank" rel="noopener noreferrer">
              <FileText size={18} aria-hidden />
              開啟海報
              <ExternalLink size={14} aria-hidden className="btn-ext" />
              <span className="sr-only">（PDF，另開新視窗）</span>
            </a>
          ) : (
            <button type="button" className="btn btn-primary" disabled aria-disabled="true">
              <FileText size={18} aria-hidden />
              {TEXT.posterPending}
            </button>
          )}
          {demo && (
            <a className="btn btn-secondary" href={demo} target="_blank" rel="noopener noreferrer">
              Demo
              <ExternalLink size={14} aria-hidden className="btn-ext" />
              <span className="sr-only">（外部連結，另開新視窗）</span>
            </a>
          )}
        </div>

        <section className="card-final" aria-label="決賽發表資訊">
          <h3 className="eyebrow">決賽發表</h3>
          <dl className="facts">
            <div>
              <dt>
                <CalendarDays size={15} aria-hidden /> 日期
              </dt>
              <dd>{p.final_date ? formatDate(p.final_date) : '待確認'}</dd>
            </div>
            <div>
              <dt>
                <Clock size={15} aria-hidden /> 時段
              </dt>
              <dd className={sched.kind === 'time' ? 'tabular' : 'is-pending'}>
                {sched.kind === 'time' ? sched.time : TEXT.timePending}
              </dd>
            </div>
            {sched.kind !== 'pending' && sched.session && (
              <div>
                <dt>
                  <Rows3 size={15} aria-hidden /> {sched.kind === 'session' ? TEXT.sessionOnly : '分站／區段'}
                </dt>
                <dd>{sched.session}</dd>
              </div>
            )}
            <div>
              <dt>
                <MapPin size={15} aria-hidden /> 地點
              </dt>
              <dd>{p.venue || event.final.venue}</dd>
            </div>
          </dl>
        </section>
      </div>

      <nav className="card-nav" aria-label="切換作品">
        <button type="button" className="btn btn-ghost" disabled={!prev} onClick={() => prev && onSelect(prev)}>
          <ArrowLeft size={16} aria-hidden />
          <span>
            上一件{prev && <span className="card-nav-no"> {prev.report_number}</span>}
          </span>
        </button>
        <button type="button" className="btn btn-ghost card-nav-back" onClick={onBackToMap}>
          <MapIcon size={16} aria-hidden />
          返回展圖
        </button>
        <button type="button" className="btn btn-ghost" disabled={!next} onClick={() => next && onSelect(next)}>
          <span>
            下一件{next && <span className="card-nav-no"> {next.report_number}</span>}
          </span>
          <ArrowRight size={16} aria-hidden />
        </button>
      </nav>
    </section>
  );
});
