"""Run the football history import: python -m backend.import_football."""
import asyncio

from backend.database import SessionLocal, init_db
from backend.services.import_service import import_football_history


async def main() -> None:
    init_db()
    with SessionLocal() as db:
        result = await import_football_history(db)
    print("Import terminé")
    for key, value in result.items():
        print(f"{key}: {value}")


if __name__ == "__main__":
    asyncio.run(main())
