"""Encryption of backup packages (plan section 15, phase A).

* A fresh 256-bit data key per copy encrypts the package with AES-256-GCM in 4 MiB chunks
  (STREAM construction: nonce = 8-byte random prefix + 4-byte counter, the last chunk flagged
  in the associated data, so truncation, reordering and appended data fail authentication).
* The data key is wrapped with the organization key: HKDF-SHA256 of the platform master key of
  that version, salted with the organization id. Master keys live only in the environment
  (``BACKUP_ENCRYPTION_KEYS="v1:<base64 32 bytes>,v2:..."``), never in the database or package.
* Keys are versioned: ``BACKUP_ACTIVE_KEY_VERSION`` encrypts new copies, older versions stay
  listed while valid copies use them.
"""
import base64
import hashlib
import os
import struct

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from django.conf import settings
from django.core.exceptions import ImproperlyConfigured

MAGIC = b"FMBK1\n"
CHUNK = 4 * 1024 * 1024
TAG = 16


class BackupKeyError(Exception):
    pass


def master_keys():
    keys = {}
    for item in str(getattr(settings, "BACKUP_ENCRYPTION_KEYS", "") or "").split(","):
        if not item.strip():
            continue
        version, _, value = item.strip().partition(":")
        try:
            raw = base64.b64decode(value, validate=True)
        except ValueError as exc:
            raise ImproperlyConfigured(f"Chave de backup {version} inválida.") from exc
        if len(raw) != 32:
            raise ImproperlyConfigured(f"A chave de backup {version} deve ter 32 bytes.")
        keys[version] = raw
    return keys


def active_version():
    version = getattr(settings, "BACKUP_ACTIVE_KEY_VERSION", "") or ""
    keys = master_keys()
    if not version or version not in keys:
        raise BackupKeyError("Chave de backup ativa não configurada.")
    return version


def organization_key(organization_id, version):
    master = master_keys().get(version)
    if master is None:
        raise BackupKeyError(f"Versão de chave {version} indisponível.")
    return HKDF(algorithm=hashes.SHA256(), length=32, salt=str(organization_id).encode(), info=b"fazenda-mais-backup-kek").derive(master)


def wrap_key(data_key, organization_id, version):
    nonce = os.urandom(12)
    aad = f"{organization_id}:{version}".encode()
    return base64.b64encode(nonce + AESGCM(organization_key(organization_id, version)).encrypt(nonce, data_key, aad)).decode()


def unwrap_key(wrapped, organization_id, version):
    raw = base64.b64decode(wrapped)
    aad = f"{organization_id}:{version}".encode()
    try:
        return AESGCM(organization_key(organization_id, version)).decrypt(raw[:12], raw[12:], aad)
    except Exception as exc:  # InvalidTag: wrong organization or key
        raise BackupKeyError("A chave não corresponde a esta organização.") from exc


def _nonce(prefix, index):
    return prefix + struct.pack(">I", index)


def encrypt_file(source, target, *, organization_id, version=None):
    """Encrypt ``source`` into ``target``; returns metadata kept with the run (never the key)."""
    version = version or active_version()
    data_key = AESGCM.generate_key(bit_length=256)
    prefix = os.urandom(8)
    cipher = AESGCM(data_key)
    header = MAGIC + prefix
    plain_hash = hashlib.sha256()
    with open(source, "rb") as reader, open(target, "wb") as writer:
        os.chmod(target, 0o600)
        writer.write(header)
        index = 0
        current = reader.read(CHUNK)
        while True:
            following = reader.read(CHUNK)
            last = not following
            plain_hash.update(current)
            writer.write(cipher.encrypt(_nonce(prefix, index), current, header + struct.pack(">I?", index, last)))
            if last:
                break
            index, current = index + 1, following
            if index >= 2**32 - 1:
                raise ValueError("Pacote grande demais.")
    return {"key_version": version, "wrapped_key": wrap_key(data_key, organization_id, version), "plaintext_sha256": plain_hash.hexdigest(), "chunk_size": CHUNK}


def decrypt_file(source, target, *, organization_id, version, wrapped_key):
    cipher = AESGCM(unwrap_key(wrapped_key, organization_id, version))
    with open(source, "rb") as reader, open(target, "wb") as writer:
        header = reader.read(len(MAGIC) + 8)
        if not header.startswith(MAGIC):
            raise BackupKeyError("Arquivo não é um backup do Fazenda Mais.")
        prefix = header[len(MAGIC):]
        index = 0
        current = reader.read(CHUNK + TAG)
        while True:
            following = reader.read(CHUNK + TAG)
            last = not following
            try:
                writer.write(cipher.decrypt(_nonce(prefix, index), current, header + struct.pack(">I?", index, last)))
            except Exception as exc:
                raise BackupKeyError("Backup corrompido ou chave incorreta.") from exc
            if last:
                return
            index, current = index + 1, following
