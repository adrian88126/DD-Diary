"""後台：歌曲管理"""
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

# --- Songs ---
@admin_bp.route('/songs')
def list_songs():
    filter_param = request.args.get('filter')
    no_artists = (filter_param == 'no_artists')
    songs = song_service.get_songs(no_artists=no_artists, skip=0, limit=ADMIN_LIST_LIMIT)
    artists = artist_service.get_artists(skip=0, limit=ADMIN_LIST_LIMIT)
    return render_template('admin/songs.html', songs=songs, all_artists=artists, current_filter=filter_param)

@admin_bp.route('/songs/create', methods=['GET', 'POST'])
def create_song():
    if request.method == 'POST':
        data = request.form.to_dict()
        artist_ids = request.form.getlist('artist_ids[]', type=int)
        data['artist_ids'] = artist_ids
        song_service.create_song(data)
        flash('Song created successfully', 'success')
        filter_param = request.args.get('filter')
        return redirect_with_args('admin.list_songs', filter=filter_param)
    return redirect(url_for('admin.list_songs'))

@admin_bp.route('/songs/<int:id>/edit', methods=['GET', 'POST'])
def edit_song(id):
    song = song_service.get_song(id)
    if request.method == 'POST':
        data = request.form.to_dict()
        artist_ids = request.form.getlist('artist_ids[]', type=int)
        data['artist_ids'] = artist_ids
        song_service.update_song(id, data)
        flash('Song updated successfully', 'success')
        filter_param = request.args.get('filter')
        return redirect_with_args('admin.list_songs', filter=filter_param)
    return redirect(url_for('admin.list_songs'))

@admin_bp.route('/songs/<int:id>/delete', methods=['POST'])
def delete_song(id):
    song_service.delete_song(id)
    flash('Song deleted successfully', 'success')
    filter_param = request.args.get('filter')
    return redirect_with_args('admin.list_songs', filter=filter_param)
