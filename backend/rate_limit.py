"""Lightweight in-memory sliding-window rate limiter for single-worker stateless deployment."""

from __future__ import annotations

import math
import time
from collections import deque
from collections.abc import Callable


DAY_SECONDS = 86400.0


class SlidingWindowRateLimiter:
    """Bounds per-IP (minute + daily) and global daily volume without external storage."""

    def __init__(
        self,
        max_requests: int,
        window_seconds: float,
        *,
        max_daily_per_ip: int | None = None,
        max_global_daily: int | None = None,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self.max_daily_per_ip = max_daily_per_ip
        self.max_global_daily = max_global_daily
        self._clock = clock
        self._buckets: dict[str, deque[float]] = {}
        self._daily_buckets: dict[str, deque[float]] = {}
        self._global_daily: deque[float] = deque()

    @staticmethod
    def _evict_expired(hits: deque[float], cutoff: float) -> None:
        while hits and hits[0] <= cutoff:
            hits.popleft()

    @staticmethod
    def _prune_stale_map(buckets: dict[str, deque[float]], cutoff: float) -> None:
        stale = [key for key, hits in buckets.items() if not hits or hits[-1] <= cutoff]
        for key in stale:
            del buckets[key]

    def _retry_after(self, hits: deque[float], now: float, window: float) -> int:
        return max(1, math.ceil(window - (now - hits[0])))

    def allow(self, key: str) -> tuple[bool, int]:
        """Return (allowed, retry_after_seconds)."""
        now = self._clock()
        short_cutoff = now - self.window_seconds
        day_cutoff = now - DAY_SECONDS

        if len(self._buckets) > 1000:
            self._prune_stale_map(self._buckets, short_cutoff)
        if len(self._daily_buckets) > 1000:
            self._prune_stale_map(self._daily_buckets, day_cutoff)

        # Reject at global quota before allocating new per-client buckets.
        if self.max_global_daily is not None:
            self._evict_expired(self._global_daily, day_cutoff)
            if len(self._global_daily) >= self.max_global_daily:
                return False, self._retry_after(self._global_daily, now, DAY_SECONDS)

        hits = self._buckets.get(key, deque())
        self._evict_expired(hits, short_cutoff)
        if len(hits) >= self.max_requests:
            return False, self._retry_after(hits, now, self.window_seconds)

        daily_hits: deque[float] | None = None
        if self.max_daily_per_ip is not None:
            daily_hits = self._daily_buckets.get(key, deque())
            self._evict_expired(daily_hits, day_cutoff)
            if len(daily_hits) >= self.max_daily_per_ip:
                return False, self._retry_after(daily_hits, now, DAY_SECONDS)

        self._buckets[key] = hits
        hits.append(now)
        if daily_hits is not None:
            self._daily_buckets[key] = daily_hits
            daily_hits.append(now)
        if self.max_global_daily is not None:
            self._global_daily.append(now)
        return True, 0
