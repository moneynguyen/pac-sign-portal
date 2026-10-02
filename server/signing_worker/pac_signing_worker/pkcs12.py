from pyhanko.sign.signers import SimpleSigner


class PfxLoadError(ValueError):
    """Raised when PKCS#12 data cannot safely produce a signing identity."""


def load_signer(pfx_bytes: bytes, password: bytes) -> SimpleSigner:
    """Build a pyHanko signer directly from PKCS#12 bytes in memory."""
    if not isinstance(pfx_bytes, bytes) or not pfx_bytes:
        raise PfxLoadError("PKCS#12 data is missing or invalid.")
    if not isinstance(password, bytes):
        raise PfxLoadError("PKCS#12 password is invalid.")

    try:
        signer = SimpleSigner.load_pkcs12_data(
            pfx_bytes,
            other_certs=(),
            passphrase=password or None,
        )
    except Exception as exc:
        raise PfxLoadError("PKCS#12 data or password is invalid.") from exc

    if signer is None or signer.signing_cert is None or signer.signing_key is None:
        raise PfxLoadError("PKCS#12 does not contain a usable signing identity.")

    return signer
