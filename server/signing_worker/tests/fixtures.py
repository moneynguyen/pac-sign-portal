import datetime
from io import BytesIO

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.hazmat.primitives.serialization import pkcs12
from cryptography.x509.oid import NameOID
from pyhanko.pdf_utils.generic import ArrayObject, DictionaryObject, NumberObject
from pyhanko.pdf_utils.reader import PdfFileReader
from pyhanko.pdf_utils.writer import PageObject, PdfFileWriter
from pyhanko.sign import signers
from pyhanko.sign.fields import FieldMDPAction, FieldMDPSpec, MDPPerm, SigFieldSpec

TEST_PASSWORD = b"synthetic-fixture-password"


def make_test_identity(common_name: str = "Test Signer", serial: int = 2001):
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
    pfx = pkcs12.serialize_key_and_certificates(
        common_name.encode(),
        key,
        cert,
        None,
        serialization.BestAvailableEncryption(TEST_PASSWORD),
    )
    return pfx, key, cert


def make_unsigned_pdf() -> bytes:
    writer = PdfFileWriter()
    page = PageObject(
        contents=ArrayObject(),
        media_box=ArrayObject(map(NumberObject, [0, 0, 612, 792])),
        resources=DictionaryObject(),
    )
    writer.insert_page(page)
    result = BytesIO()
    writer.write(result)
    return result.getvalue()


def make_signed_pdf(
    pdf_bytes: bytes,
    pfx: bytes,
    field_name: str = "Signature_1",
    certify: bool = False,
    lock_all_fields: bool = False,
) -> bytes:
    signer = signers.SimpleSigner.load_pkcs12_data(
        pfx, other_certs=(), passphrase=TEST_PASSWORD
    )
    from pyhanko.pdf_utils.incremental_writer import IncrementalPdfFileWriter

    incremental_writer = IncrementalPdfFileWriter(BytesIO(pdf_bytes))
    metadata = signers.PdfSignatureMetadata(
        field_name=field_name,
        certify=certify,
        docmdp_permissions=MDPPerm.NO_CHANGES,
    )
    output = signers.sign_pdf(
        incremental_writer,
        metadata,
        signer=signer,
        new_field_spec=SigFieldSpec(
            field_name,
            box=(100, 100, 300, 250),
            field_mdp_spec=FieldMDPSpec(FieldMDPAction.ALL) if lock_all_fields else None,
        ),
    )
    return output.getvalue()


def signatures_in(pdf_bytes: bytes):
    reader = PdfFileReader(BytesIO(pdf_bytes))
    return reader.embedded_signatures
