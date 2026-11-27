package com.bach.vetclinic.entity;

import jakarta.persistence.*;
import java.time.LocalDate;
import java.time.LocalTime;

@Entity
@Table(name = "vet_shifts", indexes = @Index(name = "idx_vet_shift_day", columnList = "shift_date,vet_id"))
public class VetShift {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "vet_id", nullable = false)
    private Vet vet;

    @Column(name = "shift_date", nullable = false)
    private LocalDate date;

    @Column(nullable = false)
    private LocalTime startsAt;

    @Column(nullable = false)
    private LocalTime endsAt;

    protected VetShift() {}

    public VetShift(Vet vet, LocalDate date, LocalTime startsAt, LocalTime endsAt) {
        this.vet = vet;
        this.date = date;
        changeHours(startsAt, endsAt);
    }

    public void changeHours(LocalTime startsAt, LocalTime endsAt) {
        this.startsAt = startsAt;
        this.endsAt = endsAt;
    }

    public Long getId() { return id; }
    public Vet getVet() { return vet; }
    public LocalDate getDate() { return date; }
    public LocalTime getStartsAt() { return startsAt; }
    public LocalTime getEndsAt() { return endsAt; }
}
