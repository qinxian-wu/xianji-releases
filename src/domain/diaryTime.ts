/** Stored instants use UTC; labels and model context use the device's local clock. */
export function diaryLocalTime(at: string) {
  const date = new Date(at);
  if (!Number.isFinite(date.getTime())) return '';
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}
