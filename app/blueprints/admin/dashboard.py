"""後台：後台首頁與登入保護"""
import json

from flask import render_template, request, redirect, url_for, flash, jsonify, send_file, current_app

from flask_login import login_required

from app.blueprints.admin import admin_bp
from app.blueprints.admin._common import redirect_with_args, VALID_VIDEO_TYPES
from app.services import (
    vtuber_service, song_service, artist_service, video_service,
    record_service, activity_service, youtube_service, diagnostics_service,
    clip_service
)
from app.extensions import db

@admin_bp.before_request
@login_required
def before_request():
    pass

@admin_bp.route('/')
def index():
    return redirect(url_for('admin.dashboard'))

@admin_bp.route('/dashboard')
def dashboard():
    from app.models.vtuber import VTuber
    from app.models.song import Song
    from app.models.artist import Artist
    from app.models.video import Video
    from app.models.record import SingingRecord
    from app.models.activity import Activity
    from app.models.clip import ClipAuthor, Clip
    
    counts = {
        'vtubers': db.session.query(VTuber).count(),
        'songs': db.session.query(Song).count(),
        'artists': db.session.query(Artist).count(),
        'videos': db.session.query(Video).count(),
        'records': db.session.query(SingingRecord).count(),
        'activities': db.session.query(Activity).count(),
        'clip_authors': db.session.query(ClipAuthor).count(),
        'clips': db.session.query(Clip).count(),
    }
    return render_template('admin/dashboard.html', counts=counts, todo=_dashboard_todo())


def _dashboard_todo():
    """儀表板待辦：還沒填時間軸的歌回、資料健康問題、上次打包後是否有未發布的變更。"""
    import os
    from sqlalchemy import select, func
    from sqlalchemy.orm import joinedload
    from app.models.video import Video
    from app.models.record import SingingRecord

    missing_query = (
        select(Video)
        .where(Video.video_type == 'stream_singing')
        .where(~select(SingingRecord.id).where(SingingRecord.video_id == Video.video_id).exists())
    )
    missing_count = db.session.scalar(select(func.count()).select_from(missing_query.subquery()))
    missing_streams = db.session.scalars(
        missing_query.options(joinedload(Video.vtuber))
        .order_by(Video.published_at.desc().nulls_last())
        .limit(10)
    ).all()

    latest_video_added = db.session.scalar(select(func.max(Video.created_at)))

    health = diagnostics_service.get_system_health_report()

    # 資料庫檔案比 docs/index.html 新 → 上次打包後有改過資料，尚未發布
    unpublished = None
    db_uri = current_app.config.get('SQLALCHEMY_DATABASE_URI', '')
    docs_index = os.path.join(os.path.dirname(current_app.root_path), 'docs', 'index.html')
    if db_uri.startswith('sqlite:///'):
        db_path = db_uri[len('sqlite:///'):]
        if os.path.exists(db_path) and os.path.exists(docs_index):
            unpublished = os.path.getmtime(db_path) > os.path.getmtime(docs_index)

    return {
        'missing_count': missing_count,
        'missing_streams': missing_streams,
        'latest_video_added': latest_video_added,
        'health_score': health['health_score'],
        'health_issues': health['total_issues'],
        'unpublished': unpublished,
    }
