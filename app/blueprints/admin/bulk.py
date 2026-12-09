"""後台：批次與行內編輯 API"""
import json

from flask import render_template, request, redirect, url_for, flash, jsonify, send_file, current_app

from app.blueprints.admin import admin_bp
from app.blueprints.admin._common import redirect_with_args, VALID_VIDEO_TYPES
from app.services import (
    vtuber_service, song_service, artist_service, video_service,
    record_service, activity_service, youtube_service, diagnostics_service,
    clip_service
)
from app.extensions import db

# --- Bulk & Inline API ---

# VTubers
@admin_bp.route('/vtubers/<int:id>/inline_edit', methods=['POST'])
def inline_edit_vtuber(id):
    try:
        data = request.form.to_dict()
        vtuber_service.update_vtuber(id, data)
        return jsonify({'success': True})
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)})

@admin_bp.route('/vtubers/bulk_delete', methods=['POST'])
def bulk_delete_vtubers():
    ids = json.loads(request.form.get('ids', '[]'))
    for i in ids:
        vtuber_service.delete_vtuber(int(i))
    flash(f'Deleted {len(ids)} VTubers successfully', 'success')
    return redirect_with_args('admin.list_vtubers')

# Songs
@admin_bp.route('/songs/<int:id>/inline_edit', methods=['POST'])
def inline_edit_song(id):
    try:
        data = request.form.to_dict()
        song_service.update_song(id, data)
        return jsonify({'success': True})
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)})

@admin_bp.route('/songs/bulk_delete', methods=['POST'])
def bulk_delete_songs():
    ids = json.loads(request.form.get('ids', '[]'))
    for i in ids:
        song_service.delete_song(int(i))
    flash(f'Deleted {len(ids)} songs successfully', 'success')
    return redirect_with_args('admin.list_songs')

# Artists
@admin_bp.route('/artists/<int:id>/inline_edit', methods=['POST'])
def inline_edit_artist(id):
    try:
        data = request.form.to_dict()
        artist_service.update_artist(id, data)
        return jsonify({'success': True})
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)})

@admin_bp.route('/artists/bulk_delete', methods=['POST'])
def bulk_delete_artists():
    ids = json.loads(request.form.get('ids', '[]'))
    for i in ids:
        artist_service.delete_artist(int(i))
    flash(f'Deleted {len(ids)} artists successfully', 'success')
    return redirect_with_args('admin.list_artists')

# Videos
@admin_bp.route('/videos/<id>/inline_edit', methods=['POST'])
def inline_edit_video(id):
    try:
        data = request.form.to_dict()
        video_service.update_video(id, data)
        return jsonify({'success': True})
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)})

@admin_bp.route('/videos/bulk_delete', methods=['POST'])
def bulk_delete_videos():
    ids = json.loads(request.form.get('ids', '[]'))
    for i in ids:
        video_service.delete_video(i)
    flash(f'Deleted {len(ids)} videos successfully', 'success')
    return redirect_with_args('admin.list_videos')

@admin_bp.route('/videos/bulk_type', methods=['POST'])
def bulk_edit_video_type():
    try:
        data = request.get_json()
        ids = data.get('ids', [])
        new_type = data.get('video_type')
        if not ids or not new_type:
            return jsonify({'success': False, 'error': 'Missing ids or video_type'})
            
        for vid in ids:
            video = video_service.get_video(vid)
            if video:
                video_service.update_video(vid, {'video_type': new_type})
                
        return jsonify({'success': True})
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)})

# Activities
@admin_bp.route('/activities/<int:id>/inline_edit', methods=['POST'])
def inline_edit_activity(id):
    try:
        data = request.form.to_dict()
        activity_service.update_activity(id, data)
        return jsonify({'success': True})
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)})

@admin_bp.route('/activities/bulk_delete', methods=['POST'])
def bulk_delete_activities():
    ids = json.loads(request.form.get('ids', '[]'))
    for i in ids:
        activity_service.delete_activity(int(i))
    flash(f'Deleted {len(ids)} activities successfully', 'success')
    return redirect_with_args('admin.list_activities')

# Records
@admin_bp.route('/records/<int:id>/inline_edit', methods=['POST'])
def inline_edit_record(id):
    try:
        data = request.form.to_dict()
        record_service.update_record(id, data)
        return jsonify({'success': True})
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)})

@admin_bp.route('/records/bulk_delete', methods=['POST'])
def bulk_delete_records():
    ids = json.loads(request.form.get('ids', '[]'))
    for i in ids:
        record_service.delete_record(int(i))
    flash(f'Deleted {len(ids)} records successfully', 'success')
    return redirect_with_args('admin.list_records')
