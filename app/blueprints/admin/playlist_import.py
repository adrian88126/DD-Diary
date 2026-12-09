"""後台：播放清單匯入"""
import json

from flask import render_template, request, redirect, url_for, flash, jsonify, send_file, current_app

from app.blueprints.admin import admin_bp
from app.blueprints.admin._common import redirect_with_args, VALID_VIDEO_TYPES, ADMIN_LIST_LIMIT
from app.services import (
    vtuber_service, song_service, artist_service, video_service,
    record_service, activity_service, youtube_service, diagnostics_service,
    clip_service
)
from app.extensions import db

# --- Playlist Import (播放清單匯入) ---
@admin_bp.route('/clips/playlist_import')
def playlist_import():
    all_authors = clip_service.get_clip_authors(skip=0, limit=ADMIN_LIST_LIMIT)
    return render_template('admin/clips_playlist_import.html',
                           all_authors=all_authors,
                           playlist_result=None)

@admin_bp.route('/clips/playlist_import', methods=['POST'])
def playlist_import_fetch():
    playlist_url = request.form.get('playlist_url', '').strip()
    author_id = request.form.get('author_id', type=int)

    if not playlist_url:
        flash('請輸入 YouTube 播放清單網址或 ID！', 'warning')
        return redirect(url_for('admin.playlist_import'))

    try:
        result = clip_service.fetch_and_tag_playlist_clips(playlist_url, author_id=author_id, limit=200)
        pending_clips = result.get('clips', [])

        all_authors = clip_service.get_clip_authors(skip=0, limit=ADMIN_LIST_LIMIT)
        all_vtubers = vtuber_service.get_vtubers(skip=0, limit=ADMIN_LIST_LIMIT)
        all_songs = song_service.get_songs(skip=0, limit=2000)

        if not pending_clips:
            flash('此播放清單中沒有新的影片可匯入（可能全部已存在於資料庫中）。', 'info')

        flash(f'成功從播放清單「{result.get("playlist_title", "")}」抓取 {len(pending_clips)} 部待審核影片！', 'success')
        return render_template('admin/clips_playlist_import.html',
                               all_authors=all_authors,
                               playlist_result=result,
                               pending_clips=pending_clips,
                               all_vtubers=all_vtubers,
                               all_songs=all_songs,
                               playlist_url=playlist_url)
    except Exception as e:
        flash(f'播放清單抓取失敗: {e}', 'error')
        return redirect(url_for('admin.playlist_import'))
