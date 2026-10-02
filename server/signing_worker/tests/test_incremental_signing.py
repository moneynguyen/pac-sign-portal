import unittest
from datetime import datetime, timezone
from PIL import Image
from io import BytesIO
import pypdfium2 as pdfium
from pyhanko.pdf_utils.incremental_writer import IncrementalPdfFileWriter
from pyhanko.pdf_utils.generic import NumberObject, StreamObject

from pyhanko.sign.validation import validate_pdf_signature
from pyhanko_certvalidator import ValidationContext

from pac_signing_worker.pkcs12 import load_signer
from pac_signing_worker.signing import SigningError, append_signature, inspect_pdf
from fixtures import TEST_PASSWORD, make_signed_pdf, make_test_identity, make_unsigned_pdf, signatures_in


def signature_png() -> bytes:
    image = Image.new("RGBA", (240, 80), (0, 0, 0, 0))
    for x in range(10, 230):
        image.putpixel((x, 40 + (x % 5)), (20, 90, 60, 255))
    stream = BytesIO()
    image.save(stream, format="PNG")
    return stream.getvalue()


class IncrementalSigningTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pfx, _, _ = make_test_identity()
        cls.signer = load_signer(cls.pfx, TEST_PASSWORD)

    def test_signature_stays_upright_on_rotated_pages(self):
        marker = Image.new('RGBA', (240, 80), (255, 0, 0, 255))
        for x in range(120, 240):
            for y in range(80):
                marker.putpixel((x, y), (0, 0, 255, 255))
        data = BytesIO()
        marker.save(data, format='PNG')
        for angle in (0, 90, 180, 270):
            with self.subTest(angle=angle):
                writer = IncrementalPdfFileWriter(BytesIO(make_unsigned_pdf()))
                page_ref, _ = writer.find_page_for_modification(0)
                page_ref.get_object()['/Rotate'] = NumberObject(angle)
                page_ref.get_object()['/Contents'] = writer.add_object(StreamObject(stream_data=b'0.8 0.9 1 rg 0 0 612 792 re f'))
                writer.mark_update(page_ref)
                output = BytesIO()
                writer.write(output)
                rect = (100, 100, 208, 244) if angle in (90, 270) else (100, 100, 244, 208)
                signed = append_signature(output.getvalue(), self.signer, 'Upright', rect, template='O3', image_bytes=data.getvalue(), display_name=None, signing_time=None)
                document = pdfium.PdfDocument(signed)
                document.init_forms()
                image = document[0].render(scale=1, draw_annots=True).to_pil().convert('RGB')
                if angle == 0:
                    self.assertEqual(image.getpixel((102, 586)), image.getpixel((10, 10)), 'Transparent signature margins must preserve the page background')
                red = [(x, y) for y in range(image.height) for x in range(image.width) if image.getpixel((x, y))[0] > 200 and image.getpixel((x, y))[1] < 60 and image.getpixel((x, y))[2] < 60]
                blue = [(x, y) for y in range(image.height) for x in range(image.width) if image.getpixel((x, y))[2] > 200 and image.getpixel((x, y))[0] < 60 and image.getpixel((x, y))[1] < 60]
                self.assertTrue(red and blue)
                self.assertLess(sum(x for x, _ in red) / len(red), sum(x for x, _ in blue) / len(blue), 'Red left / blue right must survive page rotation')
                self.assertGreater(max(x for x, _ in red + blue) - min(x for x, _ in red + blue), 2 * (max(y for _, y in red + blue) - min(y for _, y in red + blue)))
                document.close()

    def test_opaque_white_source_does_not_cover_colored_pdf_background(self):
        source = Image.new('RGB', (400, 300), 'white')
        for x in range(100, 300):
            for y in range(130, 170):
                source.putpixel((x, y), (20, 80, 150))
        data = BytesIO()
        source.save(data, format='PNG')
        writer = IncrementalPdfFileWriter(BytesIO(make_unsigned_pdf()))
        page_ref, _ = writer.find_page_for_modification(0)
        page_ref.get_object()['/Contents'] = writer.add_object(StreamObject(stream_data=b'0.8 0.9 1 rg 0 0 612 792 re f'))
        writer.mark_update(page_ref)
        output = BytesIO()
        writer.write(output)
        signed = append_signature(output.getvalue(), self.signer, 'TransparentWhiteSource', (100, 100, 244, 208), template='O3', image_bytes=data.getvalue(), display_name=None, signing_time=None)
        document = pdfium.PdfDocument(signed)
        document.init_forms()
        image = document[0].render(scale=2, draw_annots=True).to_pil().convert('RGB')
        # This point is inside the old image's opaque white rectangle, not its outer margin.
        self.assertEqual(image.getpixel((250, 1218)), image.getpixel((20, 20)))
        document.close()
        signature = signatures_in(signed)[0]
        status = validate_pdf_signature(signature, ValidationContext(trust_roots=[], allow_fetching=False))
        self.assertTrue(status.intact and status.valid)

    def test_appends_independent_second_signature_and_preserves_first_integrity(self):
        first_revision = make_signed_pdf(make_unsigned_pdf(), self.pfx)
        original_signatures = signatures_in(first_revision)
        original_range = tuple(original_signatures[0].byte_range)

        signed_again = append_signature(
            first_revision,
            self.signer,
            field_name="Signature_2",
            rect=(100, 100, 300, 250),
            page_index=0,
            template="O2",
            image_bytes=signature_png(),
            display_name="Nguyễn Minh Ánh",
            signing_time=datetime(2026, 10, 1, 8, 15, tzinfo=timezone.utc),
        )

        signatures = signatures_in(signed_again)
        self.assertEqual(len(signatures), 2)
        self.assertEqual(tuple(signatures[0].byte_range), original_range)
        validation_context = ValidationContext(trust_roots=[], allow_fetching=False)
        self.assertTrue(validate_pdf_signature(signatures[0], validation_context).intact)
        self.assertTrue(validate_pdf_signature(signatures[1], validation_context).intact)
        self.assertEqual(signatures[0].field_name, "Signature_1")
        self.assertEqual(signatures[1].field_name, "Signature_2")
        self.assertEqual(inspect_pdf(signed_again).signature_count, 2)

    def test_refuses_tampered_preexisting_signature(self):
        signed = bytearray(make_signed_pdf(make_unsigned_pdf(), self.pfx))
        signed[7] = ord("6")

        with self.assertRaises(SigningError) as caught:
            append_signature(
                bytes(signed), self.signer, "Signature_2", (100, 100, 300, 250), 0,
                template="O3", image_bytes=signature_png(), display_name=None, signing_time=None,
            )

        self.assertEqual(caught.exception.code, "INVALID_SIGNATURE")

    def test_refuses_certification_that_prohibits_changes(self):
        certified = make_signed_pdf(make_unsigned_pdf(), self.pfx, certify=True)

        with self.assertRaises(SigningError) as caught:
            append_signature(
                certified, self.signer, "Signature_2", (100, 100, 300, 250), 0,
                template="O3", image_bytes=signature_png(), display_name=None, signing_time=None,
            )

        self.assertEqual(caught.exception.code, "MODIFICATION_FORBIDDEN")

    def test_refuses_fieldmdp_that_locks_every_form_field(self):
        locked = make_signed_pdf(make_unsigned_pdf(), self.pfx, lock_all_fields=True)

        with self.assertRaises(SigningError) as caught:
            append_signature(
                locked, self.signer, "Signature_2", (100, 100, 300, 250), 0,
                template="O3", image_bytes=signature_png(), display_name=None, signing_time=None,
            )

        self.assertEqual(caught.exception.code, "MODIFICATION_FORBIDDEN")

    def test_rejects_invalid_rectangle_or_page_before_modifying_pdf(self):
        unsigned = make_unsigned_pdf()
        for rect, page_index in [((10, 10, 10, 40), 0), ((500, 700, 700, 800), 0), ((1, 1, 100, 75), 2)]:
            with self.subTest(rect=rect, page_index=page_index):
                with self.assertRaises(SigningError):
                    append_signature(
                        unsigned, self.signer, "Signature_1", rect, page_index,
                        template="O3", image_bytes=signature_png(), display_name=None, signing_time=None,
                    )


if __name__ == "__main__":
    unittest.main()
