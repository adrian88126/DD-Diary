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
    return render_template('admin/dashboard.html', counts=counts)
