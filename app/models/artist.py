from typing import List, Optional
from datetime import datetime
from sqlalchemy import String, DateTime, func, Index
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.extensions import db
from app.models.association import song_artists


class Artist(db.Model):
    __tablename__ = "artists"
    # 索引名稱與既有資料庫一致（資料表結構以 ORM 模型為唯一來源，見 app/schema.py）
    __table_args__ = (
        Index("idx_artists_romaji", "name_romaji"),
        Index("idx_artists_name_main", "name_main"),
        Index("idx_artists_name_en", "name_en"),
        Index("idx_artists_wikidata_id", "wikidata_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    name_main: Mapped[str] = mapped_column(String, nullable=False)
    name_en: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    name_ja: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    name_zh: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    name_romaji: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    wikidata_id: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    # 關聯關係：歌手與歌曲的多對多關係
    songs: Mapped[List["Song"]] = relationship(
        "Song", secondary=song_artists, back_populates="artists"
    )
