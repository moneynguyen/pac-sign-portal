"""Synthetic test identities only; no production files or credentials."""
import base64
import json
import sys
from datetime import datetime, timedelta, timezone
from io import BytesIO

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.hazmat.primitives.serialization import pkcs12
from cryptography.x509.oid import NameOID


def identity(name, serial, expired=False):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    subject = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, name)])
    now = datetime.now(timezone.utc)
    before = now - timedelta(days=365) if expired else now - timedelta(minutes=1)
    after = now - timedelta(days=1) if expired else now + timedelta(days=1)
    cert = (x509.CertificateBuilder().subject_name(subject).issuer_name(subject)
            .public_key(key.public_key()).serial_number(int(serial, 16))
            .not_valid_before(before).not_valid_after(after)
            .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
            .add_extension(x509.KeyUsage(True, False, False, False, False, False, False, False, False), critical=True)
            .sign(key, hashes.SHA256()))
    return key, cert


value = json.load(sys.stdin)
if value['operation'] == 'make':
    key, cert = identity(value['commonName'], value['serial'], value.get('expired', False))
    pfx = pkcs12.serialize_key_and_certificates(b'test', key, cert, None,
        serialization.BestAvailableEncryption(value['password'].encode()))
    output = {'pfxBase64': base64.b64encode(pfx).decode()}
elif value['operation'] == 'mismatch':
    from asn1crypto import pkcs12 as asn_pkcs12, keys, x509 as asn_x509
    key, _ = identity('Wrong Key', '01')
    _, cert = identity('Nguyen Van Tien', '02')
    bags = asn_pkcs12.SafeContents([
        asn_pkcs12.SafeBag({'bag_id': 'key_bag', 'bag_value': keys.PrivateKeyInfo.load(key.private_bytes(
            serialization.Encoding.DER, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))}),
        asn_pkcs12.SafeBag({'bag_id': 'cert_bag', 'bag_value': asn_pkcs12.CertBag({
            'cert_id': 'x509', 'cert_value': asn_x509.Certificate.load(cert.public_bytes(serialization.Encoding.DER))})}),
    ])
    authenticated = asn_pkcs12.AuthenticatedSafe([{'content_type': 'data', 'content': bags.dump()}])
    pfx = asn_pkcs12.Pfx({'version': 'v3', 'auth_safe': {'content_type': 'data', 'content': authenticated.dump()}}).dump()
    output = {'pfxBase64': base64.b64encode(pfx).decode()}
elif value['operation'] == 'validate':
    from pyhanko.pdf_utils.reader import PdfFileReader
    from pyhanko.sign.validation import validate_pdf_signature
    from pyhanko_certvalidator import ValidationContext
    reader = PdfFileReader(BytesIO(base64.b64decode(value['pdfBase64'])))
    matches = [s for s in reader.embedded_signatures if s.signer_cert.serial_number == int(value['serial'], 16)]
    if not matches:
        raise ValueError('Signing certificate missing')
    status = validate_pdf_signature(matches[0], signer_validation_context=ValidationContext(
        trust_roots=[matches[0].signer_cert], allow_fetching=False))
    output = {'valid': bool(status.intact and status.valid)}
else:
    raise ValueError('Unknown fixture operation')
print(json.dumps(output))
