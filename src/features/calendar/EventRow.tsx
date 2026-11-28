import type { Event } from '../../domain/domain';

export function EventRow({
  event,
  day,
  conflict,
  onClick,
}: {
  event: Event;
  day: string;
  conflict: boolean;
  onClick: () => void;
}) {
  const startsBefore = event.start.slice(0, 10) < day,
    endsAfter = event.end.slice(0, 10) > day;
  return (
    <button className="event-row" onClick={onClick}>
      <span className="event-time">
        {startsBefore ? '00:00' : event.start.slice(11)}
        <small>{endsAfter ? '跨日' : event.end.slice(11)}</small>
      </span>
      <span className="event-line" aria-hidden="true" />
      <span className="event-body">
        <strong>{event.title}</strong>
        <span className="event-meta">
          <span className="row-category">{event.category}</span>
          {conflict && <span className="overdue">与其他安排重叠</span>}
        </span>
        {event.note && <span className="note-preview">{event.note}</span>}
      </span>
    </button>
  );
}
