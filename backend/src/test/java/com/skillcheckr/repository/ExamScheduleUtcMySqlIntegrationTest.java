package com.skillcheckr.repository;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.mysql.MySQLContainer;

import com.skillcheckr.persistence.repository.ExamJpaRepository;

/** Checks the UTC schedule migration and the closed-window SQL against a real MySQL server. */
@Testcontainers(disabledWithoutDocker = true)
class ExamScheduleUtcMySqlIntegrationTest {

    @Container
    private static final MySQLContainer MYSQL = new MySQLContainer("mysql:8.4");

    private static SingleConnectionDataSource dataSource;
    private static JdbcTemplate jdbc;

    @BeforeAll
    static void migrateRowsWrittenBeforeTheUtcChange() {
        dataSource = new SingleConnectionDataSource(MYSQL.getJdbcUrl(), MYSQL.getUsername(), MYSQL.getPassword(), true);
        jdbc = new JdbcTemplate(dataSource);
        Flyway.configure().dataSource(dataSource).target("8").load().migrate();
        jdbc.update("INSERT INTO subject (subject_id, subject_name, subject_code) VALUES (1, 'Physics', 'PHY')");
        insert("morning", "2026-06-10 10:00:00", "10:00:00", "11:30:00");
        insert("date only", "2026-06-10 00:00:00", "10:00:00", "11:30:00");
        insert("crosses utc midnight", "2026-06-10 05:00:00", "05:00:00", "07:00:00");
        insert("before utc midnight", "2026-06-01 01:00:00", "01:00:00", "02:00:00");
        Flyway.configure().dataSource(dataSource).load().migrate();
    }

    @AfterAll
    static void close() {
        dataSource.destroy();
    }

    @Test
    void migrationMovesIndianWallClockSchedulesToUtc() {
        assertThat(schedule("morning")).isEqualTo("2026-06-10 04:30:00|04:30:00|06:00:00");
        assertThat(schedule("date only")).isEqualTo("2026-06-10 04:30:00|04:30:00|06:00:00");
        assertThat(schedule("crosses utc midnight")).isEqualTo("2026-06-09 23:30:00|23:30:00|01:30:00");
        assertThat(schedule("before utc midnight")).isEqualTo("2026-05-31 19:30:00|19:30:00|20:30:00");
    }

    @Test
    void endedRecognisesWindowsThatRunPastMidnight() {
        jdbc.execute("SET time_zone = '+00:00'");
        jdbc.execute("SET TIMESTAMP = UNIX_TIMESTAMP('2031-03-10 00:30:00')");
        try {
            insert("open overnight", "2031-03-09 23:30:00", "23:30:00", "01:30:00");
            insert("closed overnight", "2031-03-09 23:30:00", "23:30:00", "00:15:00");
            insert("closed yesterday", "2031-03-09 10:00:00", "10:00:00", "11:00:00");
            insert("closed today", "2031-03-10 00:00:00", "00:00:00", "00:20:00");
            insert("later today", "2031-03-10 10:00:00", "10:00:00", "11:00:00");
            insert("overnight later today", "2031-03-10 23:00:00", "23:00:00", "00:10:00");
            insert("overnight two days ago", "2031-03-08 23:30:00", "23:30:00", "01:30:00");

            List<String> ended = jdbc.queryForList("SELECT exam_name FROM exam WHERE exam_date > '2031-01-01' AND "
                    + ExamJpaRepository.ENDED, String.class);

            assertThat(ended).containsExactlyInAnyOrder("closed overnight", "closed yesterday", "closed today",
                    "overnight two days ago");
        } finally {
            jdbc.execute("SET TIMESTAMP = DEFAULT");
        }
    }

    private static void insert(String name, String date, String start, String end) {
        jdbc.update("INSERT INTO exam (subject_id, exam_name, exam_date, start_time, end_time, duration_minutes, "
                + "total_marks, pass_marks, status) VALUES (1, ?, ?, ?, ?, 15, 10, 4, 'Upcoming')", name, date, start, end);
    }

    private static String schedule(String name) {
        return jdbc.queryForObject("SELECT CONCAT_WS('|', DATE_FORMAT(exam_date, '%Y-%m-%d %H:%i:%s'), "
                + "TIME_FORMAT(start_time, '%H:%i:%s'), TIME_FORMAT(end_time, '%H:%i:%s')) FROM exam WHERE exam_name = ?",
                String.class, name);
    }
}
