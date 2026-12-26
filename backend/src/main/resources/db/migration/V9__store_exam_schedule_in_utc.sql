-- Exam schedules are now stored in UTC. Existing rows were entered as India wall-clock time
-- (UTC+05:30, no daylight saving), so move them back by 330 minutes.
--
-- MySQL applies single-table SET clauses left to right, so exam_date must be computed from the
-- original start_time before start_time itself is converted. An end_time that lands at or before
-- start_time means the window runs past midnight UTC.
UPDATE `exam`
SET `end_time`   = TIME(TIMESTAMP('2000-01-02', `end_time`) - INTERVAL 330 MINUTE),
    `exam_date`  = TIMESTAMP(DATE(`exam_date`), `start_time`) - INTERVAL 330 MINUTE,
    `start_time` = TIME(TIMESTAMP('2000-01-02', `start_time`) - INTERVAL 330 MINUTE);
