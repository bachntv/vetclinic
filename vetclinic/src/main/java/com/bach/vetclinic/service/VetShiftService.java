package com.bach.vetclinic.service;

import com.bach.vetclinic.entity.Vet;
import com.bach.vetclinic.entity.VetShift;
import com.bach.vetclinic.repository.VetRepository;
import com.bach.vetclinic.repository.VetShiftRepository;
import com.bach.vetclinic.web.ConflictException;
import com.bach.vetclinic.web.NotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

@Service
@Transactional
public class VetShiftService {
    private final VetShiftRepository shifts;
    private final VetRepository vets;
    private final VetScheduleService schedule;

    public VetShiftService(VetShiftRepository shifts, VetRepository vets, VetScheduleService schedule) {
        this.shifts = shifts;
        this.vets = vets;
        this.schedule = schedule;
    }

    @Transactional(readOnly = true)
    public List<Shift> list(LocalDate date) {
        return schedule.effective(date);
    }

    public Shift create(Long vetId, LocalDate date, LocalTime start, LocalTime end) {
        schedule.lockSchedule();
        Vet vet = lockVet(vetId);
        if (!vet.isActive()) throw new ConflictException("Bác sĩ đã ngừng hoạt động");
        validateHours(vetId, date, start, end, null);
        var covered = schedule.coveredOnDay(vetId, date);
        var shift = shifts.saveAndFlush(new VetShift(vet, date, start, end));
        schedule.protect(covered, v -> !schedule.covers(vetId, v.getScheduledAt()));
        return Shift.from(shift);
    }

    public Shift update(Long id, LocalTime start, LocalTime end) {
        schedule.lockSchedule();
        VetShift shift = lockShift(id);
        Long vetId = shift.getVet().getId();
        var covered = schedule.coveredOnDay(vetId, shift.getDate());
        validateHours(shift.getVet().getId(), shift.getDate(), start, end, id);
        shift.changeHours(start, end);
        shifts.flush();
        schedule.protect(covered, v -> !schedule.covers(vetId, v.getScheduledAt()));
        return Shift.from(shift);
    }

    public void delete(Long id) {
        schedule.lockSchedule();
        VetShift shift = lockShift(id);
        Long vetId = shift.getVet().getId();
        var covered = schedule.coveredOnDay(vetId, shift.getDate());
        shifts.delete(shift);
        shifts.flush();
        schedule.protect(covered, v -> !schedule.covers(vetId, v.getScheduledAt()));
    }

    private Vet lockVet(Long id) {
        return vets.lockById(id).orElseThrow(() -> new NotFoundException("Không tìm thấy bác sĩ"));
    }

    private VetShift lockShift(Long id) {
        Long vetId = shifts.findVetIdByShiftId(id).orElseThrow(() -> new NotFoundException("Không tìm thấy ca trực"));
        lockVet(vetId);
        return shifts.findById(id).orElseThrow(() -> new NotFoundException("Không tìm thấy ca trực"));
    }

    private void validateHours(Long vetId, LocalDate date, LocalTime start, LocalTime end, Long excluded) {
        if (!start.isBefore(end)) throw new ConflictException("Giờ kết thúc phải sau giờ bắt đầu trong cùng ngày");
        boolean overlaps = shifts.findByVetIdAndDate(vetId, date).stream().anyMatch(shift ->
                !shift.getId().equals(excluded) && start.isBefore(shift.getEndsAt()) && end.isAfter(shift.getStartsAt()));
        if (overlaps) throw new ConflictException("Bác sĩ đã có ca trực trùng với khung giờ này");
    }

    public record Shift(Long id, Long vetId, String vetName, LocalDate date, LocalTime startsAt, LocalTime endsAt) {
        static Shift from(VetShift shift) {
            return new Shift(shift.getId(), shift.getVet().getId(), shift.getVet().getName(),
                    shift.getDate(), shift.getStartsAt(), shift.getEndsAt());
        }
    }
}
