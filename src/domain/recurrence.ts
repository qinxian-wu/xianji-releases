export type RepeatFrequency = 'daily' | 'weekly' | 'monthly';
export function editedTaskRepeat(
  frequency: string,
  due: string,
  until: string,
  previous?: {
    due: string | null;
    repeat: { frequency: RepeatFrequency; anchorDay: number } | null;
  },
) {
  if (frequency === 'none') return null;
  if (!due) throw new Error('请先填写重复任务的截止日期');
  if (!['daily', 'weekly', 'monthly'].includes(frequency)) throw new Error('请选择有效的重复周期');
  const anchorDay =
    previous?.due === due && previous.repeat?.frequency === frequency
      ? previous.repeat.anchorDay
      : Number(due.slice(8));
  return { frequency: frequency as RepeatFrequency, anchorDay, until: until || null };
}
export function advanceOccurrence(
  day: string,
  frequency: RepeatFrequency,
  count = 1,
  anchorDay = Number(day.slice(8)),
) {
  const date = new Date(`${day}T12:00`);
  if (frequency === 'monthly') {
    date.setDate(1);
    date.setMonth(date.getMonth() + count);
    const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    date.setDate(Math.min(anchorDay, last));
  } else date.setDate(date.getDate() + count * (frequency === 'weekly' ? 7 : 1));
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
export function shiftDateTime(value: string, fromDay: string, toDay: string) {
  const days = Math.round(
    (Date.parse(toDay + 'T12:00:00Z') - Date.parse(fromDay + 'T12:00:00Z')) / 86400000,
  );
  return advanceOccurrence(value.slice(0, 10), 'daily', days) + value.slice(10);
}
