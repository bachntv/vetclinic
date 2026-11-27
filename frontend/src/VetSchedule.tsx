import {addDays, WeekCalendar} from './WeekCalendar';
import {useState} from 'react';
import type {FormEvent} from 'react';
import {api} from './api';
import type {Vet} from './types';
import {Field, LoadState, Notice, useAction, useData} from './ui';

interface WeeklyShift {
  id: number;
  vetId: number;
  vetName: string;
  weekday: number;
  startsAt: string;
  endsAt: string;
}

interface DaySchedule {
  closure: {id: number; firstDay: string; lastDay: string} | null;
  daysOff: {vetId: number; vetName: string}[];
}

const weekdays = ['Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy', 'Chủ nhật'];
const vetOptions = (vets: Vet[]) => vets.map(v => ({value: v.id, label: v.name}));
const root = '/vet-schedule';

export function useScheduleDay(date: string) {
  return useData<DaySchedule>(date ? root + '/day?date=' + encodeURIComponent(date) : null);
}

export function WeeklyShifts({vets}: {vets: Vet[]}) {
  const weekly = useData<WeeklyShift[]>(root + '/weekly');
  const [editing, setEditing] = useState<WeeklyShift | null>(null);
  const [formKey, setFormKey] = useState(0);
  const action = useAction();

  function reset() {
    setEditing(null);
    setFormKey(key => key + 1);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const days = data.getAll('weekday').map(Number);
    await action.run(async () => {
      if (!days.length) throw new Error('Chọn ít nhất một thứ trong tuần.');
      await api(root + '/weekly' + (editing ? '/' + editing.id : ''), {
        method: editing ? 'PUT' : 'POST',
        body: {
          vetId: editing?.vetId ?? Number(data.get('vetId')),
          weekdays: days,
          startsAt: data.get('startsAt'),
          endsAt: data.get('endsAt'),
        },
      });
      reset();
      weekly.reload();
    }, 'Đã lưu lịch tuần.');
  }

  async function remove(shift: WeeklyShift) {
    if (!window.confirm('Xóa ca ' + weekdays[shift.weekday - 1] + ' của ' + shift.vetName + ' kể từ hôm nay?')) return;
    await action.run(async () => {
      await api(root + '/weekly/' + shift.id, {method: 'DELETE'});
      reset();
      weekly.reload();
    }, 'Đã xóa ca tuần.');
  }

  return <>
    <Notice action={action}/>
    <form className="panel" id="weekly-shift-form" key={formKey} onSubmit={save}>
      <h2>{editing ? 'Sửa ca tuần của ' + editing.vetName : 'Thêm ca lặp lại hằng tuần'}</h2>
      <fieldset disabled={action.busy}>
        <div className="form-grid">
          {!editing && <Field name="vetId" label="Bác sĩ" options={vetOptions(vets)} required/>}
          <Field name="startsAt" label="Bắt đầu" type="time" value={editing?.startsAt.slice(0, 5)} required/>
          <Field name="endsAt" label="Kết thúc" type="time" value={editing?.endsAt.slice(0, 5)} required/>
        </div>
        <fieldset className="filters">
          <legend>Lặp vào</legend>
          {weekdays.map((day, i) => <label className="checkbox" key={day}>
            <input type="checkbox" name="weekday" value={i + 1} defaultChecked={editing?.weekday === i + 1}/>{day}
          </label>)}
        </fieldset>
        <div className="actions">
          <button className="primary" disabled={!vets.length}>Lưu lịch tuần</button>
          {editing && <button type="button" onClick={reset}>Hủy sửa</button>}
        </div>
      </fieldset>
    </form>
    <LoadState resource={weekly}><section className="panel">
      <h2>Ca tuần đang áp dụng</h2>
      {!weekly.data?.length ? <p className="muted">Chưa có ca lặp lại.</p> : <WeekCalendar start="2026-01-05" template label="Lịch trực lặp lại theo tuần" entries={weekly.data.map(row=>({id:row.id,day:addDays('2026-01-05',row.weekday-1),time:row.startsAt,content:<div className="week-card"><strong>{row.vetName}</strong><small>{row.startsAt.slice(0,5)}–{row.endsAt.slice(0,5)}</small><div className="week-card-actions"><button disabled={action.busy} onClick={() => {setEditing(row);setFormKey(key => key + 1);requestAnimationFrame(()=>document.getElementById('weekly-shift-form')?.scrollIntoView({block:'nearest'}));}}>Sửa</button><button disabled={action.busy} onClick={() => remove(row)}>Xóa</button></div></div>}))}/>}
    </section></LoadState>
  </>;
}

export function ScheduleExceptions({date, vets, refresh}: {date: string; vets: Vet[]; refresh: () => void}) {
  const day = useScheduleDay(date);
  const action = useAction();
  const [form, setForm] = useState<'closure' | 'off' | null>(null);
  const closure = day.data?.closure;

  async function change(path: string, method: string, body?: unknown) {
    await action.run(async () => {
      await api(root + path, {method, body});
      setForm(null);
      day.reload();
      refresh();
    }, 'Đã cập nhật lịch nghỉ.');
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (form === 'closure') void change('/closures', 'POST', {firstDay: date, lastDay: data.get('lastDay')});
    if (form === 'off') void change('/days-off', 'PUT', {date, vetId: Number(data.get('vetId')), off: true});
  }

  return <section className="panel">
    <h2>Nghỉ / đổi ca</h2>
    <Notice action={action}/>
    <LoadState resource={day}>
      {closure && <div className="row-actions">
        <strong>Phòng khám nghỉ từ {closure.firstDay.split('-').reverse().join('/')} đến {closure.lastDay.split('-').reverse().join('/')}</strong>
        <button disabled={action.busy} onClick={() => {
          if (window.confirm('Bỏ ngày nghỉ cho toàn bộ khoảng ngày này?')) void change('/closures/' + closure.id, 'DELETE');
        }}>Bỏ kỳ nghỉ</button>
      </div>}
      {!!day.data?.daysOff.length && <ul className="pet-list">{day.data.daysOff.map(off => <li key={off.vetId}>
        <span>{off.vetName} nghỉ</span>
        <button disabled={action.busy} onClick={() => change('/days-off', 'PUT', {date, vetId: off.vetId, off: false})}>Bỏ nghỉ</button>
      </li>)}</ul>}
      {!closure && <div className="actions">
        <button disabled={action.busy} onClick={() => setForm('closure')}>Cho cả phòng khám nghỉ</button>
        <button disabled={action.busy || !vets.length} onClick={() => setForm('off')}>Cho bác sĩ nghỉ</button>
      </div>}
      {form && <form key={form} onSubmit={save}>
        <fieldset className="filters" disabled={action.busy}>
          {form === 'closure'
            ? <Field name="lastDay" label="Nghỉ đến hết ngày" type="date" min={date} value={date} required/>
            : <Field name="vetId" label="Bác sĩ nghỉ ngày đã chọn" options={vetOptions(vets)} required/>}
          <button className="primary">Lưu ngày nghỉ</button>
          <button type="button" onClick={() => setForm(null)}>Hủy</button>
        </fieldset>
      </form>}
    </LoadState>
  </section>;
}
