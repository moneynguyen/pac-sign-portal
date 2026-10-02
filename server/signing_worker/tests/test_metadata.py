import unittest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.serialization import pkcs12
from pac_signing_worker.metadata import inspect_identity
from fixtures import TEST_PASSWORD, make_test_identity


class MetadataTests(unittest.TestCase):
    def test_public_metadata_preserves_unicode_without_exporting_private_key(self):
        pfx, _, _ = make_test_identity('Nguyễn Văn Tiền', 2001)
        result = inspect_identity(pfx, TEST_PASSWORD)
        self.assertEqual(result['commonName'], 'Nguyễn Văn Tiền')
        self.assertEqual(result['serial'], '7D1')
        self.assertEqual(result['status'], 'valid')
        self.assertTrue(result['hasPrivateKey'])
        self.assertEqual(set(result), {'ok', 'serial', 'subject', 'issuer', 'validFrom', 'validTo', 'status', 'commonName', 'hasPrivateKey'})

    def test_wrong_password_and_certificate_only_are_rejected(self):
        pfx, _, cert = make_test_identity()
        with self.assertRaises(ValueError):
            inspect_identity(pfx, b'wrong')
        certificate_only = pkcs12.serialize_key_and_certificates(b'certificate', None, cert, None, serialization.NoEncryption())
        with self.assertRaises(ValueError):
            inspect_identity(certificate_only, b'')
