package com.skillcheckr.service;

import org.springframework.stereotype.Service;

import com.skillcheckr.exception.ForbiddenException;
import com.skillcheckr.model.Exam;
import com.skillcheckr.repository.ExamAttemptRepository;

/** Decides when a student may see an exam's questions, so an approved paper cannot leak early. */
@Service
public class StudentPaperAccessPolicy {

    private final ExamAttemptRepository examAttemptRepository;
    private final AnswerKeyReleasePolicy answerKeyReleasePolicy;

    public StudentPaperAccessPolicy(ExamAttemptRepository examAttemptRepository,
            AnswerKeyReleasePolicy answerKeyReleasePolicy) {
        this.examAttemptRepository = examAttemptRepository;
        this.answerKeyReleasePolicy = answerKeyReleasePolicy;
    }

    /** An attempt only exists for a registered student who started inside the exam window. */
    public void requireQuestionAccess(Exam exam, int studentId) {
        if (!answerKeyReleasePolicy.isReleased(exam)
                && !examAttemptRepository.hasAttempt(exam.getExamId(), studentId)) {
            throw new ForbiddenException("Start the exam to see its questions.");
        }
    }

    /** The PDF can be shared, so it stays closed to every student until the window has ended. */
    public void requireQuestionBankAccess(Exam exam) {
        if (!answerKeyReleasePolicy.isReleased(exam)) {
            throw new ForbiddenException("The question bank is available after the exam window closes.");
        }
    }
}
