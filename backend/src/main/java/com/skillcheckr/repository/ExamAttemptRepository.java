package com.skillcheckr.repository;

import java.util.List;

import com.skillcheckr.model.ExamAttempt;

public interface ExamAttemptRepository {

    List<ExamAttempt> findByExamIdAndStudentId(int examId, int studentId);

    List<ExamAttempt> findInProgressAttemptsAfterId(int afterAttemptId, int limit);

    ExamAttempt findById(int attemptId);

    ExamAttempt findByIdForUpdate(int attemptId);

    boolean finalizeAttempt(int attemptId, java.time.LocalDateTime submittedAt);

    int createAttempt(ExamAttempt attempt);

    boolean hasAttemptsForExam(int examId);

    boolean hasAttempt(int examId, int studentId);

    boolean hasInProgressAttemptForStudent(int studentId);
}
