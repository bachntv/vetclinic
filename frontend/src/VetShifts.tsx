import {WeekCalendar, WeekToolbar, weekDates, weekStart} from './WeekCalendar';
import {ScheduleExceptions, WeeklyShifts, useScheduleDay} from './VetSchedule';
import {useEffect, useState} from 'react';
import type {FormEvent} from 'react';
import {Link} from 'react-router-dom';
import {api, asError} from './api';
import {useRequiredAuth} from './auth';
import type {Vet} from './types';
import {Field, Heading, LoadState, Notice, Table, ErrorNotice, localDate, useAction, useData} from './ui';

export interface VetShift {
  id: number;
  vetId: number;
  vetName: string;
  date: string;
  startsAt: string;
  endsAt: string;
}

export function useVetShifts(date: string) {
  return useData<VetShift[]>(date ? '/vet-shifts?date=' + encodeURIComponent(date) : null);
}

export function shiftHours(shift: VetShift) {
  return shift.startsAt.slice(0, 5) + '–' + shift.endsAt.slice(0, 5);
}

export function TodayVetShifts() {
  const shifts = useVetShifts(localDate());
  const day = useScheduleDay(localDate());
  return <section className="panel">
    <div className="section-heading"><h2>Bác sĩ trực hôm nay</h2><Link to="/vet-shifts">Xem lịch trực →</Link></div>
    <LoadState resource={shifts}>
      {shifts.data?.length
        ? <ul className="pet-list">{shifts.data.map(shift =>
          <li key={shift.id}><strong>{shift.vetName}</strong><span>{shiftHours(shift)}</span></li>)}</ul>
        : <p className="muted">{day.data?.closure ? 'Hôm nay phòng khám nghỉ.' : 'Hôm nay chưa có ca trực bác sĩ.'}</p>}
    </LoadState>
  </section>;
}

export default function VetShifts() {
  const {user} = useRequiredAuth();
  const admin = user.role === 'ADMIN';
  const [date, setDate] = useState(localDate);
  const [mode, setMode] = useState<'calendar' | 'day' | 'weekly'>('calendar');
  const [start,setStart] = useState(() => weekStart(localDate()));
  const day = useScheduleDay(admin ? '' : date);
  const [editing, setEditing] = useState<VetShift | 'new' | null>(null);
  const shifts = useVetShifts(mode === 'day' ? date : '');
  const vets = useData<Vet[]>(admin ? '/vets' : null);
  const action = useAction();
  const current = editing === 'new' ? null : editing;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const hours = {startsAt: String(values.get('startsAt')), endsAt: String(values.get('endsAt'))};
    await action.run(async () => {
      await api(current ? '/vet-shifts/' + current.id : '/vet-shifts', {
        method: current ? 'PUT' : 'POST',
        body: current ? hours : {...hours, date, vetId: Number(values.get('vetId'))},
      });
      setEditing(null);
      shifts.reload();
    }, 'Đã lưu ca trực.');
  }

  async function remove(shift: VetShift) {
    if (!window.confirm('Xóa ca trực ' + shiftHours(shift) + ' của ' + shift.vetName + '?')) return;
    await action.run(async () => {
      await api('/vet-shifts/' + shift.id, {method: 'DELETE'});
      setEditing(null);
      shifts.reload();
    }, 'Đã xóa ca trực.');
  }

  return <>
    <Heading title="Lịch trực bác sĩ"/>
    <div className="actions" aria-label="Chế độ lịch trực">
      <button aria-pressed={mode === 'calendar'} className={mode === 'calendar' ? 'primary' : undefined} onClick={() => {if(date)setStart(weekStart(date));setMode('calendar');}}>Thời khóa biểu</button>
      <button aria-pressed={mode === 'day'} className={mode === 'day' ? 'primary' : undefined} onClick={() => setMode('day')}>Theo ngày</button>
      {admin && <button aria-pressed={mode === 'weekly'} className={mode === 'weekly' ? 'primary' : undefined} onClick={() => setMode('weekly')}>Lịch tuần lặp lại</button>}
    </div>
    {mode === 'calendar' ? <DutyCalendar start={start} onChange={setStart} onDay={value=>{setDate(value);setEditing(null);setMode('day');}}/> : mode === 'weekly' ? <LoadState resource={vets}><WeeklyShifts vets={vets.data ?? []}/></LoadState> : <>
    <div className="filters">
      <label>Ngày trực<input type="date" value={date} disabled={action.busy} onChange={event => {
        setDate(event.target.value);
        setEditing(null);
      }}/></label>
      <button onClick={() => {setDate(localDate()); setEditing(null);}} disabled={action.busy}>Hôm nay</button>
      {admin && <button className="primary" onClick={() => setEditing('new')} disabled={!date || action.busy}>+ Thêm ca riêng ngày này</button>}
    </div>
    {admin && date && <ScheduleExceptions key={date} date={date} vets={vets.data ?? []} refresh={shifts.reload}/>}
    {!admin && day.data?.closure && <p className="panel">Phòng khám nghỉ vào ngày này.</p>}
    <Notice action={action}/>
    {editing && <form className="panel" onSubmit={save} key={current?.id ?? 'new'}>
      <h2>{current ? 'Sửa ca trực của ' + current.vetName : 'Thêm ca riêng trong ngày'}</h2>
      {!current && <p className="muted">Ca riêng thay lịch tuần của bác sĩ trong ngày đã chọn. Thêm từng ca nếu bác sĩ làm nhiều khung giờ trong ngày.</p>}
      <LoadState resource={current ? {...vets, loading: false, error: ''} : vets}>
        <fieldset className="form-grid" disabled={action.busy}>
          {!current && <Field name="vetId" label="Bác sĩ" required
            options={(vets.data ?? []).map(vet => ({value: vet.id, label: vet.name}))}/>}
          <Field name="startsAt" label="Bắt đầu" type="time" value={current?.startsAt.slice(0, 5)} required/>
          <Field name="endsAt" label="Kết thúc" type="time" value={current?.endsAt.slice(0, 5)} required/>
        </fieldset>
        <div className="actions">
          <button className="primary" disabled={action.busy || (!current && !vets.data?.length)}>Lưu ca trực</button>
          <button type="button" disabled={action.busy} onClick={() => setEditing(null)}>Hủy</button>
        </div>
      </LoadState>
    </form>}
    <LoadState resource={shifts}>
      <section className="panel">
        <Table rows={shifts.data ?? []} empty={date ? 'Chưa có ca trực bác sĩ trong ngày này.' : 'Chọn ngày để xem lịch trực.'} columns={[
          {label: 'Bác sĩ', key: 'vetName'},
          {label: 'Giờ trực', render: shiftHours},
          {label: 'Áp dụng', render: shift => shift.id < 0 ? 'Lịch tuần' : 'Ca riêng'},
          ...(admin ? [{label: 'Thao tác', render: (shift: VetShift) => shift.id < 0 ? <button onClick={() => setMode('weekly')}>Xem lịch tuần</button> : <div className="row-actions">
            <button disabled={action.busy} onClick={() => setEditing(shift)}>Sửa giờ</button>
            <button disabled={action.busy} onClick={() => remove(shift)}>Xóa</button>
          </div>}] : []),
        ]}/>
      </section>
    </LoadState>
    </>}
  </>;
}

function DutyCalendar({start,onChange,onDay}: {start: string; onChange: (date: string)=>void; onDay: (date: string)=>void}) {
  const [state, setState] = useState<{start: string; shifts: VetShift[]; closed: string[]; error: string} | null>(null);
  const [version, retry] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    setState(null);
    Promise.all(weekDates(start).map(async date => {
      const [shifts, info] = await Promise.all([
        api<VetShift[]>('/vet-shifts?date=' + date, {signal: request.signal}),
        api<{closure: unknown}>('/vet-schedule/day?date=' + date, {signal: request.signal}),
      ]);
      return {date, shifts, closed: Boolean(info.closure)};
    })).then(days => {
      if (!request.signal.aborted) setState({start, shifts: days.flatMap(day => day.shifts), closed: days.filter(day => day.closed).map(day => day.date), error: ''});
    }).catch(error => {
      if (!request.signal.aborted) setState({start, shifts: [], closed: [], error: asError(error).message});
    });
    return () => request.abort();
  }, [start, version]);
  const ready = state?.start === start ? state : null;
  return <>
    <WeekToolbar start={start} onChange={onChange}/>
    {!ready ? <p role="status" className="panel">Đang tải lịch trực…</p> : ready.error ?
      <div className="panel"><ErrorNotice error={ready.error}/><button onClick={()=>retry(value=>value+1)}>Thử lại</button></div> :
      <WeekCalendar start={start} label="Lịch trực theo tuần" closed={ready.closed} onDay={onDay} entries={ready.shifts.map(shift => ({
        id: shift.id, day: shift.date, time: shift.startsAt,
        content: <button className="week-card" type="button" data-kind={shift.id > 0 ? 'override' : 'weekly'} onClick={()=>onDay(shift.date)}>
          <strong>{shift.vetName}</strong><small>{shiftHours(shift)}{shift.id > 0 ? ' · Ca riêng' : ''}</small>
        </button>,
      }))}/>}
  </>;
}
