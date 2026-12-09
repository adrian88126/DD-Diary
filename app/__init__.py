"""VTSong Database — Flask Application Factory"""
import hashlib
import os

from flask import Flask
from app.config import Config
from app.extensions import db, login_manager, csrf


_WEAK_PASSWORDS = {'admin', 'password', '12345678', '123456', 'changeme', 'qwerty'}


def _warn_admin_credentials(app):
    """啟動時檢查後台帳密：未設定則提示登入已停用，過弱則提示更換。"""
    if app.config.get('TESTING'):
        return
    user = app.config.get('ADMIN_USERNAME') or ''
    password = app.config.get('ADMIN_PASSWORD') or ''
    if not user or not password:
        app.logger.warning('ADMIN_USERNAME / ADMIN_PASSWORD 未設定，後台登入已停用。請在 .env 中設定。')
    elif len(password) < 8 or password.lower() in _WEAK_PASSWORDS or password == user:
        app.logger.warning('ADMIN_PASSWORD 過弱（少於 8 字元、常見密碼或與帳號相同），請在 .env 中更換。')


def create_app(config_class=Config):
    app = Flask(__name__)
    app.config.from_object(config_class)

    # ── 初始化擴充套件 ──
    db.init_app(app)
    login_manager.init_app(app)
    csrf.init_app(app)

    _warn_admin_credentials(app)

    # ── 匯入 ORM Models（確保 SQLAlchemy 註冊） ──
    with app.app_context():
        from app import models  # noqa: F401
        from app.schema import upgrade_schema
        upgrade_schema()

    # ── 註冊 Blueprints ──
    from app.blueprints.main import main_bp
    from app.blueprints.auth import auth_bp
    from app.blueprints.admin import admin_bp
    from app.blueprints.share import share_bp
    from app.blueprints.api import api_bp

    app.register_blueprint(main_bp)
    app.register_blueprint(auth_bp, url_prefix='/auth')
    app.register_blueprint(admin_bp, url_prefix='/admin')
    app.register_blueprint(share_bp, url_prefix='/share')
    app.register_blueprint(api_bp, url_prefix='/api/v1')

    # ── 壓縮 (gzip) ──
    try:
        from flask_compress import Compress
        Compress(app)
    except ImportError:
        pass

    # ── 靜態資源快取 ──
    app.config.setdefault('SEND_FILE_MAX_AGE_DEFAULT', 31536000)

    # ── 註冊 Jinja2 全域工具函式 ──
    @app.template_filter('format_seconds')
    def format_seconds_filter(seconds):
        """秒數 → MM:SS 或 HH:MM:SS"""
        if seconds is None:
            return '00:00'
        seconds = int(seconds)
        h, remainder = divmod(seconds, 3600)
        m, s = divmod(remainder, 60)
        if h > 0:
            return f'{h}:{m:02d}:{s:02d}'
        return f'{m}:{s:02d}'

    _asset_hash_cache = {}

    @app.template_global('asset_url')
    def asset_url(filename):
        """靜態資源網址，附上依檔案內容計算的版本號（內容變更才換網址，可放心長效快取）。"""
        from flask import url_for
        path = os.path.join(app.static_folder, filename)
        try:
            mtime = os.path.getmtime(path)
        except OSError:
            return url_for('static', filename=filename)
        cached = _asset_hash_cache.get(path)
        if not cached or cached[0] != mtime:
            with open(path, 'rb') as f:
                digest = hashlib.md5(f.read()).hexdigest()[:10]
            cached = (mtime, digest)
            _asset_hash_cache[path] = cached
        return url_for('static', filename=filename) + '?v=' + cached[1]

    @app.context_processor
    def inject_globals():
        """注入全域模板變數"""
        from app.i18n import _, get_locale_dict, get_locale
        return {
            'app_name': 'VTSong Database',
            '_': _,
            'current_locale_dict': get_locale_dict(),
            'current_lang': get_locale()
        }

    return app
