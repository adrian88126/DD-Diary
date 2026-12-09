import json

from flask import render_template, request, redirect, make_response, Response
from app.blueprints.main import main_bp
from app.services.vtuber_service import get_vtubers
from app.services.artist_service import get_active_artist_count, get_artist_catalog_data
from app.services.share_service import get_recent_singing_streams, get_song_search_index

from app.models.song import Song
from app.models.record import SingingRecord
from app.models.video import Video
from app.extensions import db

@main_bp.route('/')
def lobby():
    vtubers = get_vtubers(skip=0, limit=1000)
    total_songs = db.session.query(Song).count()
    total_records = db.session.query(SingingRecord).count()
    total_videos = db.session.query(Video).count()
    total_artists = get_active_artist_count()
    return render_template('main/lobby.html', 
                           vtubers=vtubers,
                           total_songs=total_songs,
                           total_records=total_records,
                           total_videos=total_videos,
                           total_artists=total_artists,
                           recent_streams=get_recent_singing_streams())

@main_bp.route('/song_index.js')
def song_index_js():
    """首頁跨主播搜歌索引（與靜態打包的 static/data/song_index.js 相同格式，首頁搜尋時才載入）。"""
    payload = json.dumps(get_song_search_index(), ensure_ascii=False, separators=(",", ":"))
    return Response(f"window.SONG_SEARCH_INDEX = {payload};\n", mimetype="application/javascript")

@main_bp.route('/artists')
def artists_catalog():
    catalog_data = get_artist_catalog_data()
    return render_template('main/artists.html', catalog_data=catalog_data)

@main_bp.route('/set_language/<lang>')
def set_language(lang):
    if lang not in ['zh', 'en']:
        lang = 'zh'
    
    # redirect to previous page or lobby
    referer = request.referrer or '/'
    resp = make_response(redirect(referer))
    
    # set cookie for 1 year
    resp.set_cookie('lang', lang, max_age=60*60*24*365)
    return resp
