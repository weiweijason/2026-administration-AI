// 前端顯示規則測試：npm test
import assert from 'node:assert/strict';
import { TEXT, formatDate, matches, safeHref, scheduleOf, weekday, wrapLabel } from './src/display';
import type { Project } from './src/types';

let n = 0;
const t = (name: string, fn: () => void) => {
  fn();
  n++;
  console.log(`ok - ${name}`);
};

t('日期與星期（台灣日期，不受時區影響）', () => {
  assert.equal(weekday('2026-12-17'), '四');
  assert.equal(weekday('2026-12-18'), '五');
  assert.equal(weekday('2026-12-23'), '三');
  assert.equal(formatDate('2026-12-18'), '12/18（五）');
});

t('發表時段：有時間 / 只有區段 / 都沒有', () => {
  assert.deepEqual(scheduleOf({ start_time: '13:15', end_time: '13:24', session_name: 'S1' }), {
    kind: 'time', time: '13:15–13:24', session: 'S1',
  });
  assert.deepEqual(scheduleOf({ start_time: '', end_time: '', session_name: '績效組' }), { kind: 'session', session: '績效組' });
  assert.deepEqual(scheduleOf({ start_time: '13:15', end_time: '', session_name: '' }), { kind: 'pending' });
  assert.equal(TEXT.timePending, '發表時段待確認');
  assert.equal(TEXT.sessionOnly, '本組所屬發表區段');
});

t('海報連結：只接受 http(s)', () => {
  assert.equal(safeHref(''), null);
  assert.equal(safeHref('   '), null);
  assert.equal(safeHref('javascript:alert(1)'), null);
  assert.equal(safeHref('not a url'), null);
  assert.equal(safeHref('https://example.org/a.pdf'), 'https://example.org/a.pdf');
  assert.equal(TEXT.posterPending, '海報待補');
});

t('平面圖標籤換行', () => {
  assert.deepEqual(wrapLabel('學程智慧導引', 12, 2), ['學程智慧導引']);
  assert.deepEqual(wrapLabel('次世代新型態 AI 全域客服與 GEO 知識導航網站', 12, 2), ['次世代新型態 AI 全域客', '服與 GEO 知識導航網站']);
  const l = wrapLabel('一二三四五六七八九十一二三四五六七八九十一二三四五六七八九十', 12, 2);
  assert.equal(l.length, 2);
  assert.ok(l[1].endsWith('…'));
});

const p = {
  project_id: 'P001', report_number: 'A01', booth_id: 'L01', organization: '圖書館研究發展組',
  project_name: 'AI代理人驅動之課程大綱分析', short_name: 'AI 代理人',
} as Project;
t('搜尋：報告編號、單位、名稱', () => {
  assert.ok(matches(p, 'a01'));
  assert.ok(matches(p, '圖書館'));
  assert.ok(matches(p, '課程大綱'));
  assert.ok(!matches(p, '輿情'));
  assert.ok(matches(p, '  '));
});

console.log(`\n${n} passed`);
