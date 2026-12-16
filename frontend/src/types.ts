// 2026 行政 AI 應用競賽 前端型別（與後端 /api/public/* 及 data/*.json 對應）。

export type GroupId = 'A' | 'B';

export interface Booth {
  id: string;
  side: 'left' | 'right';
  x: number;
  y: number;
  w: number;
  h: number;
  /** 海報背板所在側（靠牆）。 */
  board: 'left' | 'right';
}

export interface Project {
  /** 固定作品 ID（P001…），不隨議程變動。 */
  project_id: string;
  /** 最新報告編號（A01…），可隨議程調整。 */
  report_number: string;
  presentation_order: number;
  booth_id: string;
  group: GroupId;
  organization: string;
  /** 提案簡稱（平面圖與清單使用）。 */
  short_name: string;
  project_name: string;
  short_description: string;
  poster_url: string;
  final_date: string;
  start_time: string;
  end_time: string;
  session_name: string;
  venue: string;
  demo_url: string;
}

export interface AgendaItem {
  start_time: string;
  end_time: string;
  title: string;
  kind?: 'break' | null;
  group?: GroupId | null;
  session_name?: string | null;
}

export interface EventInfo {
  name: string;
  subtitle: string;
  organizer: string;
  exhibition: { start_date: string; end_date: string; venue: string };
  final: { date: string; start_time: string; end_time: string; venue: string };
  groups: Record<GroupId, { label: string; name: string }>;
  booth_mapping_confirmed: boolean;
  schedule_source: string;
  agenda: AgendaItem[];
}
