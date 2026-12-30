"""Bound request bytes before application JSON parsing or ZIP buffering."""
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

# UTF-8/escaped Unicode and bounded message metadata fit within these envelopes.
_LIMITS = {
    "/api/extract": 160 * 1024,
    "/api/parse-whatsapp": 3 * 1024 * 1024,
    "/api/parse-whatsapp-zip": 15 * 1024 * 1024,
}


class RequestBodyLimitMiddleware:
    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        limit = _LIMITS.get(scope.get("path", "")) if scope["type"] == "http" and scope.get("method") == "POST" else None
        if limit is None:
            await self.app(scope, receive, send)
            return

        async def reject():
            await JSONResponse(status_code=413, content={
                "code": "PAYLOAD_TOO_LARGE", "detail": "Request exceeds the allowed size."
            })(scope, receive, send)

        for name, value in scope.get("headers", []):
            if name.lower() == b"content-length":
                try:
                    if int(value) > limit:
                        await reject()
                        return
                except ValueError:
                    # The ASGI server normally rejects malformed framing. Still count bytes below.
                    pass

        # Bound actual bytes even with omitted/untrusted Content-Length.
        # Replay one bounded body to downstream parsing, never the oversized body.
        body = bytearray()
        while True:
            event = await receive()
            if event["type"] == "http.disconnect":
                return
            chunk = event.get("body", b"")
            if len(chunk) > limit - len(body):
                await reject()
                return
            body.extend(chunk)
            if not event.get("more_body", False):
                break
        buffered = bytes(body)
        del body
        delivered = False

        async def replay():
            nonlocal delivered
            if not delivered:
                delivered = True
                return {"type": "http.request", "body": buffered, "more_body": False}
            return await receive()

        await self.app(scope, replay, send)
