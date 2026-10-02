from dataclasses import dataclass
from io import BytesIO
import logging

from pyhanko.pdf_utils.reader import PdfFileReader
from pyhanko.sign.fields import FieldMDPAction, MDPPerm
from pyhanko.sign.validation import validate_pdf_signature
from pyhanko.sign.validation.status import SignatureCoverageLevel
from pyhanko_certvalidator import ValidationContext

from .errors import SigningError

logging.getLogger("pyhanko.sign.validation.generic_cms").setLevel(logging.CRITICAL)
logging.getLogger("pyhanko_certvalidator").setLevel(logging.CRITICAL)


@dataclass(frozen=True)
class SignatureInspection:
    field_name: str
    integrity_valid: bool
    trusted: bool
    coverage: str
    modification_level: str | None
    modification_allowed: bool


@dataclass(frozen=True)
class PdfInspection:
    signature_count: int
    signatures: tuple[SignatureInspection, ...]


def _read_pdf(pdf_bytes: bytes) -> PdfFileReader:
    if not isinstance(pdf_bytes, bytes) or not pdf_bytes.startswith(b"%PDF-"):
        raise SigningError("INVALID_PDF", "PDF header is invalid.")
    try:
        reader = PdfFileReader(BytesIO(pdf_bytes), strict=True)
        if reader.encrypted:
            raise SigningError("UNSUPPORTED_PDF", "Encrypted PDFs are not supported.")
        return reader
    except SigningError:
        raise
    except Exception as exc:
        raise SigningError("INVALID_PDF", "PDF structure is invalid or unsupported.") from exc


def inspect_pdf(
    pdf_bytes: bytes,
    *,
    for_signing: bool = True,
    new_field_name: str | None = None,
) -> PdfInspection:
    reader = _read_pdf(pdf_bytes)
    signatures = tuple(reader.embedded_signatures)
    records: list[SignatureInspection] = []

    for embedded in signatures:
        try:
            status = validate_pdf_signature(
                embedded,
                signer_validation_context=ValidationContext(trust_roots=[], allow_fetching=False),
            )
        except Exception as exc:
            raise SigningError("INVALID_SIGNATURE", "An existing PDF signature could not be validated.") from exc

        coverage = status.coverage
        covered_revision = coverage in {
            SignatureCoverageLevel.ENTIRE_FILE,
            SignatureCoverageLevel.ENTIRE_REVISION,
        }
        if not status.intact or not status.valid or not covered_revision:
            raise SigningError("INVALID_SIGNATURE", "An existing PDF signature is damaged or has invalid coverage.")

        modification_allowed = status.docmdp_ok is not False
        if embedded.docmdp_level == MDPPerm.NO_CHANGES:
            modification_allowed = False
        field_lock = embedded.fieldmdp
        if field_lock is not None and for_signing:
            locked_names = set(field_lock.fields or ())
            if field_lock.action == FieldMDPAction.ALL:
                modification_allowed = False
            elif field_lock.action == FieldMDPAction.INCLUDE and new_field_name in locked_names:
                modification_allowed = False
            elif field_lock.action == FieldMDPAction.EXCLUDE and new_field_name not in locked_names:
                modification_allowed = False
        diff_result = status.diff_result
        if diff_result is not None and diff_result.__class__.__name__ == "SuspiciousModification":
            modification_allowed = False

        records.append(
            SignatureInspection(
                field_name=str(embedded.field_name),
                integrity_valid=bool(status.intact),
                trusted=bool(status.trusted),
                coverage=str(coverage),
                modification_level=(
                    str(getattr(diff_result, "modification_level", "suspicious"))
                    if diff_result is not None
                    else None
                ),
                modification_allowed=modification_allowed,
            )
        )
        if for_signing and not modification_allowed:
            raise SigningError("MODIFICATION_FORBIDDEN", "An existing signature forbids adding this signature field.")

    return PdfInspection(signature_count=len(signatures), signatures=tuple(records))
