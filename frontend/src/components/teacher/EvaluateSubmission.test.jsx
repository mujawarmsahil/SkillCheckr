import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import EvaluateSubmission from "./EvaluateSubmission";
import { awardAnswerMarks, getEvaluationItems, getExamSubmissions } from "../../api/examApi";

const toast = vi.hoisted(() => ({ showSuccess: vi.fn(), showError: vi.fn() }));
vi.mock("../../context/ToastContext", () => ({ useToast: () => toast }));
vi.mock("../../api/examApi", () => ({
  getExamSubmissions: vi.fn(),
  getEvaluationItems: vi.fn(),
  awardAnswerMarks: vi.fn(),
}));

const submission = (attemptId, studentName) => ({
  attemptId, studentName, marksObtained: 0, totalMarks: 10, percentage: 0,
  attemptStatus: "SUBMITTED", pendingEvaluation: true,
});
const item = (awardedMarks) => ({
  questionId: 1, questionOrder: 1, question: "Explain sets", questionType: "QUESTION_ANSWER",
  marks: 10, awardedMarks, requiresEvaluation: true,
});
const openStudent = async (index) =>
  fireEvent.click((await screen.findAllByRole("button", { name: "Grade" }))[index]);
const backToList = () => fireEvent.click(screen.getByRole("button", { name: /All submissions/ }));

beforeEach(() => {
  vi.clearAllMocks();
  getExamSubmissions.mockResolvedValue([submission(11, "Student A"), submission(22, "Student B")]);
  getEvaluationItems.mockImplementation(async (_, attemptId) => [item(attemptId === 11 ? null : 3)]);
});
afterEach(cleanup);

it("does not carry typed marks over to the next student", async () => {
  render(<EvaluateSubmission examId={5} onClose={vi.fn()} />);
  await openStudent(0);
  fireEvent.change(await screen.findByRole("spinbutton"), { target: { value: "9" } });
  backToList();
  await openStudent(1);

  expect((await screen.findByRole("spinbutton")).value).toBe("3");
});

it("does not show a late save for the previous student on the next one", async () => {
  let finishSave;
  awardAnswerMarks.mockReturnValue(new Promise((resolve) => { finishSave = resolve; }));
  render(<EvaluateSubmission examId={5} onClose={vi.fn()} />);
  await openStudent(0);
  fireEvent.change(await screen.findByRole("spinbutton"), { target: { value: "9" } });
  fireEvent.click(screen.getByRole("button", { name: "Save Marks" }));
  backToList();
  await openStudent(1);
  await screen.findByRole("spinbutton");
  finishSave({});

  await waitFor(() => expect(toast.showSuccess).toHaveBeenCalled());
  expect(awardAnswerMarks).toHaveBeenCalledWith(5, 11, 1, 9);
  expect(screen.getByRole("spinbutton").value).toBe("3");
});
