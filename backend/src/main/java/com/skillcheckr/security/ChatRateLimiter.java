package com.skillcheckr.security;

import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.LongSupplier;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Bounded, per-process fixed-window limiter for the AI assistant, keyed by user id. Every chat
 * message is a paid call to the AI provider, so one account must not be able to send an
 * unbounded number of them. Deployments with several replicas should also limit at the ingress.
 */
@Component
public class ChatRateLimiter {

    private static final int MAX_TRACKED_USERS = 10_000;
    private static final int PRUNE_EVERY_REQUESTS = 256;

    private final Map<Integer, Window> windows = new LinkedHashMap<>(128, 0.75f, true);
    private final int maxRequests;
    private final long windowNanos;
    private final LongSupplier nanoClock;
    private int requestsSincePrune;

    @Autowired
    public ChatRateLimiter(
            @Value("${app.ai.chat-rate-limit.requests:10}") int maxRequests,
            @Value("${app.ai.chat-rate-limit.window-seconds:60}") long windowSeconds) {
        this(maxRequests, windowSeconds, System::nanoTime);
    }

    ChatRateLimiter(int maxRequests, long windowSeconds, LongSupplier nanoClock) {
        this.maxRequests = Math.max(1, maxRequests);
        this.windowNanos = Math.max(1, windowSeconds) * 1_000_000_000L;
        this.nanoClock = nanoClock;
    }

    /**
     * @return seconds until the user's window resets, or zero when the request is allowed
     */
    public synchronized long tryConsume(int userId) {
        long now = nanoClock.getAsLong();
        if (++requestsSincePrune >= PRUNE_EVERY_REQUESTS) {
            pruneExpired(now);
            requestsSincePrune = 0;
        }

        Window window = windows.get(userId);
        if (window == null || now - window.startedAtNanos >= windowNanos) {
            if (window == null && windows.size() >= MAX_TRACKED_USERS) {
                removeLeastRecentlyUsed();
            }
            windows.put(userId, new Window(now));
            return 0;
        }

        if (window.requests >= maxRequests) {
            long remainingNanos = windowNanos - (now - window.startedAtNanos);
            return Math.max(1, (remainingNanos + 999_999_999L) / 1_000_000_000L);
        }

        window.requests++;
        return 0;
    }

    private void pruneExpired(long now) {
        windows.values().removeIf(window -> now - window.startedAtNanos >= windowNanos);
    }

    private void removeLeastRecentlyUsed() {
        Iterator<Integer> iterator = windows.keySet().iterator();
        if (iterator.hasNext()) {
            iterator.next();
            iterator.remove();
        }
    }

    private static final class Window {
        private final long startedAtNanos;
        private int requests = 1;

        private Window(long startedAtNanos) {
            this.startedAtNanos = startedAtNanos;
        }
    }
}
