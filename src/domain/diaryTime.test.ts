import { expect, it } from 'vitest';
import { diaryLocalTime } from './diaryTime';

it('碎片的 UTC 存储时间显示为设备本地时间', () => {
  expect(diaryLocalTime(new Date(2026, 10, 28, 23, 45).toISOString())).toBe('23:45');
  expect(diaryLocalTime(new Date(2026, 10, 29, 0, 5).toISOString())).toBe('00:05');
});
it('旧备份中的无效碎片时间不使页面崩溃', () => {
  expect(diaryLocalTime('invalid')).toBe('');
});
