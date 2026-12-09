"""後台：活動／里程碑"""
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

# --- Activities ---
@admin_bp.route('/activities')
def list_activities():
    activities = activity_service.get_activities(skip=0, limit=ADMIN_LIST_LIMIT)
    vtubers = vtuber_service.get_vtubers(skip=0, limit=ADMIN_LIST_LIMIT)
    return render_template('admin/activities.html', activities=activities, all_vtubers=vtubers)

@admin_bp.route('/activities/create', methods=['GET', 'POST'])
def create_activity():
    if request.method == 'POST':
        data = request.form.to_dict()
        activity_service.create_activity(data)
        flash('Activity created successfully', 'success')
        return redirect_with_args('admin.list_activities')
    activities = activity_service.get_activities(skip=0, limit=ADMIN_LIST_LIMIT)
    vtubers = vtuber_service.get_vtubers(skip=0, limit=ADMIN_LIST_LIMIT)
    return render_template('admin/activities.html', activities=activities, all_vtubers=vtubers)

@admin_bp.route('/activities/<int:id>/edit', methods=['GET', 'POST'])
def edit_activity(id):
    activity = activity_service.get_activity(id)
    if request.method == 'POST':
        data = request.form.to_dict()
        activity_service.update_activity(id, data)
        flash('Activity updated successfully', 'success')
        return redirect_with_args('admin.list_activities')
    activities = activity_service.get_activities(skip=0, limit=ADMIN_LIST_LIMIT)
    vtubers = vtuber_service.get_vtubers(skip=0, limit=ADMIN_LIST_LIMIT)
    return render_template('admin/activities.html', activities=activities, all_vtubers=vtubers, item=activity)

@admin_bp.route('/activities/<int:id>/delete', methods=['POST'])
def delete_activity(id):
    activity_service.delete_activity(id)
    flash('Activity deleted successfully', 'success')
    return redirect_with_args('admin.list_activities')
