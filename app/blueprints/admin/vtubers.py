"""後台：主播管理"""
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

# --- VTubers ---
@admin_bp.route('/vtubers')
def list_vtubers():
    vtubers = vtuber_service.get_vtubers(skip=0, limit=ADMIN_LIST_LIMIT)
    return render_template('admin/vtubers.html', vtubers=vtubers)

@admin_bp.route('/vtubers/create', methods=['GET', 'POST'])
def create_vtuber():
    if request.method == 'POST':
        data = request.form.to_dict()
        vtuber_service.create_vtuber(data)
        flash('VTuber created successfully', 'success')
        return redirect_with_args('admin.list_vtubers')
    return redirect(url_for('admin.list_vtubers'))

@admin_bp.route('/vtubers/<int:id>/edit', methods=['GET', 'POST'])
def edit_vtuber(id):
    vtuber = vtuber_service.get_vtuber(id)
    if request.method == 'POST':
        data = request.form.to_dict()
        vtuber_service.update_vtuber(id, data)
        flash('VTuber updated successfully', 'success')
        return redirect_with_args('admin.list_vtubers')
    return redirect(url_for('admin.list_vtubers'))

@admin_bp.route('/vtubers/<int:id>/delete', methods=['POST'])
def delete_vtuber(id):
    vtuber_service.delete_vtuber(id)
    flash('VTuber deleted successfully', 'success')
    return redirect_with_args('admin.list_vtubers')

@admin_bp.route('/vtubers/<int:id>/sync_youtube', methods=['POST'])
def vtubers_sync_youtube(id):
    try:
        results = youtube_service.sync_vtuber_youtube(id)
        flash(f'Synced {len(results)} videos successfully', 'success')
    except Exception as e:
        flash(f'Error syncing YouTube: {e}', 'error')
    return redirect_with_args('admin.list_vtubers')
