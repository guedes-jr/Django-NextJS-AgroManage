"""Storage and backup destinations: Google Drive first."""
from abc import abstractmethod
from dataclasses import dataclass

from ..base import Provider


@dataclass(frozen=True)
class StorageObject:
    remote_id: str
    name: str
    size: int
    checksum: str = ""


class StorageProvider(Provider):
    purpose = "storage"
    channel = "storage"

    @abstractmethod
    def upload(self, path, *, name: str, folder: str = "") -> StorageObject:
        """Resumable upload; return the remote identifier."""

    @abstractmethod
    def download(self, remote_id: str, destination) -> None: ...

    @abstractmethod
    def delete(self, remote_id: str) -> None: ...

    @abstractmethod
    def list(self, folder: str = "") -> list[StorageObject]: ...

    def quota(self) -> dict:
        return {}
