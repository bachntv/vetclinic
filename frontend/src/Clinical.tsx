import {WeekCalendar, WeekToolbar, weekStart} from './WeekCalendar';
import {useScheduleDay} from './VetSchedule';
import {shiftHours, useVetShifts} from './VetShifts';
import PrescriptionPanel from './PrescriptionPanel';
import PatientIdentity from './PatientIdentity';
import { can, visitTransitions } from './permissions';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from './api';
import type {FormEvent} from 'react';
import type {Invoice,Pet,Role,Vet,Visit,VisitStatus,Prescription as PrescriptionDto,Weight,Vaccination} from './types';
import type {FieldSpec,Column} from './ui';
import { useRequiredAuth as useAuth } from './auth';
import { Badge,Field,Heading,LoadState,Notice,Table,dateTime,localDate,labels,useAction,useData,formValues,scalar } from './ui';
const petOptions=(pets:Pet[]|null)=>(pets||[]).map(p=>({value:p.id,label:`${p.name} — ${p.ownerName}`}));
const transitionText:Partial<Record<VisitStatus,string>>={CHECKED_IN:'Tiếp nhận',IN_EXAM:'Bắt đầu khám',COMPLETED:'Hoàn thành khám',CANCELLED:'Hủy lịch'};
const vetOptions=(vets:Vet[]|null)=>(vets||[]).map(v=>({value:v.id,label:v.name}));

const visitSteps: Record<VisitStatus, {status: string; guidance: string}> = {
 SCHEDULED: {status: 'Chờ tiếp nhận', guidance: 'Bộ phận tiếp nhận xác nhận khi thú cưng đến.'},
 CHECKED_IN: {status: 'Chờ bác sĩ khám', guidance: 'Bác sĩ có thể bắt đầu khám.'},
 IN_EXAM: {status: 'Đang khám', guidance: 'Bác sĩ lưu bệnh án và kê đơn nếu cần trước khi hoàn thành khám.'},
 COMPLETED: {status: 'Đã khám xong', guidance: 'Có thể chuyển lượt khám sang bộ phận thu ngân.'},
 CANCELLED: {status: 'Đã hủy', guidance: 'Lượt khám đã được hủy.'},
};

function VisitBilling({visitId}: {visitId: number}) {
 const invoices = useData<Invoice[]>('/invoices');
 const invoice = invoices.data?.find(item => item.visitId === visitId);
 const href = '/invoices?visitId=' + visitId;
 const next = invoice ? {
  DRAFT: {text: 'Hóa đơn nháp đang chờ chốt.', action: 'Mở hóa đơn nháp'},
  SENT: {text: 'Đang chờ thu tiền.', action: 'Mở hóa đơn để thu tiền'},
  PAID: {text: 'Đã thu tiền.', action: 'Xem hóa đơn đã thanh toán'},
 }[invoice.status] : {text: 'Chờ thu ngân lập hóa đơn.', action: 'Lập hóa đơn'};

 return <LoadState resource={invoices}>
  <p>{next.text}</p>
  <Link className="button" to={href + (invoice ? '&invoiceId=' + invoice.id : '&create=1')}>
   {next.action}
  </Link>
 </LoadState>;
}

function VisitWorkflow({visit, role, busy, onTransition}: {
 visit: Visit; role: Role; busy: boolean; onTransition: (status: VisitStatus) => void;
}) {
 const step = visitSteps[visit.status];
 const transitions = visitTransitions(role, visit.status);
 const billing = visit.status === 'COMPLETED' && can(role, 'invoices.manage');
 return <section className="panel" aria-label="Tiến độ lượt khám">
  <h2>{step.status}</h2>
  {billing ? <VisitBilling key={visit.id} visitId={visit.id}/> : <p>{step.guidance}</p>}
  {transitions.length > 0 && <div className="actions">
   {transitions.map(next => <button
    key={next}
    className={next === 'CANCELLED' ? undefined : 'primary'}
    disabled={busy}
    onClick={() => onTransition(next)}
   >{transitionText[next]}</button>)}
  </div>}
 </section>;
}

export function Appointments(){
 const resource=useData<Visit[]>('/appointments'),pets=useData<Pet[]>('/pets'),vets=useData<Vet[]>('/vets'),{user}=useAuth(),action=useAction();
 const[params,setParams]=useSearchParams();
 const day=params.get('day')||'',status=params.get('status')||'';
 function setDay(value:string){const next=new URLSearchParams(params);if(value)next.set('day',value);else next.delete('day');setParams(next);}
 function setStatus(value:string){const next=new URLSearchParams(params);if(value)next.set('status',value);else next.delete('status');setParams(next);}
 const [selectedWeek,setSelectedWeek]=useState(() => weekStart(localDate()));
 const start=day ? weekStart(day) : selectedWeek;
 const[editing,setEditing]=useState<Partial<Visit>|null>(null),[vet,setVet]=useState(user.role==='VET'&&user.vetId?String(user.vetId):''),[view,setView]=useState('week'),[month,setMonth]=useState(localDate().slice(0,7)),[query,setQuery]=useState(''),[walkIn,setWalkIn]=useState(false);
 const shiftDate = String(editing?.scheduledAt ?? '').slice(0, 10) || localDate();
 const shifts = useVetShifts(editing && !walkIn ? shiftDate : '');
 const scheduleDay = useScheduleDay(editing && !walkIn ? shiftDate : '');
 const bookingVets = walkIn ? vets.data : vets.data?.filter(v => shifts.data?.some(shift => shift.vetId === v.id));
 const fields:FieldSpec[]=[{name:'petId',label:'Thú cưng',type:'number',required:true,options:petOptions(pets.data)},{name:'scheduledAt',label:'Ngày giờ hẹn',type:'datetime-local',required:true},{name:'vetId',label:'Bác sĩ',type:'number',required:true,options:vetOptions(bookingVets ?? null)},{name:'chiefComplaint',label:'Lý do khám',type:'textarea',maxLength:10000}];
 const rows=(resource.data||[]).filter(v=>(!day||v.scheduledAt.startsWith(day))&&(!status||v.status===status)&&(!vet||String(v.vetId)===vet)&&(!query||v.petName.toLocaleLowerCase('vi').includes(query.toLocaleLowerCase('vi'))));
 async function save(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!editing)return;const form=e.currentTarget;await action.run(async()=>{await api(`${walkIn&&!editing.id?'/visits':'/appointments'}${editing.id?'/'+editing.id:''}`,{method:editing.id?'PUT':'POST',body:formValues(form,fields)});setEditing(null);resource.reload();});}
 const columns:Column<Visit>[]= [{label:'Thời gian',render:v=>dateTime(v.scheduledAt)},{label:'Thú cưng',render:v=><Link to={`/visits/${v.id}`}><PatientIdentity name={v.petName} species={pets.data?.find(p=>p.id===v.petId)?.species} detail={pets.data?.find(p=>p.id===v.petId)?.ownerName}/></Link>},{label:'Bác sĩ',key:'vetName'},{label:'Trạng thái',render:v=>visitSteps[v.status].status},{label:'Thao tác',render:v=><div className="row-actions"><Link to={`/visits/${v.id}`}>{v.status==='SCHEDULED'&&can(user.role,'appointments.manage')?'Mở để tiếp nhận':v.status==='CHECKED_IN'&&can(user.role,'clinical.write')?'Mở để khám':v.status==='IN_EXAM'&&can(user.role,'clinical.write')?'Tiếp tục khám':'Xem lượt khám'}</Link>{can(user.role,'appointments.manage')&&v.status==='SCHEDULED'&&<button onClick={()=>{setWalkIn(false);setEditing(v);}}>Đổi lịch</button>}</div>}];
 return <><Heading title={user.role==='VET'?'Lịch khám bệnh':'Lịch hẹn & tiếp nhận'} subtitle={user.role==='VET'?'Theo dõi bệnh nhân, mở bệnh án và thực hiện khám điều trị.':'Đặt lịch, theo dõi tiếp nhận và chuyển sang khám.'}>{can(user.role,'appointments.manage')&&<button className="primary" onClick={()=>{setWalkIn(false);setEditing({});}}>+ Đặt lịch</button>}{can(user.role,'appointments.manage')&&<button onClick={()=>{setWalkIn(true);setEditing({});}}>+ Tiếp nhận trực tiếp</button>}</Heading><Notice action={action}/>{status&&<div className="task-guidance"><strong>{status==='CHECKED_IN'?'Bệnh nhân đã đến, đang chờ bác sĩ':status==='IN_EXAM'?'Các lượt cần tiếp tục khám':status==='SCHEDULED'?'Lịch hẹn chờ xác nhận thú cưng đã đến':labels[status]}</strong><span>{status==='CHECKED_IN'?'Mở bệnh nhân rồi bấm Bắt đầu khám.':status==='IN_EXAM'?'Mở lượt khám để lưu bệnh án, kê đơn và hoàn thành khám.':status==='SCHEDULED'?'Khi thú cưng đến, mở lượt và bấm Tiếp nhận.':'Danh sách đang lọc theo trạng thái.'}</span><Link to="/appointments">Xem tất cả lịch hẹn</Link></div>}<div className="filters"><label>Tìm thú cưng<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Tên thú cưng"/></label><label>Ngày lọc<input type="date" value={day} onChange={e=>setDay(e.target.value)}/></label><label>Bác sĩ<select value={vet} onChange={e=>setVet(e.target.value)}><option value="">Tất cả</option>{vets.data?.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select></label><label>Trạng thái<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">Tất cả</option>{['SCHEDULED','CHECKED_IN','IN_EXAM','COMPLETED','CANCELLED'].map(s=><option key={s} value={s}>{labels[s]}</option>)}</select></label><label>Chế độ xem<select value={view} onChange={e=>setView(e.target.value)}><option value="week">Lịch tuần</option><option value="calendar">Lịch tháng</option><option value="list">Danh sách</option></select></label><button onClick={resource.reload}>Làm mới</button></div>
 {editing&&<form className="panel" onSubmit={save}><h2>{editing.id?'Đổi lịch':walkIn?'Phiếu khám trực tiếp':'Lịch hẹn mới'}</h2><LoadState resource={pets}><LoadState resource={vets}><p className="muted">Mỗi lịch của cùng bác sĩ cách nhau ít nhất 15 phút.</p>{!walkIn && <LoadState resource={shifts}>{shifts.data?.length ? <ul className="pet-list">{shifts.data.map(shift=><li key={shift.id}><strong>{shift.vetName}</strong><span>{shiftHours(shift)}</span></li>)}</ul> : <p>{scheduleDay.data?.closure ? 'Phòng khám nghỉ vào ngày này.' : 'Chưa có bác sĩ trực vào ngày này.'} <Link to="/vet-shifts">Xem lịch trực</Link></p>}</LoadState>}<fieldset disabled={action.busy}><div className="form-grid">{fields.map(f=><Field key={`${editing.id||'new'}-${f.name}${f.name==='vetId' && !walkIn ? shiftDate + shifts.loading : ''}`} {...f} onValueChange={f.name==='scheduledAt' ? scheduledAt=>setEditing(previous=>previous ? {...previous, scheduledAt} : null) : undefined} value={scalar(editing[f.name as keyof Visit])}/>)}</div></fieldset><div className="actions"><button className="primary" disabled={action.busy||!pets.data?.length||!bookingVets?.length}>Lưu lịch</button><button type="button" onClick={()=>setEditing(null)}>Hủy</button></div></LoadState></LoadState></form>}
 <LoadState resource={resource}>{view==='week'?<><WeekToolbar start={start} onChange={value=>{setSelectedWeek(value);if(day)setDay('');}}/><WeekCalendar start={start} label="Lịch khám theo tuần" entries={rows.map(v=>({id:v.id,day:v.scheduledAt.slice(0,10),time:v.scheduledAt.slice(11,16),content:<Link className="week-card" data-kind={v.status} to={'/visits/'+v.id}><strong>{v.scheduledAt.slice(11,16)} · {v.petName}</strong><small>{v.vetName} · {labels[v.status]}</small></Link>}))}/></>:view==='list'?<div className="panel"><Table rows={rows} columns={columns}/></div>:<MonthCalendar rows={rows} month={month} setMonth={setMonth}/>}</LoadState></>;
}
export function VisitDetail(){
 const{id}=useParams(),resource=useData<Visit>(`/visits/${id}`),{user}=useAuth(),action=useAction(),navigate=useNavigate();
 const v=resource.data,clinical=can(user.role,'clinical.write'),pet=useData<Pet>(v?`/pets/${v.petId}`:null);

 async function status(nextStatus:VisitStatus){if(nextStatus==='CANCELLED'&&!window.confirm('Hủy lịch hẹn này?'))return;await action.run(async()=>{await api(`/appointments/${id}/status`,{method:'PUT',body:{status:nextStatus}});resource.reload();});}
 return <><Link to="/appointments">← Lịch hẹn</Link><LoadState resource={resource}>{v&&<><Heading title={`${clinical?'Lượt khám':'Phiếu tiếp nhận'} #${v.id} · ${v.petName}`} subtitle={`${dateTime(v.scheduledAt)} · ${v.vetName}`}></Heading><Notice action={action}/><VisitWorkflow visit={v} role={user.role} busy={action.busy} onTransition={status}/><section className="panel"><Link to={`/pets/${v.petId}`}>Hồ sơ thú cưng →</Link><p><strong>Lý do khám:</strong> {v.chiefComplaint||'—'}</p><LoadState resource={pet}>{clinical&&pet.data?.allergies&&<p className="warning">Dị ứng đã ghi nhận: {pet.data.allergies}</p>}</LoadState></section>
 {clinical&&<form key={v.updatedAt} className="panel" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);action.run(async()=>{await api(`/visits/${id}`,{method:'PUT',body:{symptoms:f.get('symptoms')||null,diagnosis:f.get('diagnosis')||null,treatmentNotes:f.get('treatmentNotes')||null,followUpDate:f.get('followUpDate')||null}});resource.reload();});}}><h2>Hồ sơ khám & điều trị</h2>{v.warnings?.map(w=><p className="warning" role="alert" key={w}>{w}</p>)}<fieldset disabled={!clinical||action.busy||!['IN_EXAM','COMPLETED'].includes(v.status)}><div className="form-grid"><Field name="symptoms" label="Triệu chứng khi khám" type="textarea" maxLength={10000} value={v.symptoms}/><Field name="diagnosis" label="Chẩn đoán" type="textarea" maxLength={10000} value={v.diagnosis}/><Field name="treatmentNotes" label="Điều trị" type="textarea" maxLength={20000} value={v.treatmentNotes}/><Field name="followUpDate" label="Ngày tái khám" type="date" value={v.followUpDate}/></div>{clinical&&<button className="primary">Lưu hồ sơ</button>}</fieldset></form>}
 {clinical&&v.status==='COMPLETED'&&v.followUpDate&&<form className="panel" onSubmit={e=>{e.preventDefault();const at=new FormData(e.currentTarget).get('scheduledAt');action.run(async()=>{const n=await api<Visit>(`/appointments/${id}/follow-up`,{method:'POST',body:{scheduledAt:at}});navigate(`/visits/${n.id}`);});}}><h2>Đặt tái khám</h2><Field name="scheduledAt" label={`Thời gian ngày ${v.followUpDate}`} type="datetime-local" required min={`${v.followUpDate}T00:00`} max={`${v.followUpDate}T23:59`}/><button disabled={action.busy}>Tạo lịch tái khám</button></form>}
 {clinical&&<PrescriptionPanel visit={v}/>}</>}</LoadState></>;
}
export function PetClinical({id}:{id:string}){
 const {user}=useAuth();
 return can(user.role,'clinical.write')?<ClinicalHistory id={id}/>:<ReceptionHistory id={id}/>;
}
function ReceptionHistory({id}:{id:string}){
 const visits=useData<Visit[]>(`/pets/${id}/visits`);
 return <section className="panel"><h2>Lịch sử tiếp nhận</h2><LoadState resource={visits}><Table rows={visits.data||[]} columns={[{label:'Lượt khám',render:v=><Link to={`/visits/${v.id}`}>#{v.id}</Link>},{label:'Ngày hẹn',render:v=>dateTime(v.scheduledAt)},{label:'Bác sĩ',key:'vetName'},{label:'Trạng thái',render:v=><Badge value={v.status}/>},{label:'Hóa đơn',render:v=><Link to={`/invoices?visitId=${v.id}`}>Hóa đơn / thu tiền</Link>}]}/></LoadState></section>;
}
function ClinicalHistory({id}:{id:string}){
 const [from,setFrom]=useState(''),[to,setTo]=useState(''),[query,setQuery]=useState('');
 const weights=useData<Weight[]>(`/pets/${id}/weights`),visits=useData<Visit[]>(`/pets/${id}/visits?from=${from}&to=${to}&q=${encodeURIComponent(query)}`),vaccines=useData<Vaccination[]>(`/vaccinations?petId=${id}`),action=useAction();
 return <><section className="panel"><h2>Cân nặng</h2><Notice action={action}/><form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget),form=e.currentTarget;action.run(async()=>{await api(`/pets/${id}/weights`,{method:'POST',body:{weightKg:Number(f.get('weightKg')),recordedAt:f.get('recordedAt'),note:f.get('note')||null}});weights.reload();form.reset();});}}><fieldset className="filters" disabled={action.busy}><Field name="weightKg" label="Cân nặng (kg)" type="number" min={0.01} max={99999.99} step={0.01} required/><Field name="recordedAt" label="Ngày giờ đo" type="datetime-local" required value={`${localDate()}T09:00`}/><Field name="note" label="Ghi chú"/><button className="primary">Ghi nhận</button></fieldset></form><LoadState resource={weights}><Table rows={weights.data||[]} columns={[{label:'Ngày đo',render:r=>dateTime(r.recordedAt)},{label:'kg',key:'weightKg'},{label:'Ghi chú',key:'note'}]}/></LoadState></section><section className="panel"><h2>Lịch sử khám & bệnh án</h2><div className="filters"><label>Từ ngày<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>Đến ngày<input type="date" value={to} min={from} onChange={e=>setTo(e.target.value)}/></label><label>Nội dung bệnh án<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Triệu chứng, chẩn đoán, điều trị…"/></label></div><LoadState resource={visits}><Table rows={visits.data||[]} columns={[{label:'Lượt',render:r=><Link to={`/visits/${r.id}`}>#{r.id}</Link>},{label:'Ngày',render:r=>dateTime(r.scheduledAt)},{label:'Bác sĩ',key:'vetName'},{label:'Trạng thái',render:r=><Badge value={r.status}/>},{label:'Chẩn đoán',key:'diagnosis'}]}/></LoadState></section><section className="panel"><h2>Lịch sử tiêm chủng</h2><LoadState resource={vaccines}><Table rows={vaccines.data||[]} columns={[{label:'Vaccine',key:'vaccineType'},{label:'Ngày tiêm',render:r=>dateTime(r.administeredAt)},{label:'Hẹn tiếp',key:'nextDueDate'}]}/></LoadState><Link to="/vaccinations">Quản lý tiêm chủng →</Link></section><PetPrescriptions id={id}/></>;
}

function PetPrescriptions({id}:{id:string}){
 const {user}=useAuth(),clinical=['ADMIN','VET'].includes(user.role);
 const resource=useData<PrescriptionDto[]>(clinical?`/prescriptions/by-pet/${id}`:null);
 if(!clinical)return null;
 return <section className="panel"><h2>Lịch sử đơn thuốc</h2><LoadState resource={resource}>{!resource.data?.length&&<p>Chưa có đơn thuốc.</p>}{resource.data?.map(p=><details key={p.id}><summary>Đơn #{p.id} · {dateTime(p.prescribedAt)} · <Badge value={p.status}/></summary>{p.status==='CANCELLED'&&<p className="warning">Đã hủy: {p.cancelReason} · {dateTime(p.cancelledAt)}. Không dùng đơn này để cấp thuốc.</p>}<Link to={`/visits/${p.visitId}`}>Mở lượt khám #{p.visitId}</Link><p>{p.notes}</p><Table rows={p.items} columns={[{label:'Thuốc',key:'medicineName'},{label:'Liều',key:'dosage'},{label:'Tần suất',key:'frequency'},{label:'Số ngày',key:'durationDays'},{label:'Số lượng',key:'quantity'},{label:'Dặn dò',key:'instructions'}]}/></details>)}</LoadState></section>;
}

function MonthCalendar({rows,month,setMonth}:{rows:Visit[];month:string;setMonth:(value:string)=>void}){const [year,m]=month.split('-').map(Number),days=new Date(year,m,0).getDate(),offset=(new Date(year,m-1,1).getDay()+6)%7;return <section className="panel"><label className="search">Tháng<input type="month" required value={month} onChange={e=>{if(e.target.value)setMonth(e.target.value);}}/></label><div className="month-grid">{['T2','T3','T4','T5','T6','T7','CN'].map(d=><strong key={d}>{d}</strong>)}{Array.from({length:offset},(_,i)=><div key={'blank'+i}/>)}{Array.from({length:days},(_,i)=>{const day=month+'-'+String(i+1).padStart(2,'0');return <div className="month-day" key={day}><strong>{i+1}</strong>{rows.filter(r=>r.scheduledAt.startsWith(day)).map(v=><Link className={'calendar-entry status-'+v.status} key={v.id} to={'/visits/'+v.id}>{v.scheduledAt.slice(11,16)} · {v.petName}<small>{v.vetName}</small></Link>)}</div>;})}</div></section>;}

