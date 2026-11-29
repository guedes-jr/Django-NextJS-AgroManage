"""Google Drive as the first storage destination (backups, plan section 15).

A service account with access only to one dedicated folder (a shared drive is recommended, so
copies do not use a personal quota). Uploads use the resumable protocol in 8 MiB chunks; an
interrupted upload resumes from the byte the server confirmed. Reference:
https://developers.google.com/workspace/drive/api/guides/manage-uploads
"""
import hashlib
import json
import os

from ..contracts.storage import StorageObject, StorageProvider
from ..fields import Field
from ..registry import register
from ..results import ConfigurationError, DefinitiveFailure, HealthResult, RateLimited, UncertainOutcome

SCOPES = ("https://www.googleapis.com/auth/drive.file",)
API = "https://www.googleapis.com/drive/v3"
UPLOAD = "https://www.googleapis.com/upload/drive/v3/files"
CHUNK = 8 * 1024 * 1024  # multiple of 256 KiB, as the protocol requires
TIMEOUT = 60


def md5_file(path):
    digest = hashlib.md5(usedforsecurity=False)
    with open(path, "rb") as reader:
        for block in iter(lambda: reader.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def _raise_for(response, action):
    status = response.status_code
    if status < 400:
        return
    if status == 429 or status == 403 and "rateLimitExceeded" in response.text:
        raise RateLimited(f"Limite do Google Drive ao {action}.", retry_after=int(response.headers.get("Retry-After", "60") or 60))
    if status == 403 and "storageQuotaExceeded" in response.text:
        raise DefinitiveFailure("Cota do Google Drive insuficiente.", reason="quota_exceeded")
    if 400 <= status < 500:
        raise DefinitiveFailure(f"Google Drive recusou ao {action} (HTTP {status}).", reason=f"http_{status}")
    raise UncertainOutcome(f"Google Drive indisponível ao {action} (HTTP {status}).", reason=f"http_{status}")


@register
class GoogleDriveProvider(StorageProvider):
    code = "google_drive"
    display_name = "Google Drive"
    fields = (
        Field("service_account_json", "Chave JSON da conta de serviço", kind="secret",
              help="Conta de serviço dedicada aos backups, com acesso só à pasta abaixo."),
        Field("folder_id", "ID da pasta de destino", help="Pasta (de preferência em um drive compartilhado) com acesso restrito à equipe da plataforma."),
    )
    links = (
        ("Contas de serviço (Google Cloud)", "https://console.cloud.google.com/iam-admin/serviceaccounts"),
        ("Ativar a API do Google Drive", "https://console.cloud.google.com/apis/library/drive.googleapis.com"),
        ("Guia de uploads retomáveis", "https://developers.google.com/workspace/drive/api/guides/manage-uploads"),
    )
    session_factory = None  # tests inject a fake authorized session

    def session(self):
        if self.session_factory is not None:
            return self.session_factory()
        self.validate_configuration()
        try:
            from google.auth.transport.requests import AuthorizedSession
            from google.oauth2 import service_account

            info = json.loads(str(self.value("service_account_json")))
            credentials = service_account.Credentials.from_service_account_info(info, scopes=SCOPES)
        except (ValueError, KeyError) as exc:
            raise ConfigurationError("Chave JSON da conta de serviço inválida.") from exc
        return AuthorizedSession(credentials)

    @property
    def folder(self):
        return str(self.value("folder_id"))

    def test_connection(self):
        self.validate_configuration()
        response = self.session().get(f"{API}/files/{self.folder}", params={"fields": "id,name,capabilities/canAddChildren", "supportsAllDrives": "true"}, timeout=TIMEOUT)
        if response.status_code == 404:
            return HealthResult(False, "Pasta não encontrada ou sem acesso para a conta de serviço.")
        _raise_for(response, "consultar a pasta")
        data = response.json()
        if not (data.get("capabilities") or {}).get("canAddChildren", False):
            return HealthResult(False, "A conta de serviço não pode gravar na pasta.")
        return HealthResult(True, f"Pasta {data.get('name', '')} acessível.")

    def start_upload(self, *, name, size, folder=""):
        """Opens a resumable session; the returned URI is saved to resume after a failure."""
        metadata = {"name": name, "parents": [folder or self.folder], "mimeType": "application/octet-stream"}
        response = self.session().post(UPLOAD, params={"uploadType": "resumable", "supportsAllDrives": "true", "fields": "id,name,size,md5Checksum"},
                                       data=json.dumps(metadata), headers={"Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Length": str(size)}, timeout=TIMEOUT)
        _raise_for(response, "iniciar o envio")
        location = response.headers.get("Location")
        if not location:
            raise UncertainOutcome("O Google Drive não devolveu a sessão de envio.", reason="no_session")
        return location

    def _confirmed(self, session, uri, size):
        """Bytes the server already holds for an interrupted session, or the finished file."""
        response = session.put(uri, headers={"Content-Range": f"bytes */{size}", "Content-Length": "0"}, timeout=TIMEOUT)
        if response.status_code in (200, 201):
            return size, response.json()
        if response.status_code == 308:
            confirmed = response.headers.get("Range", "")
            return (int(confirmed.rsplit("-", 1)[1]) + 1 if confirmed else 0), None
        if response.status_code == 404:
            return None, None  # expired session: start again
        _raise_for(response, "retomar o envio")
        return 0, None

    def upload(self, path, *, name, folder="", session_uri="", on_session=None):
        size = os.path.getsize(path)
        session = self.session()
        offset, finished = (0, None)
        if session_uri:
            offset, finished = self._confirmed(session, session_uri, size)
            if offset is None:
                session_uri, offset = "", 0
        if not session_uri:
            session_uri = self.start_upload(name=name, size=size, folder=folder)
            if on_session:
                on_session(session_uri)
        with open(path, "rb") as reader:
            while finished is None:
                reader.seek(offset)
                chunk = reader.read(CHUNK)
                end = offset + len(chunk) - 1
                headers = {"Content-Length": str(len(chunk)), "Content-Range": f"bytes {offset}-{end}/{size}" if chunk else f"bytes */{size}"}
                response = session.put(session_uri, data=chunk, headers=headers, timeout=TIMEOUT)
                if response.status_code in (200, 201):
                    finished = response.json()
                elif response.status_code == 308:
                    confirmed = response.headers.get("Range", "")
                    offset = int(confirmed.rsplit("-", 1)[1]) + 1 if confirmed else 0
                else:
                    _raise_for(response, "enviar o arquivo")
        return StorageObject(remote_id=finished["id"], name=finished.get("name", name), size=int(finished.get("size") or size), checksum=finished.get("md5Checksum", ""))

    def stat(self, remote_id):
        response = self.session().get(f"{API}/files/{remote_id}", params={"fields": "id,name,size,md5Checksum,trashed", "supportsAllDrives": "true"}, timeout=TIMEOUT)
        _raise_for(response, "consultar o arquivo")
        data = response.json()
        return StorageObject(remote_id=data["id"], name=data.get("name", ""), size=int(data.get("size") or 0), checksum=data.get("md5Checksum", ""))

    def download(self, remote_id, destination):
        response = self.session().get(f"{API}/files/{remote_id}", params={"alt": "media", "supportsAllDrives": "true"}, stream=True, timeout=TIMEOUT)
        _raise_for(response, "baixar o arquivo")
        with open(destination, "wb") as writer:
            os.chmod(destination, 0o600)
            for block in response.iter_content(1024 * 1024):
                writer.write(block)

    def delete(self, remote_id):
        response = self.session().delete(f"{API}/files/{remote_id}", params={"supportsAllDrives": "true"}, timeout=TIMEOUT)
        if response.status_code == 404:
            return
        _raise_for(response, "excluir o arquivo")

    def list(self, folder=""):
        response = self.session().get(f"{API}/files", params={"q": f"'{folder or self.folder}' in parents and trashed = false", "fields": "files(id,name,size,md5Checksum)",
                                                              "supportsAllDrives": "true", "includeItemsFromAllDrives": "true", "pageSize": 1000}, timeout=TIMEOUT)
        _raise_for(response, "listar a pasta")
        return [StorageObject(remote_id=row["id"], name=row.get("name", ""), size=int(row.get("size") or 0), checksum=row.get("md5Checksum", "")) for row in response.json().get("files", [])]

    def quota(self):
        response = self.session().get(f"{API}/about", params={"fields": "storageQuota"}, timeout=TIMEOUT)
        _raise_for(response, "consultar a cota")
        quota = response.json().get("storageQuota") or {}
        return {key: int(quota[key]) for key in ("limit", "usage") if quota.get(key)}
