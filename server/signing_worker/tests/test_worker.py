import base64
import io
import json
import unittest
from PIL import Image

from pac_signing_worker.worker import handle_request
from fixtures import TEST_PASSWORD, make_signed_pdf, make_test_identity, make_unsigned_pdf, signatures_in


def signature_png() -> bytes:
    image = Image.new("RGBA", (120, 40), (0, 0, 0, 0))
    for x in range(5, 115):
        image.putpixel((x, 20), (20, 90, 60, 255))
    output = io.BytesIO()
    image.save(output, format="PNG")
    return output.getvalue()


def request_for(pdf_bytes: bytes, pfx: bytes, field_name: str) -> bytes:
    return json.dumps(
        {
            "version": 1,
            "operation": "sign",
            "pdfBase64": base64.b64encode(pdf_bytes).decode("ascii"),
            "pfxBase64": base64.b64encode(pfx).decode("ascii"),
            "password": TEST_PASSWORD.decode("ascii"),
            "fieldName": field_name,
            "pageIndex": 0,
            "rect": [100, 100, 300, 250],
            "appearance": {
                "template": "O3",
                "imageBase64": base64.b64encode(signature_png()).decode("ascii"),
            },
        }
    ).encode("utf-8")


class WorkerEndToEndTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pfx, _, _ = make_test_identity()

    def test_worker_adds_two_independent_signatures_in_memory(self):
        first = handle_request(request_for(make_unsigned_pdf(), self.pfx, "Signature_1"))
        self.assertTrue(first["ok"])
        self.assertEqual(first["signatureCount"], 1)
        first_pdf = base64.b64decode(first["signedPdfBase64"], validate=True)

        second = handle_request(request_for(first_pdf, self.pfx, "Signature_2"))
        self.assertTrue(second["ok"])
        self.assertEqual(second["signatureCount"], 2)
        second_pdf = base64.b64decode(second["signedPdfBase64"], validate=True)
        signatures = signatures_in(second_pdf)
        self.assertEqual([signature.field_name for signature in signatures], ["Signature_1", "Signature_2"])

    def test_invalid_signature_request_returns_safe_failure_without_pdf(self):
        broken = bytearray(make_signed_pdf(make_unsigned_pdf(), self.pfx))
        broken[7] = ord("6")
        signed = handle_request(request_for(bytes(broken), self.pfx, "Signature_1"))

        self.assertFalse(signed["ok"])
        self.assertEqual(signed["code"], "INVALID_SIGNATURE")
        self.assertNotIn("signedPdfBase64", signed)


if __name__ == "__main__":
    unittest.main()
