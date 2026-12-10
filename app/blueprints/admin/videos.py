"""後台：影片管理、分類與同步"""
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

# --- Videos ---
@admin_bp.route('/videos')
def list_videos():
    videos = video_service.get_videos(skip=0, limit=ADMIN_LIST_LIMIT)
    vtubers = vtuber_service.get_vtubers(skip=0, limit=100)
    return render_template('admin/videos.html', videos=videos, all_vtubers=vtubers)

@admin_bp.route('/singing_streams')
def list_singing_streams():
    # Only fetch videos of type "stream_singing"
    videos = video_service.get_videos(video_type="stream_singing", skip=0, limit=ADMIN_LIST_LIMIT)
    vtubers = vtuber_service.get_vtubers(skip=0, limit=100)
    return render_template('admin/singing_streams.html', videos=videos, all_vtubers=vtubers)

@admin_bp.route('/videos/create', methods=['GET', 'POST'])
def create_video():
    if request.method == 'POST':
        data = request.form.to_dict()
        if data.get('published_at'):
            try:
                from datetime import datetime
                data['published_at'] = datetime.strptime(data['published_at'], "%Y-%m-%dT%H:%M")
            except Exception:
                pass
        else:
            data['published_at'] = None
            
        if data.get('vtuber_id'):
            data['vtuber_id'] = int(data['vtuber_id'])
        else:
            data['vtuber_id'] = None
        video_service.create_video(data)
        flash('Video created successfully', 'success')
        return redirect_with_args('admin.list_videos')
    return redirect(url_for('admin.list_videos'))

@admin_bp.route('/videos/<id>/edit', methods=['GET', 'POST'])
def edit_video(id):
    video = video_service.get_video(id)
    if request.method == 'POST':
        data = request.form.to_dict()
        if data.get('published_at'):
            try:
                from datetime import datetime
                data['published_at'] = datetime.strptime(data['published_at'], "%Y-%m-%dT%H:%M")
            except Exception:
                pass
        else:
            data['published_at'] = None
            
        if data.get('vtuber_id'):
            data['vtuber_id'] = int(data['vtuber_id'])
        else:
            data['vtuber_id'] = None
        video_service.update_video(id, data)
        flash('Video updated successfully', 'success')
        return redirect_with_args('admin.list_videos')
    return redirect(url_for('admin.list_videos'))

@admin_bp.route('/videos/<id>/delete', methods=['POST'])
def delete_video(id):
    video_service.delete_video(id)
    flash('Video deleted successfully', 'success')
    return redirect_with_args('admin.list_videos')


@admin_bp.route('/videos/<id>/change_type', methods=['POST'])
def video_change_type(id):
    data = request.get_json() or {}
    new_type = data.get('video_type')
    if not new_type or new_type not in VALID_VIDEO_TYPES:
        return jsonify({"success": False, "error": f"Invalid video type: {new_type}"}), 400
        
    video = video_service.get_video(id)
    if not video:
        return jsonify({"success": False, "error": "Video not found"}), 404
        
    video_service.update_video(id, {"video_type": new_type})
    return jsonify({"success": True, "video_id": id, "title": video.title, "video_type": new_type})

@admin_bp.route('/videos/bulk_change_type', methods=['POST'])
def bulk_change_type():
    data = request.get_json() or {}
    video_ids = data.get('video_ids', [])
    new_type = data.get('video_type')
    if not video_ids:
        return jsonify({"success": False, "error": "No videos selected"}), 400
    if not new_type or new_type not in VALID_VIDEO_TYPES:
        return jsonify({"success": False, "error": f"Invalid video type: {new_type}"}), 400
        
    count = 0
    for vid in video_ids:
        v = video_service.get_video(vid)
        if v:
            video_service.update_video(vid, {"video_type": new_type})
            count += 1
            
    return jsonify({"success": True, "count": count, "video_type": new_type})

@admin_bp.route('/videos/<id>/convert_to_short', methods=['POST'])
def video_convert_to_short(id):
    video = video_service.get_video(id)
    if not video:
        return jsonify({"success": False, "error": "Video not found"}), 404
    video_service.update_video(id, {"video_type": "short"})
    return jsonify({"success": True, "video_id": id, "title": video.title})

@admin_bp.route('/videos/bulk_convert_to_short', methods=['POST'])
def bulk_convert_to_short():
    data = request.get_json() or {}
    video_ids = data.get('video_ids', [])
    if not video_ids:
        return jsonify({"success": False, "error": "No videos selected"}), 400
    
    count = 0
    for vid in video_ids:
        v = video_service.get_video(vid)
        if v:
            video_service.update_video(vid, {"video_type": "short"})
            count += 1
            
    return jsonify({"success": True, "count": count})

@admin_bp.route('/videos/fetch_info', methods=['GET'])
def videos_fetch_info():
    url = request.args.get('url', '').strip()
    if not url:
        return jsonify({"success": False, "error": "No URL provided"})
    try:
        info = youtube_service.fetch_single_video_info(url)
        if not info:
            return jsonify({"success": False, "error": "Could not fetch video info"})
        # serialize date
        if info.get("published_at"):
            info["published_at"] = info["published_at"].strftime('%Y-%m-%dT00:00')
        return jsonify({"success": True, "data": info})
    except Exception as e:
        return jsonify({"success": False, "error": str(e)})

@admin_bp.route('/videos/sync_all', methods=['POST'])
def videos_sync_all():
    limit_str = request.form.get('limit', '5').strip().upper()
    if limit_str == 'ALL' or limit_str == '0' or limit_str == '':
        limit = None
    else:
        limit = int(limit_str) if limit_str.isdigit() else 5
        
    vtubers = vtuber_service.get_vtubers(skip=0, limit=ADMIN_LIST_LIMIT)
    success_count = 0
    failures = []
    for v in vtubers:
        if not v.is_active:
            continue
        if v.youtube_channel_id:
            try:
                youtube_service.sync_vtuber_youtube(v.id, limit=limit)
                success_count += 1
            except Exception as e:
                current_app.logger.warning('同步 %s 失敗：%s', v.name_main, e)
                failures.append(f'{v.name_main}（{e}）')
    msg = f'Successfully synced {success_count} VTubers from YouTube (latest {limit} videos each)' if limit else f'Successfully synced {success_count} VTubers from YouTube (ALL videos)'
    flash(msg, 'success' if not failures else 'warning')
    if failures:
        flash('以下主播同步失敗：' + '、'.join(failures), 'error')
    return redirect_with_args('admin.list_videos')

@admin_bp.route('/videos/<id>/timeline', methods=['GET'])
def video_timeline(id):
    video = video_service.get_video(id)
    if not video:
        flash('Video not found', 'danger')
        return redirect_with_args('admin.list_videos')
    vtubers = vtuber_service.get_vtubers(skip=0, limit=ADMIN_LIST_LIMIT)
    
    return_url = request.args.get('return_url')
    if not return_url and request.referrer and '/admin/' in request.referrer:
        from urllib.parse import urlparse
        p = urlparse(request.referrer)
        return_url = p.path + ('?' + p.query if p.query else '')
    if not return_url:
        qs = request.query_string.decode('utf-8')
        if qs and 'sort=' in qs:
            return_url = f"{url_for('admin.list_singing_streams')}?{qs}"
        else:
            return_url = url_for('admin.list_singing_streams')

    return render_template('admin/timeline.html', video=video, all_singers=vtubers, return_url=return_url)

@admin_bp.route('/videos/timeline/match', methods=['POST'])
def video_timeline_match():
    """時間軸預覽：回報每個歌名會對到的既有歌曲，或是新歌與相似建議。"""
    data = request.get_json(silent=True) or {}
    titles = data.get('titles', [])
    if not isinstance(titles, list):
        return jsonify({'success': False, 'error': 'titles must be a list'}), 400
    return jsonify({'success': True, 'matches': record_service.match_timeline_titles(titles[:500])})

@admin_bp.route('/videos/<id>/timeline/save', methods=['POST'])
def video_timeline_save(id):
    import json
    try:
        data = request.get_json()
        items = data.get('items', [])
        singer_ids = data.get('singer_ids', [])
        if not items:
            return jsonify({'success': False, 'error': 'No items to save'})
        
        count = record_service.batch_create_timeline(id, items, singer_ids)
        return jsonify({'success': True, 'count': count})
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)})
