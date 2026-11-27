import type {ReactNode} from 'react';
import {localDate} from './ui';
import './week-calendar.css';

export const weekdayNames = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ nhật'];
const weekdaysShort = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

function dateAtNoon(iso: string) {
  return new Date(iso + 'T12:00:00');
}

function isoDate(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

export function addDays(iso: string, count: number) {
  const date = dateAtNoon(iso);
  date.setDate(date.getDate() + count);
  return isoDate(date);
}

export function weekStart(iso: string) {
  return addDays(iso, -((dateAtNoon(iso).getDay() + 6) % 7));
}

export const weekDates = (start: string) => weekdaysShort.map((_, index) => addDays(start, index));
const shortDate = (iso: string) => dateAtNoon(iso).toLocaleDateString('vi-VN', {day: '2-digit', month: '2-digit'});

export function WeekToolbar({start, onChange, children}: {start: string; onChange: (start: string) => void; children?: ReactNode}) {
  return <div className="week-toolbar">
    <strong aria-live="polite">{shortDate(start)} – {shortDate(addDays(start, 6))}/{start.slice(0, 4) === addDays(start, 6).slice(0, 4) ? start.slice(0, 4) : addDays(start, 6).slice(0, 4)}</strong>
    <div className="week-controls">
      <button type="button" aria-label="Tuần trước" onClick={() => onChange(addDays(start, -7))}>‹</button>
      <button type="button" onClick={() => onChange(weekStart(localDate()))}>Hôm nay</button>
      <button type="button" aria-label="Tuần sau" onClick={() => onChange(addDays(start, 7))}>›</button>
      {children}
    </div>
  </div>;
}

export interface WeekEntry {
  id: string | number;
  day: string;
  time: string;
  content: ReactNode;
}

export function WeekCalendar({start, entries, label, template = false, closed = [], onDay}: {
  start: string;
  entries: WeekEntry[];
  label: string;
  template?: boolean;
  closed?: string[];
  onDay?: (date: string) => void;
}) {
  const days = weekDates(start);
  const today = template ? '' : localDate();
  const visible = entries.filter(entry => days.includes(entry.day));
  const byHour = new Map<string, WeekEntry[]>();
  let earliest = 8;
  let latest = 17;
  for (const entry of visible) {
    const hour = Number(entry.time.slice(0, 2));
    earliest = Math.min(earliest, hour);
    latest = Math.max(latest, hour);
    const key = entry.day + '-' + hour;
    const group = byHour.get(key) ?? [];
    group.push(entry);
    byHour.set(key, group);
  }
  return <div className="week-scroll" role="region" aria-label={label} tabIndex={0}>
    <table className="week-calendar" aria-label={label}>
      <colgroup><col className="week-hour-col"/>{days.map(day => <col key={day}/>)}</colgroup>
      <thead><tr>
        <th scope="col" className="week-hour">Giờ</th>
        {days.map((day, index) => <th scope="col" key={day} className={day === today ? 'week-today' : undefined}>
          {onDay ? <button type="button" className="week-day-button" onClick={() => onDay(day)} aria-label={weekdayNames[index] + ' ' + shortDate(day)}>
            <span title={weekdayNames[index]}>{weekdaysShort[index]}</span><strong>{shortDate(day)}</strong>
          </button> : <div className="week-day-label"><span title={weekdayNames[index]}>{weekdaysShort[index]}</span>{!template && <strong>{shortDate(day)}</strong>}</div>}
          {closed.includes(day) && <small className="week-closed-label">Phòng khám nghỉ</small>}
        </th>)}
      </tr></thead>
      <tbody>
        {Array.from({length: latest - earliest + 1}, (_, index) => {
          const hour = earliest + index;
          return <tr key={hour}>
            <th scope="row" className="week-hour">{String(hour).padStart(2, '0')}:00</th>
            {days.map(day => <td key={day} className={closed.includes(day) ? 'week-closed' : day === today ? 'week-today' : undefined}>
              {(byHour.get(day + '-' + hour) ?? []).sort((a, b) => a.time.localeCompare(b.time)).map(entry =>
                <div className="week-event" key={entry.id}>{entry.content}</div>)}
            </td>)}
          </tr>;
        })}
      </tbody>
    </table>
  </div>;
}
