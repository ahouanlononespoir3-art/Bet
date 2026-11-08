from abc import ABC, abstractmethod

from backend.schemas import NormalizedEvent


class SportsDataProvider(ABC):
    name: str

    @abstractmethod
    def is_configured(self) -> bool:
        raise NotImplementedError

    @abstractmethod
    def supported_sports(self) -> list[str]:
        raise NotImplementedError

    @abstractmethod
    async def fetch_events(self, sport: str) -> list[NormalizedEvent]:
        """Return normalized events; never fabricate missing source fields."""
        raise NotImplementedError
