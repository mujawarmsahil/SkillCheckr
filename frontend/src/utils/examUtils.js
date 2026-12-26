import { parseExamSchedule } from "./dateUtils";

export const isExamDateTimePassed = (exam) => {
  if (!exam) return false;
  if (exam.status === "Completed") return true;
  if (!exam.date && !exam.exam_date) return false;
  return parseExamSchedule(exam).isExamExpired;
};

export const getOptionAnswerId = (question, optionKey) => {
  const optionIndex = Number(optionKey.replace("option", "")) - 1;
  const option = question?.options?.[optionIndex];
  return (
    option?.answerId ||
    option?.answer_id ||
    question?.[`${optionKey}AnswerId`] ||
    question?.[`${optionKey}_answer_id`] ||
    question?.[`${optionKey}Id`] ||
    question?.[`${optionKey}_id`]
  );
};
