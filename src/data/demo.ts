import { emptyDatabase, localDay, offsetDay, saveRecord } from '../domain/domain';

export function demoDatabase() {
  let db = emptyDatabase();
  const today = localDay();
  const entries = [
    {
      title: '整理这周的工作安排',
      category: '工作',
      due: today,
      priority: 'high',
      note: '先把最重要的三件事挑出来',
    },
    { title: '读完正在看的那一章', category: '学习', due: today, note: '给自己留一点安静的时间' },
    { title: '买点水果和牛奶', category: '生活', due: today, status: 'done' },
    { title: '准备下周的项目材料', category: '工作', due: offsetDay(today, 2) },
  ];
  entries.forEach(t => {
    db = saveRecord(db, 'task', t).db;
  });
  [
    {
      title: '整理读书笔记',
      category: '工作',
      start: `${today}T09:30`,
      end: `${today}T11:00`,
      note: '处理今天最重要的事',
      taskId: db.tasks[0].id,
    },
    {
      title: '出去走一走',
      category: '运动',
      start: `${today}T18:30`,
      end: `${today}T19:00`,
      note: '把节奏慢下来',
    },
  ].forEach(e => {
    db = saveRecord(db, 'event', e).db;
  });
  [
    { title: '早餐和咖啡', amountCents: 2450, category: '餐饮' },
    { title: '地铁', amountCents: 600, category: '交通' },
    { title: '午餐', amountCents: 3200, category: '餐饮' },
  ].forEach(t => {
    db = saveRecord(db, 'transaction', { ...t, kind: 'expense', date: today }).db;
  });
  return db;
}
