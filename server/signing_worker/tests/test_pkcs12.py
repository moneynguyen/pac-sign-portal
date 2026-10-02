import datetime
import unittest

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.hazmat.primitives.serialization import pkcs12
from cryptography.x509.oid import NameOID

from pac_signing_worker.pkcs12 import PfxLoadError, load_signer


def make_identity(common_name: str, serial: int):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    subject = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, common_name)])
    now = datetime.datetime.now(datetime.timezone.utc)
    cert = (
        x509.CertificateBuilder()
        .subject_name(subject)
        .issuer_name(subject)
        .public_key(key.public_key())
        .serial_number(serial)
        .not_valid_before(now - datetime.timedelta(minutes=1))
        .not_valid_after(now + datetime.timedelta(days=1))
        .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
        .sign(key, hashes.SHA256())
    )
    return key, cert


def make_pfx(key, cert, password: bytes = b"pfx-test-password") -> bytes:
    return pkcs12.serialize_key_and_certificates(
        b"test-signer",
        key,
        cert,
        None,
        serialization.BestAvailableEncryption(password),
    )


def make_certificate_only_pfx(cert) -> bytes:
    return pkcs12.serialize_key_and_certificates(
        b"cert-only", None, cert, None, serialization.NoEncryption()
    )


class Pkcs12LoaderTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.key, cls.cert = make_identity("PAC Sign Test", 1001)

    def test_loads_private_key_and_leaf_certificate_from_pfx_bytes(self):
        signer = load_signer(make_pfx(self.key, self.cert), b"pfx-test-password")

        loaded_public_key = signer.signing_cert.public_key.dump()
        expected_public_key = self.key.public_key().public_bytes(
            serialization.Encoding.DER,
            serialization.PublicFormat.SubjectPublicKeyInfo,
        )
        loaded_private_key = serialization.load_der_private_key(
            signer.signing_key.dump(), password=None
        )
        self.assertEqual(signer.signing_cert.serial_number, 1001)
        self.assertEqual(loaded_public_key, expected_public_key)
        self.assertEqual(
            loaded_private_key.public_key().public_bytes(
                serialization.Encoding.DER,
                serialization.PublicFormat.SubjectPublicKeyInfo,
            ),
            expected_public_key,
        )
        self.assertIsNotNone(signer.signing_key)

    def test_wrong_password_is_rejected_without_returning_a_signer(self):
        with self.assertRaises(PfxLoadError):
            load_signer(make_pfx(self.key, self.cert), b"wrong-password")

    def test_certificate_only_pfx_is_rejected_as_non_signing_identity(self):
        certificate_only = make_certificate_only_pfx(self.cert)
        with self.assertRaises(PfxLoadError):
            load_signer(certificate_only, b"")


if __name__ == "__main__":
    unittest.main()
