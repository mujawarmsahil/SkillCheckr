import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import apiClient from "../../api/client";
import { getMinimumExamDate, isExamDateTooSoon, toUtcExamWindow } from "../../utils/dateUtils";
import { EXAM_MIN_LEAD_TIME_DAYS } from "../../constants/examConstants";
import { useToast } from "../../context/ToastContext";
import { Icon } from "../common/Icons";
import { uploadExamQuestionBankPdf } from "../../api/examApi";

const EXAM_NAME_PATTERN = /^[A-Za-z]+(?:[ -][A-Za-z]+)*$/;
const MAX_QUESTION_BANK_PDF_SIZE = 10 * 1024 * 1024;

export default function AddExam({ onExamCreated }) {
  const { showSuccess, showError, showWarning } = useToast();
  const navigate = useNavigate();

  // Step 1: Exam Info, Step 2: Questions Builder
  const [step, setStep] = useState(1);

  const [examData, setExamData] = useState({
    examName: "",
    subjectId: "",
    examType: "MCQ", // "MCQ" or "QUESTION_ANSWER"
    startDate: getMinimumExamDate(),
    startTime: "10:00",
    endTime: "11:00",
    durationMinutes: 60,
    totalMarks: 50,
    passingMarks: 20,
  });

  const [subjects, setSubjects] = useState([]);
  const [subjectsLoading, setSubjectsLoading] = useState(true);
  const [subjectsError, setSubjectsError] = useState("");

  const [currentQuestion, setCurrentQuestion] = useState({
    question: "",
    option1: "",
    option2: "",
    option3: "",
    option4: "",
    correctOption: "",
    sampleAnswer: "",
    marks: 1,
    wordLimit: 200,
  });

  const [questionsList, setQuestionsList] = useState([]);
  const [questionBankPdf, setQuestionBankPdf] = useState(null);
  const [questionOnlyConfirmed, setQuestionOnlyConfirmed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [savedSubjectId, setSavedSubjectId] = useState(null);
  const [savedExamId, setSavedExamId] = useState(null);

  // Subjects are managed by administrators; teachers may only choose from that list.
  useEffect(() => {
    let active = true;
    const loadSubjects = async () => {
      try {
        const res = await apiClient.get("/api/subjects");
        if (active) {
          setSubjects(Array.isArray(res.data) ? res.data : []);
        }
      } catch (err) {
        if (active) {
          setSubjectsError(err.message || "Could not load subjects.");
        }
      } finally {
        if (active) {
          setSubjectsLoading(false);
        }
      }
    };
    loadSubjects();
    return () => {
      active = false;
    };
  }, []);

  const selectedSubject = subjects.find(
    (subject) =>
      String(subject.subject_id ?? subject.subjectId) === String(examData.subjectId)
  );

  // Auto calculate duration when start or end time changes
  useEffect(() => {
    if (examData.startTime && examData.endTime) {
      const [sh, sm] = examData.startTime.split(":").map(Number);
      const [eh, em] = examData.endTime.split(":").map(Number);
      const totalStartMinutes = sh * 60 + sm;
      const totalEndMinutes = eh * 60 + em;
      const diff = totalEndMinutes - totalStartMinutes;
      if (diff > 0) {
        setExamData((prev) => ({ ...prev, durationMinutes: diff }));
      }
    }
  }, [examData.startTime, examData.endTime]);

  const handleExamChange = (e) => {
    const { name, value } = e.target;
    let val = value;
    if (["totalMarks", "passingMarks", "durationMinutes"].includes(name)) {
      val = parseInt(value, 10) || 0;
    }
    setExamData((prev) => ({ ...prev, [name]: val }));
  };

  const handleQuestionChange = (e) => {
    const { name, value } = e.target;
    let val = value;
    if (["marks", "wordLimit"].includes(name)) {
      val = parseInt(value, 10) || 0;
    }
    setCurrentQuestion((prev) => ({ ...prev, [name]: val }));
  };

  const validateStep1 = () => {
    const examName = examData.examName;
    if (!examName.trim()) {
      showWarning("Exam name is required.");
      return false;
    }
    if (examName !== examName.trim()) {
      showWarning("Exam name must not start or end with a space.");
      return false;
    }
    if (!EXAM_NAME_PATTERN.test(examName)) {
      showWarning("Exam name can contain only letters, single spaces, and hyphens.");
      return false;
    }
    if (!examData.subjectId || !selectedSubject) {
      showWarning("Select a subject added by an administrator.");
      return false;
    }
    if (!examData.startDate) {
      showWarning("Exam date is required.");
      return false;
    }
    if (isExamDateTooSoon(examData.startDate)) {
      showWarning(`Exam date must be at least ${EXAM_MIN_LEAD_TIME_DAYS} days from today`);
      return false;
    }
    if (examData.endTime <= examData.startTime) {
      showWarning("End Time must be after Start Time");
      return false;
    }
    if (examData.durationMinutes <= 0) {
      showWarning("End Time must be after Start Time");
      return false;
    }
    if (examData.totalMarks <= 0) {
      showWarning("Total marks must be greater than 0");
      return false;
    }
    if (examData.passingMarks <= 0 || examData.passingMarks > examData.totalMarks) {
      showWarning("Passing marks must be between 1 and total marks.");
      return false;
    }
    return true;
  };

  const handleProceedToQuestions = async (e) => {
    e.preventDefault();
    if (!validateStep1()) return;

    setLoading(true);
    try {
      // The teacher identity and the approval status are assigned by the server.
      const payload = {
        exam_name: examData.examName,
        exam_type: examData.examType,
        subject: {
          subject_id: selectedSubject.subject_id ?? selectedSubject.subjectId,
          subject_name: selectedSubject.subject_name ?? selectedSubject.subjectName,
          subject_code: selectedSubject.subject_code ?? selectedSubject.subjectCode,
        },
        ...toUtcExamWindow(examData),
        duration_minutes: examData.durationMinutes,
        total_marks: examData.totalMarks,
        passing_marks: examData.passingMarks,
      };

      const response = await apiClient.post("/api/exams", payload);
      const createdExam = response.data;
      const examId = createdExam?.exam_id ?? createdExam?.examId ?? null;
      const subjectId =
        createdExam?.subject?.subject_id ??
        createdExam?.subject?.subjectId ??
        createdExam?.subject_id ??
        selectedSubject.subject_id ??
        selectedSubject.subjectId ??
        null;

      if (examId && subjectId) {
        setSavedExamId(examId);
        setSavedSubjectId(subjectId);
        showSuccess(
          "Exam created and sent for approval. Now add the questions."
        );
        setStep(2);
      } else {
        showError("The created exam could not be read. Please try again.");
      }
    } catch (err) {
      showError(err.message || "Failed to create exam");
    } finally {
      setLoading(false);
    }
  };

  const handleAddQuestion = () => {
    if (!currentQuestion.question.trim()) {
      showWarning("Question text is required.");
      return;
    }

    if (examData.examType === "MCQ") {
      if (
        !currentQuestion.option1.trim() ||
        !currentQuestion.option2.trim() ||
        !currentQuestion.option3.trim() ||
        !currentQuestion.option4.trim()
      ) {
        showWarning("All 4 options are required.");
        return;
      }
      if (!currentQuestion.correctOption) {
        showWarning("Select the correct option.");
        return;
      }
    }

    setQuestionsList((prev) => [
      ...prev,
      {
        ...currentQuestion,
        questionType: examData.examType,
        id: Date.now(),
      },
    ]);

    // Reset current question input
    setCurrentQuestion({
      question: "",
      option1: "",
      option2: "",
      option3: "",
      option4: "",
      correctOption: "",
      sampleAnswer: "",
      marks: 1,
      wordLimit: 200,
    });
    showSuccess("Question added.");
  };

  const handleRemoveQuestion = (index) => {
    setQuestionsList((prev) => prev.filter((_, i) => i !== index));
  };

  const handleQuestionBankPdfChange = (event) => {
    const file = event.target.files?.[0] || null;
    if (!file) {
      setQuestionBankPdf(null);
      setQuestionOnlyConfirmed(false);
      return;
    }
    if (!file.name.toLowerCase().endsWith(".pdf") || (file.type && file.type !== "application/pdf")) {
      showWarning("Choose a PDF file.");
      event.target.value = "";
      return;
    }
    if (file.size > MAX_QUESTION_BANK_PDF_SIZE) {
      showWarning("The question-bank PDF must be 10 MB or smaller.");
      event.target.value = "";
      return;
    }
    setQuestionBankPdf(file);
    setQuestionOnlyConfirmed(false);
  };

  const handleFinalSubmit = async () => {
    if (questionsList.length === 0) {
      showWarning("Add at least one question before submitting the exam.");
      return;
    }
    if (questionBankPdf && !questionOnlyConfirmed) {
      showWarning("Confirm that the uploaded PDF contains student-facing questions only.");
      return;
    }

    setLoading(true);
    try {
      if (questionBankPdf) {
        await uploadExamQuestionBankPdf(savedExamId, questionBankPdf);
      }
      const payload = questionsList.map((q) => ({
        exam_id: savedExamId,
        subject_id: savedSubjectId,
        question: q.question,
        question_type: examData.examType,
        option1: q.option1,
        option2: q.option2,
        option3: q.option3,
        option4: q.option4,
        correct_option: q.correctOption,
        sample_answer: q.sampleAnswer,
        marks: q.marks || 1,
        word_limit: q.wordLimit || 200,
      }));

      await apiClient.post("/api/questions", payload);
      showSuccess(
        `Exam submitted for approval with ${questionsList.length} questions.`
      );

      if (onExamCreated) {
        onExamCreated();
      } else {
        navigate("/dashboard/teacher");
      }
    } catch (err) {
      showError(err.message || "Failed to save questions");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-4xl mx-auto space-y-6">
      {/* Header & Steps Indicator */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <Icon name="plus" className="w-5 h-5 text-orange-500" />
            Create Exam
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Configure exam format, grading parameters, and question set
          </p>
        </div>

        <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-xl text-xs font-semibold">
          <span
            className={`px-3 py-1.5 rounded-lg transition-all ${
              step === 1 ? "bg-orange-700 text-white shadow-sm" : "text-slate-600"
            }`}
          >
            1. Exam Details
          </span>
          <span
            className={`px-3 py-1.5 rounded-lg transition-all ${
              step === 2 ? "bg-orange-700 text-white shadow-sm" : "text-slate-600"
            }`}
          >
            2. Question Set ({questionsList.length})
          </span>
        </div>
      </div>

      {step === 1 && (
        <form onSubmit={handleProceedToQuestions} className="space-y-6">
          <div className="bg-orange-50/60 border border-orange-200/80 rounded-2xl p-5">
            <label className="block text-xs font-bold text-orange-950 uppercase tracking-wider mb-2">
              Select Exam Format
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* MCQ Option */}
              <div
                onClick={() => setExamData((prev) => ({ ...prev, examType: "MCQ" }))}
                className={`p-4 rounded-xl border-2 cursor-pointer transition-all ${
                  examData.examType === "MCQ"
                    ? "bg-white border-orange-500 shadow-md ring-2 ring-orange-200"
                    : "bg-white/60 border-slate-200 hover:border-slate-300"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-orange-100 text-orange-700 flex items-center justify-center font-bold text-sm">
                      MCQ
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-800">Multiple Choice Questions</h3>
                      <p className="text-xs text-slate-500">4 Options with single correct answer. Auto-graded.</p>
                    </div>
                  </div>
                  <input
                    type="radio"
                    name="examType"
                    aria-label="Multiple Choice Questions"
                    checked={examData.examType === "MCQ"}
                    onChange={() => {}}
                    className="h-4 w-4 text-orange-700 focus:ring-orange-400"
                  />
                </div>
              </div>

              <div
                onClick={() => setExamData((prev) => ({ ...prev, examType: "QUESTION_ANSWER" }))}
                className={`p-4 rounded-xl border-2 cursor-pointer transition-all ${
                  examData.examType === "QUESTION_ANSWER"
                    ? "bg-white border-orange-500 shadow-md ring-2 ring-orange-200"
                    : "bg-white/60 border-slate-200 hover:border-slate-300"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-sm">
                      Q&A
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-800">Question & Answer</h3>
                      <p className="text-xs text-slate-500">Written answers graded against a sample answer.</p>
                    </div>
                  </div>
                  <input
                    type="radio"
                    name="examType"
                    aria-label="Question and Answer"
                    checked={examData.examType === "QUESTION_ANSWER"}
                    onChange={() => {}}
                    className="h-4 w-4 text-orange-700 focus:ring-orange-400"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-3">
              <label htmlFor="exam-examName" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Exam Title
              </label>
              <input
                id="exam-examName"
                type="text"
                name="examName"
                value={examData.examName}
                onChange={handleExamChange}
                placeholder="e.g. Data Structures & Algorithms Midterm"
                className="w-full px-4 py-2.5 bg-white border border-slate-200 focus:border-orange-500 focus:ring-2 focus:ring-orange-200 rounded-xl text-slate-800 text-sm outline-none transition-all"
                required
              />
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="exam-subjectId" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Subject
              </label>
              <select
                id="exam-subjectId"
                name="subjectId"
                value={examData.subjectId}
                onChange={handleExamChange}
                className="w-full px-4 py-2.5 bg-white border border-slate-200 focus:border-orange-500 focus:ring-2 focus:ring-orange-200 rounded-xl text-slate-800 text-sm outline-none transition-all"
                disabled={subjectsLoading}
                required
              >
                <option value="">
                  {subjectsLoading ? "Loading subjects..." : "Select a subject"}
                </option>
                {subjects.map((subject) => {
                  const id = subject.subject_id ?? subject.subjectId;
                  const name = subject.subject_name ?? subject.subjectName;
                  const code = subject.subject_code ?? subject.subjectCode;
                  return (
                    <option key={id} value={id}>
                      {name} ({code})
                    </option>
                  );
                })}
              </select>
              <p className="mt-1 text-xs text-slate-500">
                Subjects are added by an administrator. Ask an admin to add one if it is missing.
              </p>
              {subjectsError && <p className="mt-1 text-xs text-rose-600">{subjectsError}</p>}
              {!subjectsLoading && !subjectsError && subjects.length === 0 && (
                <p className="mt-1 text-xs text-rose-600">
                  No subjects are available. An administrator must add a subject before you can
                  create an exam.
                </p>
              )}
            </div>

            <div>
              <label htmlFor="exam-startDate" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Exam Date
              </label>
              <input
                id="exam-startDate"
                type="date"
                name="startDate"
                min={getMinimumExamDate()}
                title={`Exam date must be at least ${EXAM_MIN_LEAD_TIME_DAYS} days from today`}
                value={examData.startDate}
                onChange={handleExamChange}
                className="w-full px-4 py-2.5 bg-white border border-slate-200 focus:border-orange-500 focus:ring-2 focus:ring-orange-200 rounded-xl text-slate-800 text-sm outline-none transition-all"
                required
              />
            </div>
          </div>

          {/* Time & Duration */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-slate-50 p-4 rounded-2xl border border-slate-200">
            <p className="sm:col-span-3 text-xs text-slate-500">
              Times are in your time zone ({Intl.DateTimeFormat().resolvedOptions().timeZone}). Students see them in theirs.
            </p>
            <div>
              <label htmlFor="exam-startTime" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Start Time
              </label>
              <input
                id="exam-startTime"
                type="time"
                name="startTime"
                value={examData.startTime}
                onChange={handleExamChange}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm outline-none"
                required
              />
            </div>

            <div>
              <label htmlFor="exam-endTime" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                End Time
              </label>
              <input
                id="exam-endTime"
                type="time"
                name="endTime"
                value={examData.endTime}
                onChange={handleExamChange}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm outline-none"
                required
              />
            </div>

            <div>
              <label htmlFor="exam-durationMinutes" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Duration (Minutes)
              </label>
              <input
                id="exam-durationMinutes"
                type="number"
                name="durationMinutes"
                value={examData.durationMinutes}
                onChange={handleExamChange}
                min="5"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm outline-none"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="exam-totalMarks" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Total Marks
              </label>
              <input
                id="exam-totalMarks"
                type="number"
                name="totalMarks"
                value={examData.totalMarks}
                onChange={handleExamChange}
                min="1"
                step="1"
                className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm outline-none"
                required
              />
            </div>

            <div>
              <label htmlFor="exam-passingMarks" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Passing Marks
              </label>
              <input
                id="exam-passingMarks"
                type="number"
                name="passingMarks"
                value={examData.passingMarks}
                onChange={handleExamChange}
                min="1"
                max={examData.totalMarks}
                step="1"
                className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm outline-none"
                required
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={loading}
              className="py-3 px-6 bg-orange-700 hover:bg-orange-800 text-white font-semibold rounded-xl shadow-md hover:shadow-lg transition-all flex items-center gap-2"
            >
              {loading ? "Creating..." : "Proceed to Add Questions →"}
            </button>
          </div>
        </form>
      )}

      {step === 2 && (
        <div className="space-y-6">
          <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 text-xs text-amber-900">
            Exam <span className="font-bold">{examData.examName}</span> is created
            and waiting for admin approval. The exam becomes visible to students
            only after an admin approves it.
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
            <div>
              <h3 className="text-sm font-bold text-slate-800">Student question-bank download</h3>
              <p className="text-xs text-slate-500 mt-1">
                After the exam window closes, students can download a PDF generated from the questions below.
                Optionally upload a different question-only PDF (maximum 10 MB). Exam questions
                must still be entered below for the online exam.
              </p>
            </div>
            <label className="block text-xs font-semibold text-slate-700">
              Optional PDF to use instead of the generated question PDF
              <input
                type="file"
                accept="application/pdf,.pdf"
                onChange={handleQuestionBankPdfChange}
                className="mt-2 block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-slate-700 hover:file:bg-slate-200"
              />
            </label>
            {questionBankPdf && (
              <label className="flex items-start gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={questionOnlyConfirmed}
                  onChange={(event) => setQuestionOnlyConfirmed(event.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  I confirm <strong>{questionBankPdf.name}</strong> contains only student-facing
                  questions and does not include answer keys or sample answers.
                </span>
              </label>
            )}
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider px-2.5 py-1 rounded-md bg-orange-100 text-orange-700">
                {examData.examType === "MCQ" ? "New Multiple Choice Question" : "New Question & Answer Prompt"}
              </span>
              <span className="text-xs text-slate-500 font-medium">
                Total in set: <span className="text-orange-700 font-bold">{questionsList.length}</span>
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Question Prompt
              </label>
              <textarea
                name="question"
                rows="3"
                value={currentQuestion.question}
                onChange={handleQuestionChange}
                placeholder="Enter the question text"
                className="w-full p-3 bg-slate-50 border border-slate-200 focus:border-orange-500 focus:ring-2 focus:ring-orange-200 rounded-xl text-slate-800 text-sm outline-none transition-all"
              />
            </div>

            {/* If MCQ: 4 Options with Radio Selector */}
            {examData.examType === "MCQ" ? (
              <div className="space-y-3 pt-2">
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
                  Options (select the correct one)
                </label>
                {[1, 2, 3, 4].map((num) => {
                  const optKey = `option${num}`;
                  const optVal = currentQuestion[optKey];
                  const isChecked = currentQuestion.correctOption === optVal && optVal.trim() !== "";

                  return (
                    <div
                      key={num}
                      className={`flex items-center gap-3 p-2.5 rounded-xl border transition-all ${
                        isChecked ? "bg-emerald-50 border-emerald-400" : "bg-slate-50 border-slate-200"
                      }`}
                    >
                      <input
                        type="radio"
                        name="correctOptionRadio"
                        aria-label={`Option ${num} is correct`}
                        checked={isChecked}
                        onChange={() => {
                          if (optVal.trim()) {
                            setCurrentQuestion((prev) => ({ ...prev, correctOption: optVal }));
                          } else {
                            showWarning(`Enter option ${num} before selecting it as correct`);
                          }
                        }}
                        className="h-4 w-4 text-emerald-700 focus:ring-emerald-500 cursor-pointer"
                      />
                      <span className="text-xs font-bold text-slate-500 w-6">
                        {String.fromCharCode(64 + num)}.
                      </span>
                      <input
                        type="text"
                        name={optKey}
                        value={optVal}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCurrentQuestion((prev) => {
                            const updated = { ...prev, [optKey]: val };
                            if (prev.correctOption === optVal) {
                              updated.correctOption = val;
                            }
                            return updated;
                          });
                        }}
                        placeholder={`Option ${num} text`}
                        className="flex-1 bg-transparent text-sm text-slate-800 outline-none placeholder-slate-400"
                      />
                      {isChecked && (
                        <span className="text-xs font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-md">
                          Correct Choice
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              /* If Question-Answer: Sample Answer / Rubric */
              <div className="space-y-4 pt-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Sample Answer (optional)
                  </label>
                  <textarea
                    name="sampleAnswer"
                    rows="3"
                    value={currentQuestion.sampleAnswer}
                    onChange={handleQuestionChange}
                    placeholder="Model answer or rubric points..."
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 text-sm outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                      Marks for this Question
                    </label>
                    <input
                      type="number"
                      name="marks"
                      value={currentQuestion.marks}
                      onChange={handleQuestionChange}
                      min="1"
                      step="1"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                      Word Limit
                    </label>
                    <input
                      type="number"
                      name="wordLimit"
                      value={currentQuestion.wordLimit}
                      onChange={handleQuestionChange}
                      min="20"
                      step="50"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Add to List Button */}
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={handleAddQuestion}
                className="py-2.5 px-5 bg-slate-900 hover:bg-slate-800 text-white font-medium rounded-xl shadow-sm transition-all flex items-center gap-2 text-sm"
              >
                <Icon name="plus" className="w-4 h-4" />
                Add Question to Exam
              </button>
            </div>
          </div>

          {/* List of Added Questions */}
          {questionsList.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider">
                Added Questions ({questionsList.length})
              </h3>
              <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                {questionsList.map((q, idx) => (
                  <div
                    key={q.id || idx}
                    className="p-4 bg-white border border-slate-200 rounded-xl shadow-sm space-y-2 relative group"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-start gap-2">
                        <span className="font-bold text-orange-700 text-sm">Q{idx + 1}.</span>
                        <p className="text-sm font-semibold text-slate-800">{q.question}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveQuestion(idx)}
                        className="text-slate-500 hover:text-rose-600 p-1 transition-colors"
                        title="Remove question"
                      >
                        <Icon name="trash" className="w-4 h-4" />
                      </button>
                    </div>

                    {q.questionType === "MCQ" ? (
                      <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                        {[q.option1, q.option2, q.option3, q.option4].map((opt, oIdx) => {
                          const isCorrect = opt === q.correctOption;
                          return (
                            <div
                              key={oIdx}
                              className={`p-2 rounded-lg border ${
                                isCorrect
                                  ? "bg-emerald-50 border-emerald-300 text-emerald-800 font-semibold"
                                  : "bg-slate-50 border-slate-100 text-slate-600"
                              }`}
                            >
                              <span className="text-slate-500 mr-1.5">{String.fromCharCode(65 + oIdx)}:</span>
                              {opt}
                              {isCorrect && " ✓"}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-100 space-y-1">
                        <p>
                          <span className="font-semibold text-slate-700">Sample Answer:</span>{" "}
                          {q.sampleAnswer || "None specified"}
                        </p>
                        <p className="text-slate-500">
                          Marks: {q.marks} | Word limit: {q.wordLimit} words
                        </p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-xl text-sm transition-all"
            >
              ← Back to Details
            </button>

            <button
              type="button"
              disabled={loading || questionsList.length === 0}
              onClick={handleFinalSubmit}
              className="py-3 px-8 bg-emerald-700 hover:bg-emerald-800 active:bg-emerald-900 text-white font-bold rounded-xl shadow-md hover:shadow-lg transition-all flex items-center gap-2 text-sm disabled:opacity-50"
            >
              {loading
                ? "Submitting..."
                : `Submit for Approval (${questionsList.length} Questions) ✓`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
