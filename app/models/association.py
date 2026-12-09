from sqlalchemy import Table, Column, Integer, ForeignKey, String
from app.extensions import db

# 歌曲與歌手的多對多聯結表
song_artists = Table(
    "song_artists",
    db.metadata,
    Column("song_id", Integer, ForeignKey("songs.id", ondelete="CASCADE"), primary_key=True),
    Column("artist_id", Integer, ForeignKey("artists.id", ondelete="CASCADE"), primary_key=True),
)

# 演唱歷史紀錄與合唱 VTuber 的多對多聯結表 (支援 Feat. 多人演唱)
record_vtubers = Table(
    "record_vtubers",
    db.metadata,
    Column("record_id", Integer, ForeignKey("singing_records.id", ondelete="CASCADE"), primary_key=True),
    Column("vtuber_id", Integer, ForeignKey("vtubers.id", ondelete="CASCADE"), primary_key=True),
)

# 烤肉精華片段與 VTuber 的多對多聯結表
clip_vtubers = Table(
    "clip_vtubers",
    db.metadata,
    Column("clip_id", Integer, ForeignKey("clips.id", ondelete="CASCADE"), primary_key=True),
    Column("vtuber_id", Integer, ForeignKey("vtubers.id", ondelete="CASCADE"), primary_key=True),
)
