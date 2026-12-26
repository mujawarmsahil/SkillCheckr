package com.skillcheckr.service;

import java.time.DateTimeException;
import java.time.LocalDateTime;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.skillcheckr.constant.ExamConstants;
import com.skillcheckr.exception.AttemptStartException;
import com.skillcheckr.exception.BadRequestException;
import com.skillcheckr.exception.ExamInUseException;
import com.skillcheckr.exception.ResourceNotFoundException;
import com.skillcheckr.model.AttemptStartResult;
import com.skillcheckr.model.Exam;
import com.skillcheckr.model.ExamAttempt;
import com.skillcheckr.model.ExamRegistration;
import com.skillcheckr.model.Student;
import com.skillcheckr.repository.ExamAttemptRepository;
import com.skillcheckr.repository.ExamQuestionRepository;
import com.skillcheckr.repository.ExamRepository;
import com.skillcheckr.validation.ExamCreationValidator;

import lombok.extern.slf4j.Slf4j;

@Slf4j
@Service
public class ExamServiceImpl implements ExamService {

	@Autowired
	private ExamRepository examRepository;

	@Autowired
	private ExamQuestionRepository examQuestionRepository;

	@Autowired
	private ExamAttemptRepository examAttemptRepository;

	@Autowired
	private ExamSubmissionService examSubmissionService;

	@Autowired
	private AttemptExpiryPolicy attemptExpiryPolicy;

	@Autowired(required = false)
	private Clock clock;

	@Override
	@Transactional
	public Exam saveExam(Exam exam, int teacherId) {
		// Ownership and lifecycle status are decided by the server, never by the request body.
		exam.setTeacherId(teacherId);
		exam.setStatus(ExamConstants.EXAM_STATUS_PENDING);
		// The client enforces the lead time on the teacher's own calendar. The same moment can fall
		// one UTC date earlier relative to "today", so allow a day of tolerance here.
		LocalDate today = clock == null ? LocalDate.now() : LocalDate.now(clock);
		ExamCreationValidator.validateExamForCreation(exam, today.minusDays(1));
		return examRepository.saveExam(exam);
	}

	@Override
	@Transactional(readOnly = true)
	public List<Exam> getAllExams() {
		return projectStatuses(examRepository.getAllExams());
	}

	@Override
	@Transactional
	public boolean deleteExamById(int examId) {
		examRepository.getExamByIdForUpdate(examId)
				.orElseThrow(() -> new ResourceNotFoundException("Exam not found with id: " + examId));
		return examRepository.deleteExamById(examId);
	}

	@Override
	@Transactional
	public boolean acceptExam(int examId) {
		Exam exam = examRepository.getExamByIdForUpdate(examId)
				.orElseThrow(() -> new ResourceNotFoundException("Exam not found with id: " + examId));
		ExamCreationValidator.validateStatusChange(exam, ExamConstants.EXAM_STATUS_UPCOMING);
		if (!ExamConstants.isOpenForRegistration(exam.getStatus())) {
			validateApprovalReadiness(exam);
		}
		return examRepository.acceptExam(examId);
	}

	@Override
	@Transactional
	public boolean updateExamStatus(int examId, String status) {
		Exam exam = examRepository.getExamByIdForUpdate(examId)
				.orElseThrow(() -> new ResourceNotFoundException("Exam not found with id: " + examId));
		ExamCreationValidator.validateStatusChange(exam, status);
		if ((exam.isPaperFrozen() || ExamConstants.isOpenForRegistration(exam.getStatus())
				|| ExamConstants.EXAM_STATUS_COMPLETED.equalsIgnoreCase(exam.getStatus()))
				&& !ExamConstants.isOpenForRegistration(status)) {
			throw new ExamInUseException(
					"An approved exam cannot return to an unapproved status");
		}
		if (ExamConstants.isOpenForRegistration(status)
				&& !ExamConstants.isOpenForRegistration(exam.getStatus())) {
			validateApprovalReadiness(exam);
		}
		return examRepository.updateExamStatus(examId, status.trim());
	}

	private void validateApprovalReadiness(Exam exam) {
		ExamCreationValidator.validateSchedule(exam);
		ExamCreationValidator.validateMarks(exam);
		if (!examQuestionRepository.isExamReadyForApproval(exam.getExamId())) {
			throw new BadRequestException(
					"Exam must have at least one valid assigned question before it can be approved");
		}
	}

	@Override
	@Transactional(readOnly = true)
	public List<Exam> getAllUpcomingExams() {
		return projectStatuses(examRepository.getAllUpcomingExams());
	}

	@Override
	@Transactional(readOnly = true)
	public List<Exam> getAllCompletedExams() {
		return projectStatuses(examRepository.getAllCompletedExams());
	}

	@Override
	@Transactional(readOnly = true)
	public Optional<Exam> getExamById(int examId) {
		return examRepository.getExamById(examId).map(exam -> ExamStatusProjector.project(exam, now()));
	}

	private List<Exam> projectStatuses(List<Exam> exams) {
		LocalDateTime now = now();
		exams.forEach(exam -> ExamStatusProjector.project(exam, now));
		return exams;
	}

	private LocalDateTime now() {
		return clock == null ? LocalDateTime.now() : LocalDateTime.now(clock);
	}

	@Override
	@Transactional(noRollbackFor = AttemptStartException.class)
	public AttemptStartResult startAttempt(int examId, int studentId) {
		if (examId <= 0) {
			throw new AttemptStartException(404, "Exam not found");
		}
		Exam exam = examRepository.getExamByIdForUpdate(examId)
				.orElseThrow(() -> new ResourceNotFoundException("Exam not found with id: " + examId));
		if (studentId <= 0) {
			throw new AttemptStartException(404, "Student not found");
		}
		if (!examRepository.isStudentRegisteredForExam(studentId, examId)) {
			throw new AttemptStartException(403, "Student is not registered for this exam");
		}

		LocalDateTime now = clock == null ? LocalDateTime.now() : LocalDateTime.now(clock);
		List<ExamAttempt> existing = examAttemptRepository.findByExamIdAndStudentId(examId, studentId);
		for (ExamAttempt attempt : existing) {
			if (!ExamConstants.ATTEMPT_STATUS_IN_PROGRESS.equalsIgnoreCase(attempt.getStatus())) {
				throw new AttemptStartException(409, "This exam has already been submitted");
			}
			LocalDateTime effectiveExpiry = attemptExpiryPolicy.effectiveExpiry(attempt, exam);
			if (effectiveExpiry != null && now.isBefore(effectiveExpiry)) {
				attempt.setExpiresAt(effectiveExpiry);
				return new AttemptStartResult(attempt, true);
			}
			// The attempt window elapsed without an explicit submission. Grade what was
			// saved so the student keeps a result instead of a permanently locked exam.
			examSubmissionService.submit(examId, attempt.getAttemptId(), studentId);
			throw new AttemptStartException(409, "Your previous attempt expired and was submitted automatically");
		}

		if (!canStartNow(exam, now)) {
			throw new AttemptStartException(409, "Exam cannot be started at this time");
		}

		LocalDateTime requestedExpiry = now.plusMinutes(exam.getDurationMinutes());
		ExamAttempt attempt = ExamAttempt.builder()
				.exam(exam)
				.student(Student.builder().studentId(studentId).build())
				.startedAt(now)
				.expiresAt(requestedExpiry)
				.status(ExamConstants.ATTEMPT_STATUS_IN_PROGRESS)
				.build();
		LocalDateTime expiresAt = attemptExpiryPolicy.effectiveExpiry(attempt, exam);
		if (expiresAt == null || !now.isBefore(expiresAt)) {
			throw new AttemptStartException(409, "Exam cannot be started at this time");
		}
		attempt.setExpiresAt(expiresAt);
		int attemptId;
		try {
			attemptId = examAttemptRepository.createAttempt(attempt);
		} catch (DuplicateKeyException ex) {
			// The unique (exam_id, student_id) key is the final guard against a second
			// concurrent attempt slipping through the lookup above.
			throw new AttemptStartException(409, "An attempt for this exam already exists");
		}
		if (attemptId <= 0) {
			throw new AttemptStartException(409, "Exam cannot be started at this time");
		}
		attempt.setAttemptId(attemptId);
		return new AttemptStartResult(attempt, false);
	}

	private Exam requireExam(int examId) {
		if (examId <= 0) {
			throw new BadRequestException("Invalid examId");
		}
		return examRepository.getExamById(examId)
				.orElseThrow(() -> new ResourceNotFoundException("Exam not found with id: " + examId));
	}

	private boolean canStartNow(Exam exam, LocalDateTime now) {
		if (!ExamConstants.isOpenForRegistration(exam.getStatus())) {
			return false;
		}
		if (exam.getDate() == null || exam.getDate().isBlank() || exam.getStartTime() == null
				|| exam.getEndTime() == null) {
			return false;
		}
		try {
			LocalDateTime startsAt = ExamCreationValidator.resolveWindowStart(exam);
			LocalDateTime endsAt = ExamCreationValidator.resolveWindowEnd(exam);
			return !now.isBefore(startsAt) && now.isBefore(endsAt);
		} catch (RuntimeException ex) {
			return false;
		}
	}

	@Override
	@Transactional(readOnly = true)
	public List<Exam> getExamsByTeacherId(int teacherId) {
		return projectStatuses(examRepository.getExamsByTeacherId(teacherId));
	}

	@Override
	@Transactional
	public void registerStudentForExam(int studentId, int examId) {
		Exam exam = examRepository.getExamByIdForUpdate(examId)
				.orElseThrow(() -> new ResourceNotFoundException("Exam not found with id: " + examId));
		if (!ExamConstants.isOpenForRegistration(exam.getStatus())) {
			throw new BadRequestException("Registration is closed: this exam is not open for registration");
		}
		if (hasStarted(exam)) {
			throw new BadRequestException("Registration closed: the exam has already started");
		}
		if (!examRepository.registerStudentForExam(studentId, examId)) {
			throw new IllegalStateException("Failed to register for exam.");
		}
	}

	@Override
	@Transactional(readOnly = true)
	public boolean isStudentRegisteredForExam(int studentId, int examId) {
		return examRepository.isStudentRegisteredForExam(studentId, examId);
	}

	@Override
	@Transactional(readOnly = true)
	public List<Integer> getRegisteredExamIdsForStudent(int studentId) {
		return examRepository.getRegisteredExamIdsForStudent(studentId);
	}

	@Override
	@Transactional(readOnly = true)
	public List<ExamRegistration> getRegistrationsByStudentId(int studentId) {
		List<ExamRegistration> registrations = examRepository.getRegistrationsByStudentId(studentId);
		LocalDateTime now = now();
		registrations.stream().map(ExamRegistration::getExam)
				.forEach(exam -> ExamStatusProjector.project(exam, now));
		return registrations;
	}

	@Override
	@Transactional(readOnly = true)
	public List<Student> getRegisteredStudentsByExamId(int examId) {
		return examRepository.getRegisteredStudentsByExamId(examId);
	}

	@Override
	@Transactional(readOnly = true)
	public int getRegistrationCountByExamId(int examId) {
		return examRepository.getRegistrationCountByExamId(examId);
	}

	@Override
	@Transactional
	public void unregisterStudentFromExam(int studentId, int examId) {
		Exam exam = requireExam(examId);
		if (hasStarted(exam)) {
			throw new BadRequestException("The exam has already started and registrations can no longer be removed");
		}
		if (!examRepository.unregisterStudentFromExam(studentId, examId)) {
			throw new ResourceNotFoundException("Registration not found.");
		}
	}

	private boolean hasStarted(Exam exam) {
		LocalDateTime windowStart;
		try {
			windowStart = ExamCreationValidator.resolveWindowStart(exam);
		} catch (DateTimeException | NullPointerException ex) {
			// An unreadable schedule fails closed: treat the exam as already started.
			log.warn("Could not resolve the exam start window for examId={}, treating it as started", exam.getExamId());
			return true;
		}
		return (clock == null ? LocalDateTime.now() : LocalDateTime.now(clock)).isAfter(windowStart);
	}
}
