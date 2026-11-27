package com.bach.vetclinic.service;

import com.bach.vetclinic.entity.Visit;
import com.bach.vetclinic.entity.VisitStatus;
import com.bach.vetclinic.repository.VetRepository;
import com.bach.vetclinic.repository.VetShiftRepository;
import com.bach.vetclinic.repository.VisitRepository;
import com.bach.vetclinic.web.ConflictException;
import com.bach.vetclinic.web.NotFoundException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.*;
import java.util.function.Predicate;

@Service
@Transactional
public class VetScheduleService {
    private final JdbcClient db;
    private final VetShiftRepository daily;
    private final VetRepository vets;
    private final VisitRepository visits;

    public VetScheduleService(JdbcClient db, VetShiftRepository daily, VetRepository vets, VisitRepository visits) {
        this.db = db;
        this.daily = daily;
        this.vets = vets;
        this.visits = visits;
    }

    public void lockSchedule() {
        db.sql("select id from vet_schedule_mutex where id = 1 for update").query(Integer.class).single();
    }

    @Transactional(readOnly = true)
    public Day day(LocalDate date) {
        var closure = db.sql("select id, first_day, last_day from clinic_closures where :day between first_day and last_day")
                .param("day", date).query(Closure.class).optional().orElse(null);
        var daysOff = db.sql("""
                select v.id as vet_id, v.name as vet_name from vet_days_off o join vets v on o.vet_id=v.id
                where o.day_off=:day order by v.name
                """).param("day", date).query(DayOff.class).list();
        return new Day(closure, daysOff);
    }

    @Transactional(readOnly = true)
    public List<VetShiftService.Shift> effective(LocalDate date) {
        Day day = day(date);
        if (day.closure() != null) return List.of();
        var fixed = daily.findByDateAndVetActiveTrueOrderByStartsAtAscIdAsc(date);
        var overriding = new HashSet<Long>();
        fixed.forEach(shift -> overriding.add(shift.getVet().getId()));
        var off = new HashSet<Long>();
        day.daysOff().forEach(entry -> off.add(entry.vetId()));
        var result = new ArrayList<VetShiftService.Shift>();
        fixed.stream().filter(shift -> !off.contains(shift.getVet().getId()))
                .map(VetShiftService.Shift::from).forEach(result::add);
        for (Weekly shift : weeklyForDay(date)) {
            if (!overriding.contains(shift.vetId()) && !off.contains(shift.vetId())) {
                result.add(new VetShiftService.Shift(-shift.id(), shift.vetId(), shift.vetName(),
                        date, shift.startsAt(), shift.endsAt()));
            }
        }
        result.sort(Comparator.comparing(VetShiftService.Shift::startsAt).thenComparing(VetShiftService.Shift::vetName));
        return result;
    }

    public boolean covers(Long vetId, LocalDateTime at) {
        return covers(effective(at.toLocalDate()), vetId, at.toLocalTime());
    }

    private boolean covers(List<VetShiftService.Shift> shifts, Long vetId, LocalTime time) {
        return shifts.stream().anyMatch(shift -> shift.vetId().equals(vetId)
                && !time.isBefore(shift.startsAt()) && time.isBefore(shift.endsAt()));
    }

    private static final String WEEKLY = """
            select s.id, s.vet_id, v.name as vet_name, s.weekday, s.starts_at, s.ends_at
            from vet_weekly_shifts s join vets v on s.vet_id=v.id
            where v.active=true and s.valid_from<=:day and (s.valid_until is null or :day<s.valid_until)
            """;

    @Transactional(readOnly = true)
    public List<Weekly> weekly() {
        return db.sql(WEEKLY + " order by s.weekday,s.starts_at,v.name")
                .param("day", LocalDate.now()).query(Weekly.class).list();
    }

    private List<Weekly> weeklyForDay(LocalDate date) {
        return db.sql(WEEKLY + " and s.weekday=:weekday")
                .param("day", date).param("weekday", date.getDayOfWeek().getValue()).query(Weekly.class).list();
    }

    public void saveWeekly(Long id, Long vetId, Set<Integer> weekdays, LocalTime start, LocalTime end) {
        lockSchedule();
        if (!start.isBefore(end)) throw new ConflictException("Giờ kết thúc phải sau giờ bắt đầu");
        LocalDate today = LocalDate.now();
        var existing = weekly();
        Weekly previous = id == null ? null : findWeekly(existing, id);
        if (previous != null && !previous.vetId().equals(vetId)) {
            throw new ConflictException("Hãy tạo ca mới để chọn bác sĩ khác.");
        }
        if (vets.findById(vetId).filter(v -> v.isActive()).isEmpty()) {
            throw new ConflictException("Bác sĩ không hoạt động.");
        }
        if (existing.stream().anyMatch(s -> !s.id().equals(id) && s.vetId().equals(vetId)
                && weekdays.contains(s.weekday()) && start.isBefore(s.endsAt()) && end.isAfter(s.startsAt()))) {
            throw new ConflictException("Bác sĩ đã có ca tuần chồng giờ vào một trong các thứ đã chọn.");
        }
        var covered = previouslyCovered(vetId, today, visit -> previous != null
                && visit.getScheduledAt().getDayOfWeek().getValue() == previous.weekday());
        if (previous != null) closeWeekly(id, today);
        for (int weekday : weekdays) {
            db.sql("""
                    insert into vet_weekly_shifts(vet_id,weekday,starts_at,ends_at,valid_from)
                    values(:vet,:weekday,:start,:end,:today)
                    """).param("vet", vetId).param("weekday", weekday).param("start", start)
                    .param("end", end).param("today", today).update();
        }
        protect(covered, visit -> !covers(vetId, visit.getScheduledAt()));
    }

    public void deleteWeekly(Long id) {
        lockSchedule();
        Weekly shift = findWeekly(weekly(), id);
        LocalDate today = LocalDate.now();
        var covered = previouslyCovered(shift.vetId(), today,
                v -> v.getScheduledAt().getDayOfWeek().getValue() == shift.weekday());
        closeWeekly(id, today);
        protect(covered, v -> !covers(shift.vetId(), v.getScheduledAt()));
    }

    private Weekly findWeekly(List<Weekly> existing, Long id) {
        return existing.stream().filter(shift -> shift.id().equals(id)).findFirst()
                .orElseThrow(() -> new NotFoundException("Không tìm thấy ca tuần."));
    }

    private void closeWeekly(Long id, LocalDate date) {
        int removed = db.sql("delete from vet_weekly_shifts where id=:id and valid_from=:day")
                .param("id", id).param("day", date).update();
        if (removed == 0) {
            db.sql("update vet_weekly_shifts set valid_until=:day where id=:id")
                    .param("day", date).param("id", id).update();
        }
    }

    public void closeClinic(LocalDate first, LocalDate last) {
        lockSchedule();
        if (last.isBefore(first)) throw new ConflictException("Ngày kết thúc phải từ ngày bắt đầu trở đi.");
        boolean overlaps = db.sql("select count(*) from clinic_closures where first_day<=:last and last_day>=:first")
                .param("first", first).param("last", last).query(Long.class).single() > 0;
        if (overlaps) throw new ConflictException("Khoảng ngày này trùng với một kỳ nghỉ đã lưu.");
        protect(visits.findByStatusAndScheduledAtGreaterThanEqualAndScheduledAtLessThan(
                VisitStatus.SCHEDULED, first.atStartOfDay(), last.plusDays(1).atStartOfDay()), v -> true);
        db.sql("insert into clinic_closures(first_day,last_day) values(:first,:last)")
                .param("first", first).param("last", last).update();
    }

    public void reopen(Long id) {
        lockSchedule();
        db.sql("delete from clinic_closures where id=:id").param("id", id).update();
    }

    public void setDayOff(Long vetId, LocalDate date, boolean off) {
        lockSchedule();
        if (!vets.existsById(vetId)) throw new NotFoundException("Không tìm thấy bác sĩ.");
        if (off) {
            protect(bookings(vetId, date), v -> true);
            db.sql("""
                    insert into vet_days_off(vet_id,day_off) select :vet,:day
                    where not exists(select 1 from vet_days_off where vet_id=:vet and day_off=:day)
                    """).param("vet", vetId).param("day", date).update();
        } else {
            db.sql("delete from vet_days_off where vet_id=:vet and day_off=:day")
                    .param("vet", vetId).param("day", date).update();
        }
    }

    List<Visit> coveredOnDay(Long vetId, LocalDate date) {
        var shifts = effective(date);
        return bookings(vetId, date).stream()
                .filter(v -> covers(shifts, vetId, v.getScheduledAt().toLocalTime())).toList();
    }

    private List<Visit> bookings(Long vetId, LocalDate date) {
        return visits.findByVetIdAndStatusAndScheduledAtGreaterThanEqualAndScheduledAtLessThan(
                vetId, VisitStatus.SCHEDULED, date.atStartOfDay(), date.plusDays(1).atStartOfDay());
    }

    private List<Visit> previouslyCovered(Long vetId, LocalDate date, Predicate<Visit> selected) {
        return visits.findByVetIdAndStatusAndScheduledAtGreaterThanEqual(
                vetId, VisitStatus.SCHEDULED, date.atStartOfDay()).stream()
                .filter(selected).filter(v -> covers(vetId, v.getScheduledAt())).toList();
    }

    void protect(List<Visit> booked, Predicate<Visit> blocked) {
        var affected = booked.stream().filter(blocked)
                .sorted(Comparator.comparing(Visit::getScheduledAt)).toList();
        if (affected.isEmpty()) return;
        String ids = String.join(", ", affected.stream().limit(10)
                .map(v -> "#" + v.getId() + " (" + v.getScheduledAt().toString().replace('T', ' ') + ")").toList());
        String remaining = affected.size() > 10 ? " và " + (affected.size() - 10) + " lịch khác" : "";
        throw new ConflictException("Hãy đổi hoặc hủy các lịch hẹn bị ảnh hưởng trước: " + ids + remaining + ".");
    }

    public record Weekly(Long id, Long vetId, String vetName, Integer weekday, LocalTime startsAt, LocalTime endsAt) {}
    public record Closure(Long id, LocalDate firstDay, LocalDate lastDay) {}
    public record DayOff(Long vetId, String vetName) {}
    public record Day(Closure closure, List<DayOff> daysOff) {}
}
