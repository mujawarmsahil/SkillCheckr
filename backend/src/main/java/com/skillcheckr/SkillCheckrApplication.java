package com.skillcheckr;

import java.util.TimeZone;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
public class SkillCheckrApplication {

    public static void main(String[] args) {
        // Schedules are stored and compared in UTC, whatever zone the host is set to.
        TimeZone.setDefault(TimeZone.getTimeZone("UTC"));
        SpringApplication.run(SkillCheckrApplication.class, args);
    }

}