package com.bach.vetclinic.controller;

import com.bach.vetclinic.service.VetScheduleService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Set;

@RestController
@RequestMapping("/api/vet-schedule")
public class VetScheduleController {
    private final VetScheduleService service;

    public VetScheduleController(VetScheduleService service) { this.service = service; }

    @GetMapping("/day")
    public VetScheduleService.Day day(@RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        return service.day(date);
    }

    @GetMapping("/weekly")
    @PreAuthorize("hasRole('ADMIN')")
    public List<VetScheduleService.Weekly> weekly() { return service.weekly(); }

    @PostMapping("/weekly")
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void addWeekly(@Valid @RequestBody WeeklyRequest body) {
        service.saveWeekly(null, body.vetId(), body.weekdays(), body.startsAt(), body.endsAt());
    }

    @PutMapping("/weekly/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void updateWeekly(@PathVariable Long id, @Valid @RequestBody WeeklyRequest body) {
        service.saveWeekly(id, body.vetId(), body.weekdays(), body.startsAt(), body.endsAt());
    }

    @DeleteMapping("/weekly/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteWeekly(@PathVariable Long id) { service.deleteWeekly(id); }

    @PostMapping("/closures")
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void close(@Valid @RequestBody ClosureRequest body) {
        service.closeClinic(body.firstDay(), body.lastDay());
    }

    @DeleteMapping("/closures/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void reopen(@PathVariable Long id) { service.reopen(id); }

    @PutMapping("/days-off")
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void dayOff(@Valid @RequestBody DayOffRequest body) {
        service.setDayOff(body.vetId(), body.date(), body.off());
    }

    public record WeeklyRequest(@NotNull @Positive Long vetId,
            @NotEmpty Set<@NotNull @Min(1) @Max(7) Integer> weekdays,
            @NotNull LocalTime startsAt, @NotNull LocalTime endsAt) {}
    public record ClosureRequest(@NotNull LocalDate firstDay, @NotNull LocalDate lastDay) {}
    public record DayOffRequest(@NotNull @Positive Long vetId, @NotNull LocalDate date, @NotNull Boolean off) {}
}
