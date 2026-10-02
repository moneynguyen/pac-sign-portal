import base64
import json
import unittest

from pac_signing_worker.protocol import ProtocolError, parse_request


def valid_payload() -> bytes:
    return json.dumps(
        {
            "version": 1,
            "operation": "sign",
            "pdfBase64": base64.b64encode(b"%PDF-1.7 sample").decode("ascii"),
            "pfxBase64": base64.b64encode(b"pfx-data").decode("ascii"),
            "password": "secret",
            "fieldName": "Signature_1",
            "pageIndex": 0,
            "rect": [10, 20, 110, 95],
            "appearance": {"template": "O3", "imageBase64": base64.b64encode(b"png").decode("ascii")},
        }
    ).encode("utf-8")


class WorkerProtocolTests(unittest.TestCase):
    def test_decodes_valid_bounded_sign_request(self):
        request = parse_request(valid_payload())

        self.assertEqual(request.pdf_bytes, b"%PDF-1.7 sample")
        self.assertEqual(request.pfx_bytes, b"pfx-data")
        self.assertEqual(request.password, b"secret")
        self.assertEqual(request.page_index, 0)
        self.assertEqual(request.rect, (10.0, 20.0, 110.0, 95.0))
        self.assertEqual(request.template, "O3")

    def test_rejects_invalid_base64_and_nonfinite_or_inverted_rectangles(self):
        payload = json.loads(valid_payload())
        payload["pdfBase64"] = "%%%"
        with self.assertRaises(ProtocolError):
            parse_request(json.dumps(payload).encode())

        payload = json.loads(valid_payload())
        payload["rect"] = [10, 20, float("nan"), 15]
        with self.assertRaises(ProtocolError):
            parse_request(json.dumps(payload).encode())

        payload = json.loads(valid_payload())
        payload["pageIndex"] = -1
        with self.assertRaises(ProtocolError):
            parse_request(json.dumps(payload).encode())

    def test_rejects_unknown_template_and_missing_o2_name(self):
        payload = json.loads(valid_payload())
        payload["appearance"]["template"] = "O4"
        with self.assertRaises(ProtocolError):
            parse_request(json.dumps(payload).encode())

    def test_rejects_timestamp_without_timezone(self):
        payload = json.loads(valid_payload())
        payload["appearance"]["signingTime"] = "2026-10-01T08:30:00"
        with self.assertRaises(ProtocolError):
            parse_request(json.dumps(payload).encode())

        payload = json.loads(valid_payload())
        payload["appearance"] = {
            "template": "O2",
            "imageBase64": base64.b64encode(b"png").decode("ascii"),
        }
        with self.assertRaises(ProtocolError):
            parse_request(json.dumps(payload).encode())

    def test_rejects_oversized_request(self):
        with self.assertRaises(ProtocolError):
            parse_request(b" " * (40 * 1024 * 1024 + 1))


if __name__ == "__main__":
    unittest.main()
