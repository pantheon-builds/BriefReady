import asyncio
import logging
import time
import uuid

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from config import get_settings
from llm_adapter import extract_brief
from rate_limit import SlidingWindowRateLimiter
from schemas import BriefResponse, ExtractRequest, HealthResponse

settings = get_settings()
_rate_limiter = SlidingWindowRateLimiter(
    max_requests=settings.rate_limit_requests,
    window_seconds=settings.rate_limit_window_seconds,
)
_concurrency_semaphore = asyncio.Semaphore(settings.max_concurrent_extractions)

logging.basicConfig(
    level=getattr(logging, settings.log_level.upper(), logging.INFO),
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
logger = logging.getLogger("briefready.api")

app = FastAPI(
    title="BriefReady API",
    version="0.1.0",
    docs_url="/docs",
    redoc_url=None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type"],
)


@app.middleware("http")
async def log_request_metadata(request: Request, call_next):
    # Zero-body logging: metadata only (never log headers, query strings, bodies, or keys).
    request_id = uuid.uuid4().hex[:8]
    start = time.perf_counter()
    try:
        response = await call_next(request)
    except Exception:
        duration_ms = (time.perf_counter() - start) * 1000
        logger.error(
            "request_id=%s method=%s path=%s status=500 duration_ms=%.1f",
            request_id,
            request.method,
            request.url.path,
            duration_ms,
        )
        raise

    duration_ms = (time.perf_counter() - start) * 1000
    logger.info(
        "request_id=%s method=%s path=%s status=%d duration_ms=%.1f",
        request_id,
        request.method,
        request.url.path,
        response.status_code,
        duration_ms,
    )
    return response


@app.exception_handler(RequestValidationError)
async def handle_validation_error(_request: Request, exc: RequestValidationError) -> JSONResponse:
    # Strip raw input values so invalid/oversized client messages are never echoed back.
    errors = [
        {"loc": list(err["loc"]), "msg": err["msg"], "type": err["type"]}
        for err in exc.errors()
    ]
    return JSONResponse(status_code=422, content={"detail": errors})


@app.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    return HealthResponse(status="ok")


def _client_key(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",", 1)[0].strip() or "unknown"
    return request.client.host if request.client else "unknown"


@app.post("/api/extract", response_model=BriefResponse)
async def extract(payload: ExtractRequest, request: Request) -> BriefResponse | JSONResponse:
    allowed, retry_after = _rate_limiter.allow(_client_key(request))
    if not allowed:
        return JSONResponse(
            status_code=429,
            headers={"Retry-After": str(retry_after)},
            content={"detail": "Too many extraction requests. Please wait a moment and retry."},
        )

    try:
        await asyncio.wait_for(_concurrency_semaphore.acquire(), timeout=0.05)
    except TimeoutError:
        return JSONResponse(
            status_code=429,
            headers={"Retry-After": "2"},
            content={"detail": "Extraction service is busy. Please retry in a moment."},
        )

    try:
        # Run blocking SDK call off the event loop so /health stays responsive with workers=1.
        messages = payload.resolved_messages()
        combined = payload.combined_text()
        return await asyncio.to_thread(
            extract_brief,
            combined,
            settings,
            messages=messages,
            rubric_override=payload.rubric_override,
        )
    finally:
        _concurrency_semaphore.release()
