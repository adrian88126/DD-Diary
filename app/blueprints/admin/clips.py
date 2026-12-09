"""後台：切片管理"""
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

# --- Clips (切片精華管理) ---
@admin_bp.route('/clips')
def list_clips():
    author_id = request.args.get('author_id', type=int)
    vtuber_id = request.args.get('vtuber_id', type=int)
    tag = request.args.get('tag')
    clips = clip_service.get_clips(author_id=author_id, vtuber_id=vtuber_id, tag=tag, skip=0, limit=ADMIN_LIST_LIMIT)
    all_authors = clip_service.get_clip_authors(skip=0, limit=ADMIN_LIST_LIMIT)
    all_vtubers = vtuber_service.get_vtubers(skip=0, limit=ADMIN_LIST_LIMIT)
    all_songs = song_service.get_songs(skip=0, limit=2000)
    return render_template('admin/clips.html', 
                           clips=clips, 
                           all_authors=all_authors, 
                           all_vtubers=all_vtubers, 
                           all_songs=all_songs,
                           selected_author=author_id,
                           selected_vtuber=vtuber_id,
                           selected_tag=tag)

@admin_bp.route('/clips/create', methods=['POST'])
def create_clip():
    data = request.form.to_dict()
    vtuber_ids = request.form.getlist('vtuber_ids[]', type=int)
    data['vtuber_ids'] = vtuber_ids
    if 'song_id' in data and not data['song_id']:
        data['song_id'] = None
    if 'author_id' in data and not data['author_id']:
        data['author_id'] = None
    try:
        clip_service.create_clip(data)
        flash('切片建立成功！', 'success')
    except Exception as e:
        flash(f'建立失敗: {e}', 'error')
    return redirect_with_args('admin.list_clips')

@admin_bp.route('/clips/<int:id>/edit', methods=['POST'])
def edit_clip(id):
    data = request.form.to_dict()
    vtuber_ids = request.form.getlist('vtuber_ids[]', type=int)
    data['vtuber_ids'] = vtuber_ids
    if 'song_id' in data and not data['song_id']:
        data['song_id'] = None
    if 'author_id' in data and not data['author_id']:
        data['author_id'] = None
    try:
        clip_service.update_clip(id, data)
        flash('切片資料已更新！', 'success')
    except Exception as e:
        flash(f'更新失敗: {e}', 'error')
    return redirect_with_args('admin.list_clips')

@admin_bp.route('/clips/<int:id>/delete', methods=['POST'])
def delete_clip(id):
    try:
        clip_service.delete_clip(id)
        flash('切片已刪除！', 'success')
    except Exception as e:
        flash(f'刪除失敗: {e}', 'error')
    return redirect_with_args('admin.list_clips')

@admin_bp.route('/clips/import', methods=['POST'])
def import_clips():
    selected_video_ids = request.form.getlist('selected')
    if not selected_video_ids:
        flash('未選擇任何切片進行匯入。', 'warning')
        return redirect_with_args('admin.list_clip_authors')

    items_to_import = []
    for vid in selected_video_ids:
        title = request.form.get(f'title_{vid}')
        tags = request.form.get(f'tags_{vid}')
        author_id = request.form.get(f'author_id_{vid}', type=int)
        song_id = request.form.get(f'song_id_{vid}', type=int)
        vtuber_ids = request.form.getlist(f'vtuber_ids_{vid}[]', type=int)
        pub_date = request.form.get(f'published_at_{vid}')

        items_to_import.append({
            "video_id": vid,
            "title": title,
            "tags": tags,
            "author_id": author_id,
            "song_id": song_id if song_id else None,
            "vtuber_ids": vtuber_ids,
            "published_at": pub_date if pub_date else None
        })

    try:
        clip_service.import_clips(items_to_import)
        flash(f'成功批次匯入 {len(items_to_import)} 筆切片資料！', 'success')
    except Exception as e:
        flash(f'匯入失敗: {e}', 'error')
        
    return redirect_with_args('admin.list_clips')

@admin_bp.route('/clips/bulk_delete', methods=['POST'])
def bulk_delete_clips():
    try:
        if request.is_json:
            ids = request.get_json().get('ids', [])
        else:
            ids_str = request.form.get('ids', '[]')
            ids = json.loads(ids_str)
            
        count = clip_service.bulk_delete_clips(ids)
        if request.is_json:
            return jsonify({'success': True, 'count': count})
        flash(f'已成功刪除 {count} 部切片！', 'success')
    except Exception as e:
        if request.is_json:
            return jsonify({'success': False, 'error': str(e)})
        flash(f'批次刪除失敗: {e}', 'error')
    return redirect_with_args('admin.list_clips')

@admin_bp.route('/clips/bulk_edit', methods=['POST'])
def bulk_edit_clips():
    try:
        data = request.get_json() if request.is_json else request.form.to_dict()
        ids = data.get('ids', [])
        if isinstance(ids, str):
            ids = json.loads(ids)
            
        if not ids:
            return jsonify({'success': False, 'error': '未選擇任何切片'})
            
        count = clip_service.bulk_update_clips(ids, data)
        return jsonify({'success': True, 'count': count})
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)})
