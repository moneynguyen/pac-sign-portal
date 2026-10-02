import base64
import binascii
import json
import math
import re
from dataclasses import dataclass
from datetime import datetime
from typing import Literal

MAX_REQUEST_BYTES = 40 * 1024 * 1024
MAX_PDF_BYTES = 20 * 1024 * 1024
MAX_PFX_BYTES = 10 * 1024 * 1024
MAX_IMAGE_BYTES = 2 * 1024 * 1024
MAX_PASSWORD_BYTES = 4096
FIELD_NAME_PATTERN = re.compile(r"^[A-Za-z][A-Za-z0-9_-]{0,126}$")


class ProtocolError(ValueError):
    """Raised when a worker request violates the private IPC contract."""


@dataclass(frozen=True)
class SigningRequest:
    pdf_bytes: bytes
    pfx_bytes: bytes
    password: bytes
    field_name: str
    page_index: int
    rect: tuple[float, float, float, float]
    template: Literal["O1", "O2", "O3"]
    image_bytes: bytes
    display_name: str | None
    signing_time: datetime | None


def _decode_base64(value: object, field: str, max_bytes: int) -> bytes:
    if not isinstance(value, str) or len(value) > ((max_bytes + 2) // 3) * 4:
        raise ProtocolError(f"{field} is missing or exceeds its size limit.")
    try:
        result = base64.b64decode(value, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ProtocolError(f"{field} is not valid base64.") from exc
    if not result or len(result) > max_bytes:
        raise ProtocolError(f"{field} is empty or exceeds its size limit.")
    return result


def parse_request(raw: bytes) -> SigningRequest:
    if not isinstance(raw, bytes) or not raw or len(raw) > MAX_REQUEST_BYTES:
        raise ProtocolError("Worker request is empty or exceeds its size limit.")
    try:
        value = json.loads(raw.decode("utf-8"), parse_constant=lambda _: (_ for _ in ()).throw(ValueError()))
    except (UnicodeDecodeError, json.JSONDecodeError, ValueError) as exc:
        raise ProtocolError("Worker request is not valid JSON.") from exc

    if not isinstance(value, dict) or value.get("version") != 1 or value.get("operation") != "sign":
        raise ProtocolError("Worker request version or operation is not supported.")

    pdf_bytes = _decode_base64(value.get("pdfBase64"), "PDF", MAX_PDF_BYTES)
    if not pdf_bytes.startswith(b"%PDF-"):
        raise ProtocolError("PDF header is invalid.")
    pfx_bytes = _decode_base64(value.get("pfxBase64"), "PKCS#12", MAX_PFX_BYTES)
    image_bytes = _decode_base64(
        (value.get("appearance") or {}).get("imageBase64")
        if isinstance(value.get("appearance"), dict)
        else None,
        "Signature image",
        MAX_IMAGE_BYTES,
    )

    password_value = value.get("password")
    if not isinstance(password_value, str):
        raise ProtocolError("PKCS#12 password is invalid.")
    password = password_value.encode("utf-8")
    if len(password) > MAX_PASSWORD_BYTES:
        raise ProtocolError("PKCS#12 password exceeds its size limit.")

    field_name = value.get("fieldName")
    if not isinstance(field_name, str) or not FIELD_NAME_PATTERN.fullmatch(field_name):
        raise ProtocolError("Signature field name is invalid.")

    page_index = value.get("pageIndex")
    if not isinstance(page_index, int) or isinstance(page_index, bool) or page_index < 0 or page_index >= 100:
        raise ProtocolError("Signature page is invalid.")

    rect_value = value.get("rect")
    if not isinstance(rect_value, list) or len(rect_value) != 4:
        raise ProtocolError("Signature rectangle is invalid.")
    if any(isinstance(item, bool) or not isinstance(item, (int, float)) for item in rect_value):
        raise ProtocolError("Signature rectangle is invalid.")
    rect = tuple(float(item) for item in rect_value)
    if not all(math.isfinite(item) for item in rect) or rect[2] <= rect[0] or rect[3] <= rect[1]:
        raise ProtocolError("Signature rectangle is invalid.")

    appearance = value.get("appearance")
    if not isinstance(appearance, dict) or appearance.get("template") not in {"O1", "O2", "O3"}:
        raise ProtocolError("Signature appearance template is invalid.")
    template = appearance["template"]
    display_name = appearance.get("displayName")
    if template == "O2":
        if not isinstance(display_name, str) or not display_name.strip() or len(display_name) > 256:
            raise ProtocolError("O2 requires a valid signer display name.")
        display_name = display_name.strip()
    elif display_name is not None and (not isinstance(display_name, str) or len(display_name) > 256):
        raise ProtocolError("Signer display name is invalid.")

    signing_time_value = appearance.get("signingTime")
    signing_time = None
    if signing_time_value is not None:
        if not isinstance(signing_time_value, str) or len(signing_time_value) > 64:
            raise ProtocolError("Signing timestamp is invalid.")
        try:
            signing_time = datetime.fromisoformat(signing_time_value.replace("Z", "+00:00"))
        except ValueError as exc:
            raise ProtocolError("Signing timestamp is invalid.") from exc
        if signing_time.tzinfo is None or signing_time.utcoffset() is None:
            raise ProtocolError("Signing timestamp must include a timezone.")

    return SigningRequest(
        pdf_bytes=pdf_bytes,
        pfx_bytes=pfx_bytes,
        password=password,
        field_name=field_name,
        page_index=page_index,
        rect=rect,
        template=template,
        image_bytes=image_bytes,
        display_name=display_name,
        signing_time=signing_time,
    )
