from typing import List, Optional
from datetime import date, datetime
from sqlalchemy import String, Date, DateTime, func, Integer, ForeignKey, Index
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.extensions import db


class Video(db.Model):
    __tablename__ = "videos"
    # 索引名稱與既有資料庫一致（資料表結構以 ORM 模型為唯一來源，見 app/schema.py）
    __table_args__ = (
        Index("idx_videos_published_at", "published_at"),
        Index("idx_videos_vtuber_id", "vtuber_id"),
    )

    video_id: Mapped[str] = mapped_column(String, primary_key=True)
    title: Mapped[str] = mapped_column(String, nullable=False)
    published_at: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    video_type: Mapped[str] = mapped_column(String, default="stream_singing")
    thumbnail_url: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    # 發布主播外鍵關聯 (一對多)
    vtuber_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("vtubers.id", ondelete="SET NULL"), nullable=True
    )

    # 關聯關係
    vtuber: Mapped[Optional["VTuber"]] = relationship("VTuber", back_populates="videos")
    singing_records: Mapped[List["SingingRecord"]] = relationship(
        "SingingRecord", back_populates="video", cascade="all, delete-orphan"
    )

    @property
    def has_timeline(self) -> bool:
        return len(self.singing_records) > 0
