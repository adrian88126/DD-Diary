from typing import Optional
from datetime import datetime, date
from sqlalchemy import String, Integer, ForeignKey, Date, DateTime, func, Index
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.extensions import db


class Activity(db.Model):
    __tablename__ = "activities"
    # 索引名稱與既有資料庫一致（資料表結構以 ORM 模型為唯一來源，見 app/schema.py）
    __table_args__ = (
        Index("idx_activities_event_date", "event_date"),
        Index("idx_activities_vtuber_id", "vtuber_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    vtuber_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("vtubers.id", ondelete="CASCADE"), nullable=True
    )
    title: Mapped[str] = mapped_column(String, nullable=False)
    description: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    event_date: Mapped[date] = mapped_column(Date, nullable=False)
    link_url: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    activity_type: Mapped[str] = mapped_column(String, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    # 關聯至 VTuber
    vtuber: Mapped[Optional["VTuber"]] = relationship("VTuber", back_populates="activities")
