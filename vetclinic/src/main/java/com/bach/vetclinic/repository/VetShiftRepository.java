package com.bach.vetclinic.repository;

import com.bach.vetclinic.entity.VetShift;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import java.time.LocalDate;
import java.util.List;

public interface VetShiftRepository extends JpaRepository<VetShift, Long> {
    @org.springframework.data.jpa.repository.Query("select s.vet.id from VetShift s where s.id = :id")
    java.util.Optional<Long> findVetIdByShiftId(@org.springframework.data.repository.query.Param("id") Long id);

    @EntityGraph(attributePaths = "vet")
    List<VetShift> findByDateAndVetActiveTrueOrderByStartsAtAscIdAsc(LocalDate date);

    List<VetShift> findByVetIdAndDate(Long vetId, LocalDate date);

}
