// 行政大樓 2 樓展場幾何（依主辦提供「2026行政AI競賽_展場平面圖_左側8攤.png」，1680×2197 px）。
// 座標單位＝原圖像素 ÷ 10；展架座標來自 data/booths.json，此檔只描述非展架的場地元素。
// 直式平面：上方為展場內側，下方為大門口；左側外為走道，右側外為旋轉樓梯。

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 地圖內容範圍（含外側「走道」「旋轉樓梯」標示）。 */
export const CONTENT: Rect = { x: 0, y: 12, w: 168, h: 206 };

/** 展廳外框。 */
export const HALL: Rect = { x: 12.2, y: 18.6, w: 143.5, h: 193.3 };

/** 四角柱位。 */
export const PILLARS: Rect[] = [
  { x: 18.1, y: 18.6, w: 10.9, h: 10.8 },
  { x: 139.1, y: 18.6, w: 10.9, h: 10.8 },
  { x: 12.2, y: 195.2, w: 16.8, h: 16.7 },
  { x: 139.1, y: 195.2, w: 16.6, h: 16.7 },
];

/** 上方四格設施（原圖未標示用途，僅依原圖繪製外形）。 */
export const TOP_FIXTURE = { x: 50.9, y: 24.7, w: 66.3, h: 8.5, cells: 4, baseY: 34.1, baseX1: 50.2, baseX2: 117.9 };

/** 壁插。 */
export const OUTLETS = [
  { x: 19.3, y: 193.5 },
  { x: 147.8, y: 193.5 },
];

/** 大門口（下方中央）。 */
export const ENTRANCE = { x1: 62, x2: 106, y: HALL.y + HALL.h, labelX: 84, labelY: 203.5 };

/** 外側標示。 */
export const OUTSIDE_LABELS = [
  { text: '走道', x: 6.2, y: 74 },
  { text: '旋轉樓梯', x: 161.6, y: 66.5 },
];

/** 作品名稱標籤與展架間距、可用寬度（字寬單位，全形 1）。 */
export const LABEL_GAP = 2.4;
export const LABEL_MAX_UNITS = 12;
