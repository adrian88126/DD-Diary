import hmac
import time
from urllib.parse import urlparse
from flask import render_template, request, redirect, url_for, flash, current_app
from flask_login import login_user, logout_user, login_required, UserMixin
from app.blueprints.auth import auth_bp
from app.extensions import login_manager


def is_safe_redirect_url(target: str) -> bool:
    """僅允許站內相對路徑重新導向，防止 Open Redirect。"""
    if not target or not target.startswith('/') or target.startswith('//') or target.startswith('/\\'):
        return False
    parsed = urlparse(target)
    return not parsed.scheme and not parsed.netloc


def _attempt_store() -> dict:
    """每個 app 實例各自保存登入失敗紀錄（{ip: [失敗時間戳, ...]}）。"""
    return current_app.extensions.setdefault('login_failures', {})


def _recent_failures(ip: str) -> list:
    window = current_app.config.get('LOGIN_LOCKOUT_SECONDS', 900)
    now = time.monotonic()
    store = _attempt_store()
    recent = [t for t in store.get(ip, []) if now - t < window]
    if recent:
        store[ip] = recent
    else:
        store.pop(ip, None)
    return recent


def _is_locked_out(ip: str) -> bool:
    return len(_recent_failures(ip)) >= current_app.config.get('LOGIN_MAX_ATTEMPTS', 5)


class User(UserMixin):
    def __init__(self, id):
        self.id = id

@login_manager.user_loader
def load_user(user_id):
    if user_id == current_app.config.get('ADMIN_USERNAME'):
        return User(user_id)
    return None

@auth_bp.route('/login', methods=['GET', 'POST'])
def login():
    if request.method == 'POST':
        ip = request.remote_addr or 'unknown'
        if _is_locked_out(ip):
            flash('Too many failed login attempts. Please try again later.', 'error')
            return render_template('auth/login.html'), 429

        username = request.form.get('username')
        password = request.form.get('password')
        
        admin_user = current_app.config.get('ADMIN_USERNAME') or ''
        admin_pass = current_app.config.get('ADMIN_PASSWORD') or ''
        
        if (
            admin_user
            and admin_pass
            and hmac.compare_digest(username or '', admin_user)
            and hmac.compare_digest(password or '', admin_pass)
        ):
            _attempt_store().pop(ip, None)
            user = User(username)
            login_user(user)
            flash('Logged in successfully.', 'success')
            next_page = request.args.get('next', '')
            target = next_page if is_safe_redirect_url(next_page) else url_for('admin.dashboard')
            return redirect(target)
        else:
            _attempt_store().setdefault(ip, []).append(time.monotonic())
            flash('Invalid username or password', 'error')
            
    return render_template('auth/login.html')

@auth_bp.route('/logout', methods=['POST'])
@login_required
def logout():
    logout_user()
    flash('Logged out successfully.', 'success')
    return redirect(url_for('main.lobby'))
