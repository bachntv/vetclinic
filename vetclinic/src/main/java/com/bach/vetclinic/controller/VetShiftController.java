package com.bach.vetclinic.controller;

import com.bach.vetclinic.service.VetShiftService;
import com.bach.vetclinic.service.VetShiftService.Shift;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

@RestController
@RequestMapping("/api/vet-shifts")
public class VetShiftController {
    private final VetShiftService service;

    public VetShiftController(VetShiftService service) { this.service = service; }

    @GetMapping
    public List<Shift> list(@RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        return service.list(date);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasRole('ADMIN')")
    public Shift create(@Valid @RequestBody CreateShift body) {
        return service.create(body.vetId(), body.date(), body.startsAt(), body.endsAt());
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public Shift update(@PathVariable Long id, @Valid @RequestBody ShiftHours body) {
        return service.update(id, body.startsAt(), body.endsAt());
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasRole('ADMIN')")
    public void delete(@PathVariable Long id) { service.delete(id); }

    public record CreateShift(@NotNull @Positive Long vetId, @NotNull LocalDate date,
                              @NotNull LocalTime startsAt, @NotNull LocalTime endsAt) {}
    public record ShiftHours(@NotNull LocalTime startsAt, @NotNull LocalTime endsAt) {}
}
