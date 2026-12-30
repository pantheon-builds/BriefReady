import asyncio
import logging
import time
import uuid

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from config import Settings, get_settings
from llm_adapter import extract_brief
from rate_limit import SlidingWindowRateLimiter
from security import RequestBodyLimitMiddleware
from schemas import (
    BriefResponse,
    ClientMessage,
    ExtractRequest,
    HealthResponse,
    ParseWhatsAppRequest,
    ParseWhatsAppResponse,
)
from whatsapp_parser import (
    MAX_ZIP_EXTRACTED_BYTES,
    extract_chat_text_from_zip,
    parse_whatsapp_chat,
)

settings = get_settings()
_rate_limiter = SlidingWindowRateLimiter(
    max_requests=settings.rate_limit_requests,
    window_seconds=settings.rate_limit_window_seconds,
    max_daily_per_ip=settings.rate_limit_daily_per_ip,
    max_global_daily=settings.rate_limit_global_daily,
)
_concurrency_semaphore = asyncio.Semaphore(settings.max_concurrent_extractions)

logging.basicConfig(
    level=getattr(logging, settings.log_level.upper(), logging.INFO),
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
logger = logging.getLogger("briefready.api")


def _client_key(request: Request) -> str:
    # ASGI server owns proxy trust. Never accept client-supplied forwarding headers here.
    return request.client.host if request.client else "unknown"


def create_app(app_settings: Settings) -> FastAPI:
    docs_enabled = not app_settings.is_production
    application = FastAPI(
        title="BriefReady API",
        version="0.1.0",
        docs_url="/docs" if docs_enabled else None,
        redoc_url=None,
        openapi_url="/openapi.json" if docs_enabled else None,
    )

    application.add_middleware(RequestBodyLimitMiddleware)
    application.add_middleware(
        CORSMiddleware,
        allow_origins=app_settings.cors_origin_list,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type"],
    )

    @application.middleware("http")
    async def log_request_metadata(request: Request, call_next):
        # Zero-body logging: metadata only (never log headers, query strings, bodies, or keys).
        request_id = uuid.uuid4().hex[:8]
        start = time.perf_counter()
        path = request.url.path if request.url.path in {"/health", "/api/extract", "/api/parse-whatsapp", "/api/parse-whatsapp-zip", "/docs", "/openapi.json"} else "<other>"
        try:
            response = await call_next(request)
        except Exception:
            duration_ms = (time.perf_counter() - start) * 1000
            logger.error(
                "request_id=%s method=%s path=%s status=500 code=INTERNAL_ERROR duration_ms=%.1f",
                request_id,
                request.method,
                path,
                duration_ms,
            )
            response = JSONResponse(
                status_code=500,
                content={
                    "code": "INTERNAL_ERROR",
                    "detail": "An internal server error occurred. Please retry.",
                },
            )

        if path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
            response.headers["X-Content-Type-Options"] = "nosniff"
        duration_ms = (time.perf_counter() - start) * 1000
        logger.info(
            "request_id=%s method=%s path=%s status=%d duration_ms=%.1f",
            request_id,
            request.method,
            path,
            response.status_code,
            duration_ms,
        )
        return response

    @application.exception_handler(RequestValidationError)
    async def handle_validation_error(_request: Request, exc: RequestValidationError) -> JSONResponse:
        # Strip raw input values so invalid/oversized client messages are never echoed back.
        errors = [
            {"loc": list(err["loc"]), "msg": err["msg"], "type": err["type"]}
            for err in exc.errors()
        ]
        return JSONResponse(status_code=422, content={"detail": errors})

    @application.get("/health", response_model=HealthResponse)
    async def health() -> HealthResponse:
        return HealthResponse(status="ok")

    @application.post("/api/parse-whatsapp", response_model=ParseWhatsAppResponse)
    async def parse_whatsapp(
        payload: ParseWhatsAppRequest,
        request: Request,
    ) -> ParseWhatsAppResponse | JSONResponse:
        allowed, retry_after = _rate_limiter.allow(_client_key(request))
        if not allowed:
            return JSONResponse(
                status_code=429,
                headers={"Retry-After": str(retry_after)},
                content={
                    "code": "RATE_LIMITED",
                    "detail": "Too many requests. Please wait a moment and retry.",
                },
            )
        parsed = await asyncio.to_thread(parse_whatsapp_chat, payload.text, user_sender_name=payload.user_sender_name)
        return ParseWhatsAppResponse(
            date_order=parsed.date_order,
            dropped_system_lines=parsed.dropped_system_lines,
            messages=[
                ClientMessage(
                    id=msg.id,
                    sender=msg.role,
                    speaker=msg.speaker,
                    timestamp=msg.timestamp,
                    text=msg.text,
                )
                for msg in parsed.messages
            ],
        )

    @application.post("/api/parse-whatsapp-zip", response_model=ParseWhatsAppResponse)
    async def parse_whatsapp_zip(
        request: Request,
        user_sender_name: str | None = None,
    ) -> ParseWhatsAppResponse | JSONResponse:
        allowed, retry_after = _rate_limiter.allow(_client_key(request))
        if not allowed:
            return JSONResponse(
                status_code=429,
                headers={"Retry-After": str(retry_after)},
                content={
                    "code": "RATE_LIMITED",
                    "detail": "Too many requests. Please wait a moment and retry.",
                },
            )
        # Bound raw upload body to avoid unbounded memory reads.
        raw_zip = await request.body()
        if len(raw_zip) > MAX_ZIP_EXTRACTED_BYTES:
            return JSONResponse(
                status_code=413,
                content={"code": "PAYLOAD_TOO_LARGE", "detail": "ZIP upload exceeds the 15 MB limit."},
            )
        try:
            chat_text = await asyncio.to_thread(extract_chat_text_from_zip, raw_zip)
        except ValueError as exc:
            return JSONResponse(
                status_code=400,
                content={"code": "INVALID_ZIP", "detail": str(exc)},
            )
        parsed = await asyncio.to_thread(parse_whatsapp_chat, chat_text, user_sender_name=user_sender_name)
        return ParseWhatsAppResponse(
            date_order=parsed.date_order,
            dropped_system_lines=parsed.dropped_system_lines,
            messages=[
                ClientMessage(
                    id=msg.id,
                    sender=msg.role,
                    speaker=msg.speaker,
                    timestamp=msg.timestamp,
                    text=msg.text,
                )
                for msg in parsed.messages
            ],
        )

    @application.post("/api/extract", response_model=BriefResponse)
    async def extract(payload: ExtractRequest, request: Request) -> BriefResponse | JSONResponse:
        allowed, retry_after = _rate_limiter.allow(_client_key(request))
        if not allowed:
            return JSONResponse(
                status_code=429,
                headers={"Retry-After": str(retry_after)},
                content={
                    "code": "RATE_LIMITED",
                    "detail": "Too many extraction requests. Please wait a moment and retry.",
                },
            )

        try:
            await asyncio.wait_for(_concurrency_semaphore.acquire(), timeout=0.05)
        except TimeoutError:
            return JSONResponse(
                status_code=429,
                headers={"Retry-After": "2"},
                content={
                    "code": "RATE_LIMITED",
                    "detail": "Extraction service is busy. Please retry in a moment.",
                },
            )

        try:
            # Run blocking SDK call off the event loop so /health stays responsive with workers=1.
            messages = payload.resolved_messages()
            combined = payload.combined_text()
            return await asyncio.to_thread(
                extract_brief,
                combined,
                app_settings,
                messages=messages,
                rubric_override=payload.rubric_override,
            )
        finally:
            _concurrency_semaphore.release()

    return application


app = create_app(settings)
