import difflib
import re
import unicodedata

from sqlalchemy import select
from sqlalchemy.orm import selectinload
from app.extensions import db
from app.models.record import SingingRecord
from app.models.vtuber import VTuber
from app.models.song import Song
from sqlalchemy import func

def get_record(record_id: int):
    return db.session.scalars(select(SingingRecord).where(SingingRecord.id == record_id)).first()

def get_records(
    vtuber_id: int = None,
    video_id: str = None,
    song_id: int = None,
    skip: int = 0,
    limit: int = 100
):
    stmt = select(SingingRecord)
    
    if vtuber_id is not None:
        # 過濾包含該位 VTuber 的演唱紀錄 (包括獨唱與合唱)
        stmt = stmt.where(SingingRecord.singers.any(id=vtuber_id))
    if video_id is not None:
        stmt = stmt.where(SingingRecord.video_id == video_id)
    if song_id is not None:
        stmt = stmt.where(SingingRecord.song_id == song_id)
        
    return db.session.scalars(stmt.offset(skip).limit(limit).order_by(SingingRecord.id.desc())).all()

RECORD_ALLOWED_FIELDS = {"song_id", "video_id", "timestamp_seconds", "note"}


def create_record(record_data: dict):
    payload = dict(record_data or {})
    singer_ids = payload.pop('singer_ids', [])
    filtered = {k: v for k, v in payload.items() if k in RECORD_ALLOWED_FIELDS}
    db_record = SingingRecord(**filtered)
    
    if singer_ids:
        # 綁定參與合唱的主播
        singers = db.session.scalars(select(VTuber).where(VTuber.id.in_(singer_ids))).all()
        db_record.singers.extend(singers)
        
    db.session.add(db_record)
    db.session.commit()
    db.session.refresh(db_record)
    return db_record

def update_record(record_id: int, record_data: dict):
    db_record = get_record(record_id=record_id)
    if db_record:
        payload = dict(record_data or {})
        singer_ids = payload.pop('singer_ids', None)
        filtered = {k: v for k, v in payload.items() if k in RECORD_ALLOWED_FIELDS}
        
        for key, val in filtered.items():
            setattr(db_record, key, val)
        
        # 更新多對多歌手關聯
        if singer_ids is not None:
            db_record.singers.clear()
            if singer_ids:
                singers = db.session.scalars(select(VTuber).where(VTuber.id.in_(singer_ids))).all()
                db_record.singers.extend(singers)
            
        db.session.commit()
        db.session.refresh(db_record)
    return db_record

def delete_record(record_id: int) -> bool:
    db_record = get_record(record_id=record_id)
    if db_record:
        db.session.delete(db_record)
        db.session.commit()
        return True
    return False

# ---------------------------------------------------------------------------
# 時間軸歌名比對：貼上的歌名可能是日文名、中文名、羅馬拼音或空白／標點略有不同，
# 只比對主標題會默默建出重複歌曲。這裡先比主標題，再比正規化後的主標題與別名，
# 都找不到才算新歌，並附上相似歌名供管理者改用。
# ---------------------------------------------------------------------------
_TITLE_STRIP_RE = re.compile(r"[\s\-_/\\|・·.,，。、!！?？~～'\"「」『』【】()（）\[\]]+")


def normalize_title(title: str) -> str:
    return _TITLE_STRIP_RE.sub("", unicodedata.normalize("NFKC", title or "")).lower()


class _SongIndex:
    def __init__(self):
        songs = db.session.scalars(select(Song).options(selectinload(Song.artists))).all()
        self.by_id = {s.id: s for s in songs}
        self.by_main = {}   # 主標題（忽略大小寫）
        self.by_norm = {}   # 正規化後的主標題與別名
        for s in songs:
            self.by_main.setdefault((s.title_main or "").strip().lower(), s)
        # 先放主標題，別名不覆蓋主標題的對應
        for s in songs:
            self.by_norm.setdefault(normalize_title(s.title_main), s)
        for s in songs:
            for alt in (s.title_ja, s.title_zh, s.title_romaji):
                if alt:
                    self.by_norm.setdefault(normalize_title(alt), s)
        self.norm_keys = [k for k in self.by_norm if k]

    def resolve(self, title: str):
        """回傳 (歌曲或 None, 'existing' | 'alias' | 'new')。"""
        song = self.by_main.get(title.strip().lower())
        if song:
            return song, "existing"
        song = self.by_norm.get(normalize_title(title))
        if song:
            return song, "alias"
        return None, "new"

    def suggest(self, title: str, limit: int = 3):
        n = normalize_title(title)
        if not n:
            return []
        seen, out = set(), []
        # 短歌名（2～3 字）差一個字相似度就掉到 0.5，門檻放寬一點才找得到繁簡差異
        cutoff = 0.5 if len(n) <= 3 else 0.6
        for key in difflib.get_close_matches(n, self.norm_keys, n=limit * 3, cutoff=cutoff):
            song = self.by_norm[key]
            if song.id not in seen:
                seen.add(song.id)
                out.append(song)
            if len(out) >= limit:
                break
        return out


def _song_brief(song: Song) -> dict:
    return {
        "id": song.id,
        "title_main": song.title_main,
        "artists": [a.name_main for a in song.artists],
    }


def match_timeline_titles(titles: list) -> list:
    """時間軸預覽用：逐一回報歌名會對到哪首既有歌曲，或是會新增的新歌（附相似建議）。"""
    index = _SongIndex()
    results = []
    for raw in titles:
        title = (raw or "").strip() if isinstance(raw, str) else ""
        song, status = index.resolve(title) if title else (None, "new")
        results.append({
            "title": title,
            "status": status,
            "song": _song_brief(song) if song else None,
            "suggestions": [] if song else [_song_brief(s) for s in index.suggest(title)],
        })
    return results


def batch_create_timeline(video_id: str, items: list, singer_ids: list = None):
    created_count = 0
    index = _SongIndex()
    
    for item in items:
        title = item.get("title", "").strip()
        timestamp = item.get("timestamp_seconds")
        
        if not title or timestamp is None:
            continue
            
        # 管理者在預覽中指定了既有歌曲就直接用；否則依主標題、別名比對
        db_song = None
        chosen_id = item.get("song_id")
        if isinstance(chosen_id, int):
            db_song = index.by_id.get(chosen_id)
        if not db_song:
            db_song, _status = index.resolve(title)
        
        # 若無該首歌曲，自動新增
        if not db_song:
            db_song = Song(title_main=title, song_type="cover")
            db.session.add(db_song)
            db.session.flush() # 取得新增後的 ID
            # 同一批後面若再出現同名歌曲，要對到剛建立的這首，而不是再建一次
            index.by_id[db_song.id] = db_song
            index.by_main.setdefault(title.lower(), db_song)
            index.by_norm.setdefault(normalize_title(title), db_song)
            
        # 處理歌手關聯 (如果有填寫歌手)
        artist_name = item.get("singer", "").strip()
        if artist_name:
            from app.models.artist import Artist
            db_artist = db.session.scalars(
                select(Artist).where(func.lower(Artist.name_main) == artist_name.lower())
            ).first()
            if not db_artist:
                db_artist = Artist(name_main=artist_name)
                db.session.add(db_artist)
                db.session.flush()
            if db_artist not in db_song.artists:
                db_song.artists.append(db_artist)
            
        # 檢查是否已經有同秒數的紀錄
        existing_record = db.session.scalars(
            select(SingingRecord).where(
                SingingRecord.video_id == video_id,
                SingingRecord.song_id == db_song.id,
                SingingRecord.timestamp_seconds == timestamp
            )
        ).first()
        
        if not existing_record:
            note = item.get("note", "").strip()
            new_record = SingingRecord(
                video_id=video_id,
                song_id=db_song.id,
                timestamp_seconds=timestamp,
                note=note if note else None
            )
            
            if singer_ids:
                singers = db.session.scalars(select(VTuber).where(VTuber.id.in_(singer_ids))).all()
                new_record.singers.extend(singers)
                
            db.session.add(new_record)
            created_count += 1
            
    db.session.commit()
    return created_count
