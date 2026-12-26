package com.skillcheckr.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.concurrent.atomic.AtomicLong;

import org.junit.jupiter.api.Test;

class ChatRateLimiterTest {

    private static final long SECOND = 1_000_000_000L;

    @Test
    void allowsRequestsUpToTheLimitThenReportsRetryAfter() {
        AtomicLong clock = new AtomicLong(0);
        ChatRateLimiter limiter = new ChatRateLimiter(3, 60, clock::get);

        assertEquals(0, limiter.tryConsume(1));
        assertEquals(0, limiter.tryConsume(1));
        assertEquals(0, limiter.tryConsume(1));

        clock.set(20 * SECOND);
        assertEquals(40, limiter.tryConsume(1));
    }

    @Test
    void limitsEachUserSeparately() {
        ChatRateLimiter limiter = new ChatRateLimiter(1, 60, () -> 0L);

        assertEquals(0, limiter.tryConsume(1));
        assertTrue(limiter.tryConsume(1) > 0);
        assertEquals(0, limiter.tryConsume(2));
    }

    @Test
    void resetsAfterTheWindow() {
        AtomicLong clock = new AtomicLong(0);
        ChatRateLimiter limiter = new ChatRateLimiter(1, 60, clock::get);

        assertEquals(0, limiter.tryConsume(1));
        assertTrue(limiter.tryConsume(1) > 0);

        clock.set(60 * SECOND);
        assertEquals(0, limiter.tryConsume(1));
    }
}
