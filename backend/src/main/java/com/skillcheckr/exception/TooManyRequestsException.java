package com.skillcheckr.exception;

/**
 * Raised when a caller exceeds a per-user request quota. The handler answers 429 and sends
 * {@code Retry-After} so clients know when to try again.
 */
public class TooManyRequestsException extends AttemptException {

    private final long retryAfterSeconds;

    public TooManyRequestsException(String message, long retryAfterSeconds) {
        super(429, message);
        this.retryAfterSeconds = Math.max(1, retryAfterSeconds);
    }

    public long getRetryAfterSeconds() {
        return retryAfterSeconds;
    }
}
