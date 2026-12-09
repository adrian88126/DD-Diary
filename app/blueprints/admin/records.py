"""後台：演唱紀錄"""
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

# --- Records ---
@admin_bp.route('/records')
def list_records():
    records = record_service.get_records(skip=0, limit=ADMIN_LIST_LIMIT)
    vtubers = vtuber_service.get_vtubers(skip=0, limit=ADMIN_LIST_LIMIT)
    songs = song_service.get_songs(skip=0, limit=ADMIN_LIST_LIMIT)
    videos = video_service.get_videos(skip=0, limit=ADMIN_LIST_LIMIT)
    return render_template('admin/records.html', records=records, all_singers=vtubers, all_songs=songs, all_videos=videos)

@admin_bp.route('/records/create', methods=['GET', 'POST'])
def create_record():
    if request.method == 'POST':
        data = request.form.to_dict()
        singer_ids = request.form.getlist('singer_ids[]', type=int)
        data['singer_ids'] = singer_ids
        record_service.create_record(data)
        flash('Record created successfully', 'success')
        return redirect_with_args('admin.list_records')
    return redirect(url_for('admin.list_records'))

@admin_bp.route('/records/<int:id>/edit', methods=['GET', 'POST'])
def edit_record(id):
    record = record_service.get_record(id)
    if request.method == 'POST':
        data = request.form.to_dict()
        singer_ids = request.form.getlist('singer_ids[]', type=int)
        data['singer_ids'] = singer_ids
        record_service.update_record(id, data)
        flash('Record updated successfully', 'success')
        return redirect_with_args('admin.list_records')
    return redirect(url_for('admin.list_records'))

@admin_bp.route('/records/<int:id>/delete', methods=['POST'])
def delete_record(id):
    record_service.delete_record(id)
    flash('Record deleted successfully', 'success')
    return redirect_with_args('admin.list_records')
