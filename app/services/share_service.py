from sqlalchemy import select, func
from sqlalchemy.orm import selectinload, joinedload
from app.extensions import db
from app.models.vtuber import VTuber
from app.models.video import Video
from app.models.activity import Activity
from app.models.song import Song
from app.models.record import SingingRecord
from app.models.clip import Clip


def serialize_video(v: Video) -> dict:
    return {
        "video_id": v.video_id,
        "title": v.title,
        "published_at": v.published_at.isoformat() if v.published_at else None,
        "video_type": v.video_type,
        "thumbnail_url": v.thumbnail_url,
    }


def serialize_activity(a: Activity) -> dict:
    return {
        "id": a.id,
        "title": a.title,
        "event_date": a.event_date.isoformat() if a.event_date else None,
        "activity_type": a.activity_type,
        "link_url": a.link_url,
    }


def song_alt_titles(song: Song) -> dict:
    return {
        key: value
        for key, value in (
            ("title_ja", song.title_ja),
            ("title_zh", song.title_zh),
            ("title_romaji", song.title_romaji),
        )
        if value
    }


def serialize_record(r: SingingRecord) -> dict:
    song_dict = None
    if r.song:
        artists_data = [
            {
                "id": a.id,
                "name_main": a.name_main,
                "name_en": a.name_en,
                "name_ja": a.name_ja,
                "name_zh": a.name_zh,
                "name_romaji": a.name_romaji,
                "wikidata_id": a.wikidata_id,
            }
            for a in r.song.artists
        ] if r.song.artists else []
        song_dict = {
            "id": r.song.id,
            "title_main": r.song.title_main,
            "song_type": r.song.song_type,
            "artists": artists_data,
        }
        # 日文／中文／羅馬拼音標題只在有填時輸出（供前台搜尋比對，避免打包檔充滿 null）
        song_dict.update(song_alt_titles(r.song))

    video_dict = None
    if r.video:
        video_dict = {
            "title": r.video.title,
            "published_at": r.video.published_at.isoformat() if r.video.published_at else None,
        }

    return {
        "id": r.id,
        "song_id": r.song_id,
        "video_id": r.video_id,
        "timestamp_seconds": r.timestamp_seconds,
        "note": r.note,
        "song": song_dict,
        "video": video_dict,
    }


def get_vtuber_profile_payload(vtuber: VTuber) -> dict:
    """共用彙整單一主播公開專頁所需全部資料（Flask 路由與靜態打包共用）。"""
    vt_id = vtuber.id

    vt_videos = db.session.scalars(
        select(Video)
        .where(Video.vtuber_id == vt_id)
        .order_by(Video.published_at.desc(), Video.video_id.desc())
    ).all()
    vt_activities = db.session.scalars(
        select(Activity)
        .where(Activity.vtuber_id == vt_id)
        .order_by(Activity.event_date.desc())
    ).all()
    # 時間軸依直播日期排序（最新場次在前），同一場內依秒數由前到後；
    # 不可用 SingingRecord.id 排序，那只是資料建立的先後，補登舊歌回會插到最前面。
    vt_records = db.session.scalars(
        select(SingingRecord)
        .outerjoin(Video, SingingRecord.video_id == Video.video_id)
        .where(SingingRecord.singers.any(id=vt_id))
        .options(
            joinedload(SingingRecord.video),
            joinedload(SingingRecord.song).selectinload(Song.artists),
        )
        .order_by(
            Video.published_at.desc().nulls_last(),
            SingingRecord.video_id.desc(),
            SingingRecord.timestamp_seconds.asc(),
            SingingRecord.id.asc(),
        )
    ).all()
    vt_clips = db.session.scalars(
        select(Clip)
        .join(Clip.vtubers)
        .where(VTuber.id == vt_id)
        .options(joinedload(Clip.author), joinedload(Clip.song))
        .order_by(Clip.id.desc())
    ).all()

    clips_data = []
    clip_authors_map = {}
    for c in vt_clips:
        author_name = c.author.name if c.author else "未知剪輯師"
        author_id = c.author.id if c.author else 0
        if c.author:
            clip_authors_map[c.author.id] = c.author.name

        clips_data.append({
            "id": c.id,
            "video_id": c.video_id,
            "title": c.title,
            "tags": c.tags or "",
            "published_at": c.published_at.isoformat() if c.published_at else None,
            "author_id": author_id,
            "author_name": author_name,
            "song_title": c.song.title_main if c.song else None,
            "thumbnail_url": f"https://img.youtube.com/vi/{c.video_id}/mqdefault.jpg",
        })

    all_clip_authors = [{"id": aid, "name": aname} for aid, aname in clip_authors_map.items()]
    videos_data = [serialize_video(v) for v in vt_videos if v.video_type != "clip"]
    activities_data = [serialize_activity(a) for a in vt_activities]
    records_data = [serialize_record(r) for r in vt_records]
    song_others = _song_other_singers(vt_id, {r.song_id for r in vt_records})

    vtuber_dict = {
        "id": vtuber.id,
        "name_main": vtuber.name_main,
        "name_ja": vtuber.name_ja,
        "name_zh": vtuber.name_zh,
        "name_romaji": vtuber.name_romaji,
        "description": vtuber.description,
        "avatar_url": vtuber.avatar_url,
        "banner_url": vtuber.banner_url,
        "theme_color": vtuber.theme_color,
        "social_links": vtuber.social_links,
        "is_active": bool(vtuber.is_active),
    }

    return {
        "vtuber_dict": vtuber_dict,
        "videos_data": videos_data,
        "activities_data": activities_data,
        "records_data": records_data,
        "clips_data": clips_data,
        "all_clip_authors": all_clip_authors,
        "song_others": song_others,
    }


def _song_other_singers(vt_id: int, song_ids: set) -> dict:
    """這位主播唱過的歌，還有哪些其他主播唱過、各唱過幾場（同一場只算一次）。

    回傳 {song_id: [[主播ID, 名稱, 場數], ...]}，依場數多到少；只收有其他主播的歌。
    """
    from app.models.association import record_vtubers

    if not song_ids:
        return {}
    rows = db.session.execute(
        select(
            SingingRecord.song_id,
            record_vtubers.c.vtuber_id,
            func.count(func.distinct(SingingRecord.video_id)),
        )
        .join(record_vtubers, record_vtubers.c.record_id == SingingRecord.id)
        .where(SingingRecord.song_id.in_(song_ids))
        .where(record_vtubers.c.vtuber_id != vt_id)
        .group_by(SingingRecord.song_id, record_vtubers.c.vtuber_id)
    ).all()
    names = {v.id: v.name_main for v in db.session.scalars(select(VTuber)).all()}
    out = {}
    for song_id, other_id, streams in rows:
        out.setdefault(song_id, []).append([other_id, names.get(other_id, ""), streams])
    for lst in out.values():
        lst.sort(key=lambda x: -x[2])
    return out


def vtuber_share_slug(vtuber: VTuber) -> str:
    """主播專頁的主要網址片段，與靜態打包的主要資料夾名稱一致。"""
    if vtuber.name_romaji:
        return vtuber.name_romaji.strip().lower().replace(" ", "_")
    return str(vtuber.id)


def get_recent_singing_streams(limit: int = 6) -> list:
    """首頁「最新收錄」：最近已建立時間軸的直播（依直播日期新→舊）。"""
    rows = db.session.execute(
        select(
            Video,
            func.count(SingingRecord.id),
            func.min(SingingRecord.timestamp_seconds),
        )
        .join(SingingRecord, SingingRecord.video_id == Video.video_id)
        .where(Video.vtuber_id.is_not(None), Video.published_at.is_not(None))
        .options(joinedload(Video.vtuber))
        .group_by(Video.video_id)
        .order_by(Video.published_at.desc(), Video.video_id.desc())
        .limit(limit)
    ).all()

    return [
        {
            "video_id": video.video_id,
            "title": video.title,
            "date": video.published_at.isoformat(),
            "thumbnail_url": video.thumbnail_url or f"https://img.youtube.com/vi/{video.video_id}/mqdefault.jpg",
            "song_count": song_count,
            "first_timestamp": first_ts or 0,
            "vtuber_name": video.vtuber.name_main,
            "vtuber_slug": vtuber_share_slug(video.vtuber),
            "vtuber_color": video.vtuber.theme_color,
        }
        for video, song_count, first_ts in rows
    ]


def get_song_search_index() -> dict:
    """首頁跨主播搜歌用的精簡索引：每首歌的標題（含別名）、原唱，以及各主播唱過幾次與最新一次。

    格式刻意精簡（陣列而非物件）以縮小靜態檔：
      songs: [[標題, 別名(空白分隔), 原唱(、分隔), [[主播ID, 次數, 影片ID, 秒數], ...]], ...]
    """
    from app.models.association import record_vtubers

    rows = db.session.execute(
        select(
            SingingRecord.song_id,
            record_vtubers.c.vtuber_id,
            SingingRecord.video_id,
            SingingRecord.timestamp_seconds,
            Video.published_at,
        )
        .join(record_vtubers, record_vtubers.c.record_id == SingingRecord.id)
        .outerjoin(Video, Video.video_id == SingingRecord.video_id)
    ).all()

    per_song = {}
    for song_id, vt_id, video_id, ts, published in rows:
        # 次數以直播場數計：同一場直播重複唱同一首歌只算一次
        entry = per_song.setdefault(song_id, {}).setdefault(vt_id, {"streams": set(), "latest": None})
        entry["streams"].add(video_id)
        key = (published.isoformat() if published else "", -(ts or 0))
        if entry["latest"] is None or key > entry["latest"][0]:
            entry["latest"] = (key, video_id, ts or 0)

    songs = db.session.scalars(
        select(Song).where(Song.id.in_(per_song.keys())).options(selectinload(Song.artists))
    ).all()

    for per_vt in per_song.values():
        for e in per_vt.values():
            e["count"] = len(e["streams"])

    index = []
    for song in songs:
        singers = sorted(per_song[song.id].items(), key=lambda kv: -kv[1]["count"])
        index.append([
            song.title_main,
            " ".join(song_alt_titles(song).values()),
            "、".join(a.name_main for a in song.artists),
            [[vt_id, e["count"], e["latest"][1], e["latest"][2]] for vt_id, e in singers],
        ])
    index.sort(key=lambda s: -sum(v[1] for v in s[3]))

    vtubers = db.session.scalars(select(VTuber)).all()
    return {
        "vtubers": {vt.id: {"name": vt.name_main, "slug": vtuber_share_slug(vt), "color": vt.theme_color} for vt in vtubers},
        "songs": index,
    }
