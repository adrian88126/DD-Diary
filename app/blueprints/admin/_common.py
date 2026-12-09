"""後台各模組共用的小工具與常數。"""
from flask import request, redirect, url_for

VALID_VIDEO_TYPES = {'stream_singing', 'stream_other', 'cover_mv', 'original_mv', 'short', 'schedule', 'announcement', 'clip'}


def redirect_with_args(endpoint, **explicit_args):
    """重定向並完整保留目前請求的查詢參數 (search, vtuber_id, _anchor 等)"""
    args = dict(request.args)
    args.update(explicit_args)
    args = {k: v for k, v in args.items() if v is not None}
    return redirect(url_for(endpoint, **args))
