"""後台：歌手管理"""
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

# --- Artists ---
@admin_bp.route('/artists')
def list_artists():
    artists = artist_service.get_artists(skip=0, limit=ADMIN_LIST_LIMIT)
    return render_template('admin/artists.html', artists=artists)

@admin_bp.route('/artists/create', methods=['GET', 'POST'])
def create_artist():
    if request.method == 'POST':
        data = request.form.to_dict()
        artist_service.create_artist(data)
        flash('Artist created successfully', 'success')
        return redirect_with_args('admin.list_artists')
    artists = artist_service.get_artists(skip=0, limit=ADMIN_LIST_LIMIT)
    return render_template('admin/artists.html', artists=artists)

@admin_bp.route('/artists/<int:id>/edit', methods=['GET', 'POST'])
def edit_artist(id):
    artist = artist_service.get_artist(id)
    if request.method == 'POST':
        data = request.form.to_dict()
        artist_service.update_artist(id, data)
        flash('Artist updated successfully', 'success')
        return redirect_with_args('admin.list_artists')
    artists = artist_service.get_artists(skip=0, limit=ADMIN_LIST_LIMIT)
    return render_template('admin/artists.html', artists=artists, item=artist)

@admin_bp.route('/artists/<int:id>/delete', methods=['POST'])
def delete_artist(id):
    artist_service.delete_artist(id)
    flash('Artist deleted successfully', 'success')
    return redirect_with_args('admin.list_artists')
