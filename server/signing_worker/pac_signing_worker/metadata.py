"""Read PKCS#12 in memory, returning public metadata only."""
import base64
import json
import sys
from datetime import datetime, timezone

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.serialization import pkcs12
from cryptography.x509.oid import NameOID


def inspect_identity(pfx_bytes: bytes, password: bytes) -> dict:
    key, certificate, _ = pkcs12.load_key_and_certificates(pfx_bytes, password or None)
    if key is None or certificate is None:
        raise ValueError('Missing matching signing identity')
    def public_bytes(public_key):
        return public_key.public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)
    if public_bytes(key.public_key()) != public_bytes(certificate.public_key()):
        raise ValueError('Key mismatch')
    now = datetime.now(timezone.utc)
    before, after = certificate.not_valid_before_utc, certificate.not_valid_after_utc
    common_names = certificate.subject.get_attributes_for_oid(NameOID.COMMON_NAME)
    return {
        'ok': True, 'serial': format(certificate.serial_number, 'X').zfill(2),
        'subject': certificate.subject.rfc4514_string(), 'issuer': certificate.issuer.rfc4514_string(),
        'validFrom': before.date().isoformat(), 'validTo': after.date().isoformat(),
        'status': 'not_yet_valid' if now < before else 'expired' if now > after else 'valid',
        'commonName': common_names[0].value if common_names else '', 'hasPrivateKey': True,
    }


def main():
    try:
        raw = sys.stdin.buffer.read(14 * 1024 * 1024 + 1)
        if len(raw) > 14 * 1024 * 1024:
            raise ValueError('Too large')
        value = json.loads(raw)
        password = value['password'].encode('utf8')
        pfx = base64.b64decode(value['pfxBase64'], validate=True)
        if not pfx or len(pfx) > 10 * 1024 * 1024 or len(password) > 4096:
            raise ValueError('Invalid input')
        response = inspect_identity(pfx, password)
    except Exception:
        response = {'ok': False, 'code': 'INVALID_PFX'}
    sys.stdout.write(json.dumps(response, ensure_ascii=False))


if __name__ == '__main__':
    main()
