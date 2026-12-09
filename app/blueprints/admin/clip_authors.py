"""後台：剪輯師管理"""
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

# --- Clip Authors (剪輯創作者) ---
@admin_bp.route('/clip_authors')
def list_clip_authors():
    authors = clip_service.get_clip_authors(skip=0, limit=ADMIN_LIST_LIMIT)
    for a in authors:
        a.clips_count = len(a.clips)
    return render_template('admin/clip_authors.html', authors=authors)

@admin_bp.route('/clip_authors/create', methods=['POST'])
def create_clip_author():
    data = request.form.to_dict()
    try:
        clip_service.create_clip_author(data)
        flash('剪輯創作者新增成功！', 'success')
    except Exception as e:
        flash(f'新增失敗: {e}', 'error')
    return redirect_with_args('admin.list_clip_authors')

@admin_bp.route('/clip_authors/<int:id>/edit', methods=['POST'])
def edit_clip_author(id):
    data = request.form.to_dict()
    try:
        clip_service.update_clip_author(id, data)
        flash('剪輯創作者資料已更新！', 'success')
    except Exception as e:
        flash(f'更新失敗: {e}', 'error')
    return redirect_with_args('admin.list_clip_authors')

@admin_bp.route('/clip_authors/<int:id>/delete', methods=['POST'])
def delete_clip_author(id):
    try:
        clip_service.delete_clip_author(id)
        flash('剪輯創作者已刪除！', 'success')
    except Exception as e:
        flash(f'刪除失敗: {e}', 'error')
    return redirect_with_args('admin.list_clip_authors')

@admin_bp.route('/clip_authors/<int:id>/sync', methods=['POST'])
def sync_clip_author(id):
    try:
        pending_clips = clip_service.fetch_and_tag_clips(id, limit=50)
        author = clip_service.get_clip_author(id)
        all_vtubers = vtuber_service.get_vtubers(skip=0, limit=ADMIN_LIST_LIMIT)
        all_songs = song_service.get_songs(skip=0, limit=2000)
        flash(f'已成功從 YouTube 抓取 {len(pending_clips)} 部待審核影片！', 'success')
        return render_template('admin/clips_pending.html', 
                               author=author,
                               author_name=author.name if author else '',
                               pending_clips=pending_clips, 
                               all_vtubers=all_vtubers, 
                               all_songs=all_songs)
    except Exception as e:
        flash(f'爬取失敗: {e}', 'error')
        return redirect_with_args('admin.list_clip_authors')

@admin_bp.route('/clips/fetch_info', methods=['GET'])
def clips_fetch_info():
    url = request.args.get('url', '').strip()
    if not url:
        return jsonify({"success": False, "error": "請先輸入 YouTube 網址或影片 ID"})
    try:
        info = youtube_service.fetch_single_video_info(url)
        if not info:
            return jsonify({"success": False, "error": "無法獲取影片資訊，請檢查網址"})
            
        title = info.get("title", "")
        
        # 1. 智慧標籤
        tag_rules = {
            '歌唱': ['歌回', '歌枠', '唱了', 'Singing', 'Cover', '唱歌', '歌ってみた', 'cover'],
            '連動': ['連動', '合作', 'Collab', 'collab', 'ft.', 'feat'],
            '雜談': ['雜談', '聊', 'Talk', 'talk', '閒聊'],
            'ASMR': ['ASMR', 'asmr'],
            '迷因': ['迷因', '梗', 'Meme', 'meme', 'Shorts', 'shorts'],
            '遊戲': ['遊戲', 'Game', 'game', 'Minecraft', 'APEX', 'Apex', 'FF14', '原神', 'マイクラ', 'ゲーム']
        }
        detected_tags = [t_name for t_name, kws in tag_rules.items() if any(kw in title for kw in kws)]
        
        # 2. 智慧主播識別
        all_vtubers = vtuber_service.get_vtubers(skip=0, limit=ADMIN_LIST_LIMIT)
        detected_vtuber_ids = []
        for v in all_vtubers:
            names = [n for n in [v.name_main, v.name_ja, v.name_zh, v.name_romaji] if n]
            if any(n in title for n in names):
                detected_vtuber_ids.append(v.id)

        # 3. 智慧歌曲識別
        all_songs = song_service.get_songs(skip=0, limit=2000)
        detected_song_id = None
        for s in all_songs:
            song_titles = [t for t in [s.title_main, s.title_ja, s.title_zh, s.title_romaji] if t]
            if any(t in title for t in song_titles):
                detected_song_id = s.id
                break

        # 4. 智慧作者 (Clipper) 識別與自動建立
        channel_id = info.get("channel_id")
        channel_name = info.get("channel_name")
        detected_author_id = None
        detected_author_name = ""

        if channel_id or channel_name:
            all_authors = clip_service.get_clip_authors(skip=0, limit=ADMIN_LIST_LIMIT)
            for a in all_authors:
                if (channel_id and a.youtube_channel_id == channel_id) or (channel_name and a.name == channel_name):
                    detected_author_id = a.id
                    detected_author_name = a.name
                    break
            
            # 若資料庫中尚未有該作者，自動為使用者建立！
            if not detected_author_id and channel_name:
                try:
                    new_author = clip_service.create_clip_author({
                        "name": channel_name,
                        "youtube_channel_id": channel_id,
                        "channel_url": f"https://www.youtube.com/channel/{channel_id}" if channel_id else ""
                    })
                    detected_author_id = new_author.id
                    detected_author_name = new_author.name
                except Exception:
                    pass

        pub_date = None
        if info.get("published_at"):
            pub_date = info["published_at"].strftime('%Y-%m-%d')

        return jsonify({
            "success": True,
            "data": {
                "video_id": info.get("video_id"),
                "title": title,
                "published_at": pub_date,
                "tags": ",".join(detected_tags) if detected_tags else "",
                "detected_vtuber_ids": detected_vtuber_ids,
                "detected_song_id": detected_song_id,
                "detected_author_id": detected_author_id,
                "detected_author_name": detected_author_name
            }
        })
    except Exception as e:
        return jsonify({"success": False, "error": str(e)})

@admin_bp.route('/clip_authors/fetch_info', methods=['GET'])
def clip_authors_fetch_info():
    url = request.args.get('url', '').strip()
    if not url:
        return jsonify({"success": False, "error": "請先輸入 YouTube 頻道網址、影片網址或頻道 ID"})
    try:
        info = youtube_service.fetch_single_channel_info(url)
        if not info:
            return jsonify({"success": False, "error": "無法獲取頻道資訊，請檢查網址"})
        return jsonify({"success": True, "data": info})
    except Exception as e:
        return jsonify({"success": False, "error": str(e)})
