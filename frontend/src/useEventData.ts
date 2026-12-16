// 活動資料 hook：自後端讀取活動、展架、作品。失敗時顯示錯誤與重試（不以假資料代替正式資料）。

import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from './api';
import type { Booth, EventInfo, Project } from './types';

export interface EventData {
  event: EventInfo | null;
  booths: Booth[];
  projects: Project[];
  status: 'loading' | 'ready' | 'error';
}

export function useEventData() {
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const [data, setData] = useState<EventData>({ event: null, booths: [], projects: [], status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    setData((d) => ({ ...d, status: 'loading' }));
    Promise.all([api.getEvent(), api.getBooths(), api.getProjects()])
      .then(([event, booths, projects]) => {
        if (cancelled) return;
        const sorted = [...projects].sort(
          (a, b) => a.presentation_order - b.presentation_order || a.project_id.localeCompare(b.project_id),
        );
        setData({ event, booths, projects: sorted, status: 'ready' });
      })
      .catch(() => {
        if (!cancelled) setData((d) => ({ ...d, status: 'error' }));
      });
    return () => {
      cancelled = true;
    };
  }, [version]);

  /** booth_id → 作品（以固定 project_id 為準，報告編號變動不影響）。 */
  const projectByBooth = useMemo(() => {
    const m = new Map<string, Project>();
    for (const p of data.projects) m.set(p.booth_id, p);
    return m;
  }, [data.projects]);

  const projectById = useMemo(() => {
    const m = new Map<string, Project>();
    for (const p of data.projects) m.set(p.project_id, p);
    return m;
  }, [data.projects]);

  return { ...data, projectByBooth, projectById, reload };
}
