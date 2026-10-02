import math
from io import BytesIO
from datetime import datetime, timezone

from pyhanko.pdf_utils.images import PdfImage
from pyhanko.pdf_utils.incremental_writer import IncrementalPdfFileWriter
from pyhanko.pdf_utils.reader import PdfFileReader
from pyhanko.sign import signers
from pyhanko.sign.fields import SigFieldSpec
from pyhanko.sign.signers import SimpleSigner
from pyhanko.stamp import TextStampStyle

from .appearance import AppearanceError, render_signature_appearance
from .errors import SigningError
from .validation import PdfInspection, inspect_pdf


def append_signature(
    pdf_bytes: bytes,
    signer: SimpleSigner,
    field_name: str,
    rect: tuple[float, float, float, float],
    page_index: int = 0,
    *,
    template: str,
    image_bytes: bytes,
    display_name: str | None,
    signing_time: datetime | None,
) -> bytes:
    before: PdfInspection = inspect_pdf(pdf_bytes, for_signing=True, new_field_name=field_name)
    if not isinstance(field_name, str) or not field_name or len(field_name) > 127:
        raise SigningError("SIGNING_FAILED", "Signature field name is invalid.")
    if len(rect) != 4 or any(not math.isfinite(value) for value in rect):
        raise SigningError("SIGNING_FAILED", "Signature rectangle is invalid.")
    x1, y1, x2, y2 = rect
    if x2 <= x1 or y2 <= y1:
        raise SigningError("SIGNING_FAILED", "Signature rectangle is invalid.")

    try:
        reader = PdfFileReader(BytesIO(pdf_bytes), strict=True)
        page_count = int(reader.root["/Pages"]["/Count"])
        if not isinstance(page_index, int) or isinstance(page_index, bool) or page_index < 0 or page_index >= page_count:
            raise SigningError("SIGNING_FAILED", "Signature page is outside the document.")
        if page_count > 100:
            raise SigningError("UNSUPPORTED_PDF", "PDF exceeds the page limit.")

        writer = IncrementalPdfFileWriter(BytesIO(pdf_bytes), strict=True)
        page_ref, _ = writer.find_page_for_modification(page_index)
        page = page_ref.get_object()
        ancestor = page
        crop_box = None
        for _ in range(101):
            crop_box = ancestor.get("/CropBox") or ancestor.get("/MediaBox")
            if crop_box is not None:
                break
            parent = ancestor.get("/Parent")
            if parent is None:
                break
            ancestor = parent.get_object()
        if crop_box is None:
            raise SigningError("UNSUPPORTED_PDF", "PDF page dimensions could not be determined.")
        if x1 < float(crop_box[0]) or y1 < float(crop_box[1]) or x2 > float(crop_box[2]) or y2 > float(crop_box[3]):
            raise SigningError("SIGNING_FAILED", "Signature rectangle is outside the page.")
        ancestor = page
        rotation = 0
        for _ in range(101):
            if '/Rotate' in ancestor:
                rotation = int(ancestor['/Rotate']) % 360
                break
            parent = ancestor.get('/Parent')
            if parent is None:
                break
            ancestor = parent.get_object()
        if rotation not in (0, 90, 180, 270):
            raise SigningError('UNSUPPORTED_PDF', 'Page rotation is not supported.')
        display_width, display_height = (y2 - y1, x2 - x1) if rotation in (90, 270) else (x2 - x1, y2 - y1)
        appearance_image = render_signature_appearance(
            image_bytes=image_bytes,
            template=template,
            display_name=display_name,
            signed_at=signing_time or datetime.now(timezone.utc),
            width_points=display_width,
            height_points=display_height,
        )
        if rotation:
            # /Rotate turns page contents clockwise; pre-rotate pixels counterclockwise.
            appearance_image = appearance_image.rotate(rotation, expand=True)
        stamp_style = TextStampStyle(
            background=PdfImage(appearance_image),
            background_opacity=1.0,
            stamp_text="",
            border_width=0,
        )
        pdf_signer = signers.PdfSigner(
            signers.PdfSignatureMetadata(field_name=field_name, md_algorithm="sha256"),
            signer,
            stamp_style=stamp_style,
            new_field_spec=SigFieldSpec(field_name, on_page=page_index, box=tuple(float(value) for value in rect)),
        )
        output = pdf_signer.sign_pdf(writer)
        signed = output.getvalue()
    except AppearanceError as exc:
        raise SigningError("SIGNING_FAILED", "Signature appearance could not be generated.") from exc
    except SigningError:
        raise
    except Exception as exc:
        raise SigningError("SIGNING_FAILED", "PDF signing failed.") from exc

    after = inspect_pdf(signed, for_signing=False)
    if after.signature_count != before.signature_count + 1:
        raise SigningError("SIGNING_FAILED", "PDF signature count did not increase by one.")
    if not all(signature.integrity_valid for signature in after.signatures):
        raise SigningError("SIGNING_FAILED", "PDF signature verification failed after signing.")
    if tuple(sig.field_name for sig in after.signatures[:-1]) != tuple(sig.field_name for sig in before.signatures):
        raise SigningError("SIGNING_FAILED", "PDF signature history changed unexpectedly.")
    return signed
