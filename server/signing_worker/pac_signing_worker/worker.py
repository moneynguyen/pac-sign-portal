import base64
import json
import sys

from .errors import SigningError
from .pkcs12 import PfxLoadError, load_signer
from .protocol import MAX_REQUEST_BYTES, ProtocolError, parse_request
from .signing import append_signature
from .validation import inspect_pdf


def _failure(code: str, message: str) -> dict[str, object]:
    return {"ok": False, "code": code, "message": message}


def handle_request(raw_request: bytes) -> dict[str, object]:
    try:
        request = parse_request(raw_request)
    except ProtocolError:
        return _failure("INVALID_REQUEST", "Signing request is invalid.")

    try:
        signer = load_signer(request.pfx_bytes, request.password)
    except PfxLoadError:
        return _failure("INVALID_PFX", "Signing certificate or password is invalid.")

    try:
        signed_pdf = append_signature(
            request.pdf_bytes,
            signer,
            field_name=request.field_name,
            rect=request.rect,
            page_index=request.page_index,
            template=request.template,
            image_bytes=request.image_bytes,
            display_name=request.display_name,
            signing_time=request.signing_time,
        )
        inspection = inspect_pdf(signed_pdf, for_signing=False)
        return {
            "ok": True,
            "signedPdfBase64": base64.b64encode(signed_pdf).decode("ascii"),
            "signatureCount": inspection.signature_count,
        }
    except SigningError as exc:
        safe_messages = {
            "INVALID_PDF": "PDF structure is invalid or unsupported.",
            "INVALID_SIGNATURE": "An existing PDF signature is invalid.",
            "MODIFICATION_FORBIDDEN": "An existing signature forbids this change.",
            "UNSUPPORTED_PDF": "This PDF is not supported for signing.",
            "SIGNING_FAILED": "PDF signing or verification failed.",
        }
        return _failure(exc.code, safe_messages.get(exc.code, "PDF signing failed."))
    except Exception:
        return _failure("SIGNING_FAILED", "PDF signing or verification failed.")


def _read_limited(stream, limit: int) -> bytes:
    payload = bytearray()
    while True:
        chunk = stream.read(min(64 * 1024, limit + 1 - len(payload)))
        if not chunk:
            break
        payload.extend(chunk)
        if len(payload) > limit:
            raise ProtocolError("Worker request exceeds its size limit.")
    return bytes(payload)


def main() -> int:
    try:
        response = handle_request(_read_limited(sys.stdin.buffer, MAX_REQUEST_BYTES))
    except ProtocolError:
        response = _failure("INVALID_REQUEST", "Signing request exceeds its size limit.")
    sys.stdout.write(json.dumps(response, separators=(",", ":")))
    sys.stdout.flush()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
