from typing import List, Optional
from datetime import datetime
from sqlalchemy import String, DateTime, func, Index
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.extensions import db
from app.models.association import song_artists


class Song(db.Model):
    __tablename__ = "songs"
    # 索引名稱與既有資料庫一致（資料表結構以 ORM 模型為唯一來源，見 app/schema.py）
    __table_args__ = (
        Index("idx_songs_romaji", "title_romaji"),
        Index("idx_songs_title_main", "title_main"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    title_main: Mapped[str] = mapped_column(String, nullable=False)
    title_ja: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    title_zh: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    title_romaji: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    song_type: Mapped[str] = mapped_column(String, default="cover")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), onupdate=func.now())

    # 關聯關係
    artists: Mapped[List["Artist"]] = relationship(
        "Artist", secondary=song_artists, back_populates="songs"
    )


    singing_records: Mapped[List["SingingRecord"]] = relationship(
        "SingingRecord", back_populates="song", cascade="all, delete-orphan"
    )
