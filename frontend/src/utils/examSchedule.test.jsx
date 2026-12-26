import { describe, expect, it } from "vitest";
import { formatUtcTimestamp, parseExamSchedule, toUtcExamWindow } from "./dateUtils";
import { isExamDateTimePassed } from "./examUtils";

// Run under several zones, as in dateUtils.test.jsx: TZ=Asia/Kolkata npm test, TZ=UTC npm test, ...
const pad = (n) => String(n).padStart(2, "0");
const localDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

describe("exam schedules in UTC", () => {
  it("reads the stored schedule as UTC instants", () => {
    const s = parseExamSchedule({ date: "2026-06-10T04:30:00", start_time: "04:30", end_time: "06:00" });
    expect(s.startDateTime.getTime()).toBe(Date.UTC(2026, 5, 10, 4, 30));
    expect(s.endDateTime.getTime()).toBe(Date.UTC(2026, 5, 10, 6, 0));
    expect(s.datePart).toBe(localDate(s.startDateTime));
    expect(s.startTimeStr).toBe(localTime(s.startDateTime));
    expect(s.endTimeStr).toBe(localTime(s.endDateTime));
  });

  it("treats an earlier end time as the next UTC day", () => {
    const exam = { date: "2026-06-09T23:30:00", start_time: "23:30", end_time: "01:30" };
    const at = (h, m) => parseExamSchedule(exam, new Date(Date.UTC(2026, 5, 10, h, m)));
    expect(at(1, 0).isExamActive).toBe(true);
    expect(at(1, 31).isExamExpired).toBe(true);
  });

  it.each([["10:00", "11:00"], ["00:15", "01:15"], ["05:00", "07:00"], ["18:00", "20:00"], ["22:30", "23:45"]])(
    "shows the teacher's own %s-%s back unchanged",
    (startTime, endTime) => {
      const sent = toUtcExamWindow({ startDate: "2026-06-10", startTime, endTime });
      const s = parseExamSchedule(sent);
      expect([s.datePart, s.startTimeStr, s.endTimeStr]).toEqual(["2026-06-10", startTime, endTime]);
    }
  );

  it("shows bare server timestamps in local time and leaves other text alone", () => {
    const d = new Date(Date.UTC(2026, 5, 10, 20, 5, 9));
    const expected = `${localDate(d)} ${localTime(d)}`;
    expect(formatUtcTimestamp("2026-06-10 20:05:09")).toBe(expected);
    expect(formatUtcTimestamp("2026-06-10T20:05:09")).toBe(expected);
    expect(formatUtcTimestamp("N/A")).toBe("N/A");
  });

  it("detects a finished exam", () => {
    expect(isExamDateTimePassed({ date: "2020-01-01T10:00", start_time: "10:00", end_time: "11:00" })).toBe(true);
    expect(isExamDateTimePassed({ date: "2099-01-01T10:00", start_time: "10:00", end_time: "11:00" })).toBe(false);
    expect(isExamDateTimePassed({ date: "" })).toBe(false);
  });
});
