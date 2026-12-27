"""Lightweight in-memory sliding-window rate limiter for single-worker stateless deployment."""

from __future__ import annotations

import math
import time
from collections import deque
from collections.abc import Callable


class SlidingWindowRateLimiter:
    """Bounds per-client request volume without external storage or request-body logging."""

    def __init__(
        self,
        max_requests: int,
        window_seconds: float,
        *,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._clock = clock
        self._buckets: dict[str, deque[float]] = {}

    def _prune_stale_buckets(self, cutoff: float) -> None:
        stale = [key for key, hits in self._buckets.items() if not hits or hits[-1] <= cutoff]
        for key in stale:
            del self._buckets[key]

    def allow(self, key: str) -> tuple[bool, int]:
        """Return (allowed, retry_after_seconds)."""
        now = self._clock()
        cutoff = now - self.window_seconds
        if len(self._buckets) > 1000:
            self._prune_stale_buckets(cutoff)

        hits = self._buckets.get(key)
        if hits is None:
            hits = deque()
            self._buckets[key] = hits

        while hits and hits[0] <= cutoff:
            hits.popleft()

        if len(hits) >= self.max_requests:
            retry_after = max(1, math.ceil(self.window_seconds - (now - hits[0])))
            return False, retry_after

        hits.append(now)
        return True, 0
