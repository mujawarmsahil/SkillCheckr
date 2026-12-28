package com.skillcheckr.service;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.time.LocalDate;
import java.time.LocalTime;

import org.junit.jupiter.api.Test;

import com.skillcheckr.exception.ForbiddenException;
import com.skillcheckr.model.Exam;
import com.skillcheckr.repository.ExamAttemptRepository;

class StudentPaperAccessPolicyTest {

    private static final int STUDENT_ID = 7;

    private final ExamAttemptRepository attempts = mock(ExamAttemptRepository.class);
    private final StudentPaperAccessPolicy policy =
            new StudentPaperAccessPolicy(attempts, new AnswerKeyReleasePolicy());

    @Test
    void questionsAreClosedToAStudentWithoutAnAttempt() {
        Exam exam = examOn(LocalDate.now().plusDays(2));

        assertThatThrownBy(() -> policy.requireQuestionAccess(exam, STUDENT_ID))
                .isInstanceOf(ForbiddenException.class);
    }

    @Test
    void questionsOpenOnceTheStudentHasStarted() {
        Exam exam = examOn(LocalDate.now().plusDays(2));
        when(attempts.hasAttempt(1, STUDENT_ID)).thenReturn(true);

        assertThatCode(() -> policy.requireQuestionAccess(exam, STUDENT_ID)).doesNotThrowAnyException();
        assertThatThrownBy(() -> policy.requireQuestionBankAccess(exam)).isInstanceOf(ForbiddenException.class);
    }

    @Test
    void everythingOpensAfterTheWindowCloses() {
        Exam exam = examOn(LocalDate.now().minusDays(2));

        assertThatCode(() -> policy.requireQuestionAccess(exam, STUDENT_ID)).doesNotThrowAnyException();
        assertThatCode(() -> policy.requireQuestionBankAccess(exam)).doesNotThrowAnyException();
    }

    private Exam examOn(LocalDate date) {
        return Exam.builder().examId(1).date(date.atTime(9, 0).toString())
                .startTime(LocalTime.of(9, 0)).endTime(LocalTime.of(10, 0)).build();
    }
}
