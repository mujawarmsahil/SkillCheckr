import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TakeExam from "./TakeExam";

const mocks = vi.hoisted(() => ({
  onExpire: null,
  flushPendingSaves: vi.fn(),
  submitExamAttempt: vi.fn(),
  setResultData: vi.fn(),
  showError: vi.fn(),
  showWarning: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock("react-router-dom", () => ({
  useParams: () => ({ examId: "5" }),
  useLocation: () => ({ state: null }),
  useNavigate: () => vi.fn(),
}));

vi.mock("../../context/ToastContext", () => ({
  useToast: () => ({
    showSuccess: mocks.showSuccess,
    showError: mocks.showError,
    showWarning: mocks.showWarning,
  }),
}));

vi.mock("../../api/attemptApi", () => ({
  submitExamAttempt: mocks.submitExamAttempt,
}));

vi.mock("../../hooks/useExamAttempt", () => ({
  useExamAttempt: () => ({
    exam: { exam_name: "Algebra", exam_type: "QUESTION_ANSWER" },
    questions: [{ question_id: 1, question: "Explain sets", questionType: "QUESTION_ANSWER" }],
    attemptSession: { examId: 5, attemptId: 42, expiresAt: "2026-01-01T10:00:00" },
    loading: false,
    alreadySubmitted: false,
    resultData: null,
    setResultData: mocks.setResultData,
    accessBlocked: null,
    setAccessBlocked: vi.fn(),
    initialAnswers: [],
    loadExamAndAttempt: vi.fn(),
  }),
}));

vi.mock("../../hooks/useExamTimer", () => ({
  useExamTimer: ({ onExpire }) => {
    mocks.onExpire = onExpire;
    return { timeLeftSeconds: 0, isAttemptExpired: true, formattedTime: "00:00" };
  },
}));

vi.mock("../../hooks/useAttemptAnswers", () => ({
  useAttemptAnswers: () => ({
    mcqAnswers: {},
    textAnswers: {},
    restoreSavedAnswers: vi.fn(),
    handleSelectOption: vi.fn(),
    handleTextAnswerChange: vi.fn(),
    answeredCount: 0,
    flushPendingSaves: mocks.flushPendingSaves,
    suspendSaves: vi.fn(),
    resumeSaves: vi.fn(),
  }),
}));

describe("TakeExam time expiry", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.submitExamAttempt.mockResolvedValue({ status: "Submitted for Evaluation" });
  });

  afterEach(() => {
    cleanup();
  });

  it("still submits when the last answer cannot be saved because time ran out", async () => {
    // The server rejects saves after expiry, so the final debounced save fails.
    mocks.flushPendingSaves.mockResolvedValue(false);
    render(<TakeExam />);

    await act(async () => {
      await mocks.onExpire();
    });

    expect(mocks.submitExamAttempt).toHaveBeenCalledWith("5", 42);
    expect(mocks.setResultData).toHaveBeenCalledWith({ status: "Submitted for Evaluation" });
    expect(mocks.showWarning).toHaveBeenCalled();
    expect(mocks.showError).not.toHaveBeenCalled();
  });
});
