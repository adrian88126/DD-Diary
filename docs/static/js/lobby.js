// app/static/js/lobby.js (Non-module script for file:/// compatibility)

(function () {
  var currentGalleryIndex = 0;
  var lobbySearchTimer = null;

  function t(key) {
    return typeof window._ === 'function' ? window._(key) : key;
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toggleLobbyView() {
    var layout = document.getElementById('lobby-layout');
    var btn = document.getElementById('view-toggle-btn');
    if (!layout || !btn) return;

    var isScheduleMode = layout.classList.toggle('show-schedule');
    if (isScheduleMode) {
      btn.innerHTML = '<i class="fa-solid fa-users"></i> <span>' + escapeHtml(t('View VTubers')) + '</span>';
      btn.style.setProperty('--pill-accent', 'var(--neon-green)');
    } else {
      btn.innerHTML = '<i class="fa-regular fa-calendar-days"></i> <span>' + escapeHtml(t('View Schedule')) + '</span>';
      btn.style.removeProperty('--pill-accent');
    }
  }

  // ---- 跨主播搜歌：第一次搜尋時才載入歌曲索引 (song_index.js) ----
  var SONG_RESULT_LIMIT = 12;
  var songIndexState = 'idle';
  var songIndexCallbacks = [];

  function ensureSongIndex(callback) {
    if (window.SONG_SEARCH_INDEX) { callback(); return; }
    songIndexCallbacks.push(callback);
    if (songIndexState === 'loading' || !window.SONG_INDEX_URL) return;
    songIndexState = 'loading';
    var script = document.createElement('script');
    script.src = window.SONG_INDEX_URL;
    script.onload = function () {
      songIndexState = 'ready';
      var cbs = songIndexCallbacks; songIndexCallbacks = [];
      cbs.forEach(function (cb) { cb(); });
    };
    script.onerror = function () { songIndexState = 'error'; songIndexCallbacks = []; };
    document.head.appendChild(script);
  }

  function buildPlayUrl(slug, videoId, ts) {
    return (window.LOBBY_SHARE_PREFIX || '/share/') + encodeURIComponent(slug) + (window.LOBBY_SHARE_SUFFIX || '')
      + '?play=' + encodeURIComponent(videoId) + '&t=' + encodeURIComponent(String(ts || 0));
  }

  function renderSongResults(query) {
    var box = document.getElementById('lobby-song-results');
    if (!box) return;
    var q = (query || '').toLowerCase().trim();
    if (!q) { box.hidden = true; box.innerHTML = ''; return; }

    ensureSongIndex(function () {
      // 等索引載入期間使用者可能已改了字，以輸入框目前內容為準
      var input = document.getElementById('lobby-search-input');
      if (!input || input.value.toLowerCase().trim() !== q) return;
      var data = window.SONG_SEARCH_INDEX || { songs: [], vtubers: {} };
      var matches = data.songs.filter(function (s) {
        return (s[0] + ' ' + s[1] + ' ' + s[2]).toLowerCase().indexOf(q) !== -1;
      });
      if (matches.length === 0) {
        box.hidden = false;
        box.innerHTML = '<div class="song-results-empty">' + escapeHtml(t('No songs found')) + '</div>';
        return;
      }
      var rows = matches.slice(0, SONG_RESULT_LIMIT).map(function (s) {
        var chips = s[3].map(function (v) {
          var vt = data.vtubers[v[0]];
          if (!vt) return '';
          return '<a class="song-result-vt" style="--vt-color:' + escapeHtml(vt.color || '#a78bfa') + ';" href="' + escapeHtml(buildPlayUrl(vt.slug, v[2], v[3])) + '" title="' + escapeHtml(t('Play the latest performance')) + '">'
            + '<i class="fa-solid fa-play"></i> ' + escapeHtml(vt.name) + ' <span class="song-result-count">×' + v[1] + '</span></a>';
        }).join('');
        return '<div class="song-result-row"><div class="song-result-info"><div class="song-result-title">' + escapeHtml(s[0]) + '</div>'
          + (s[2] ? '<div class="song-result-artist">' + escapeHtml(s[2]) + '</div>' : '') + '</div>'
          + '<div class="song-result-vts">' + chips + '</div></div>';
      }).join('');
      var more = matches.length > SONG_RESULT_LIMIT
        ? '<div class="song-results-more">' + escapeHtml(t('{n} more songs — type more of the title to narrow down').replace('{n}', String(matches.length - SONG_RESULT_LIMIT))) + '</div>'
        : '';
      box.hidden = false;
      box.innerHTML = '<div class="song-results-header"><i class="fa-solid fa-music"></i> ' + escapeHtml(t('Songs matching "{q}": {n}').replace('{q}', query.trim()).replace('{n}', String(matches.length))) + '</div>' + rows + more;
    });
  }

  function applyLobbySearchFilter(query) {
    renderSongResults(query);
    var normalized = (query || '').toLowerCase().trim();
    document.querySelectorAll('#vtuber-grid-container .vtuber-card').forEach(function (card) {
      var searchText = card.getAttribute('data-search-text') || '';
      card.style.display = searchText.toLowerCase().includes(normalized) ? '' : 'none';
    });

    document.querySelectorAll('#schedule-list .schedule-item-card').forEach(function (card) {
      var searchText = card.getAttribute('data-search-text') || '';
      card.style.display = searchText.toLowerCase().includes(normalized) ? '' : 'none';
    });
  }

  function onLobbySearchInput() {
    var input = document.getElementById('lobby-search-input');
    var clearBtn = document.getElementById('clear-lobby-search-btn');
    var rawQuery = input ? input.value : '';
    var hasQuery = rawQuery.trim().length > 0;

    if (clearBtn) {
      clearBtn.style.display = hasQuery ? 'block' : 'none';
    }

    clearTimeout(lobbySearchTimer);
    lobbySearchTimer = setTimeout(function () {
      applyLobbySearchFilter(rawQuery);
    }, 150);
  }

  function clearLobbySearch() {
    var input = document.getElementById('lobby-search-input');
    var clearBtn = document.getElementById('clear-lobby-search-btn');
    clearTimeout(lobbySearchTimer);
    if (input) {
      input.value = '';
      input.focus();
    }
    if (clearBtn) {
      clearBtn.style.display = 'none';
    }
    applyLobbySearchFilter('');
  }

  function filterScheduleTab(vtuberId, btnEl) {
    document.querySelectorAll('.schedule-tab-btn').forEach(function (btn) {
      btn.classList.remove('active');
    });
    if (btnEl) btnEl.classList.add('active');

    document.querySelectorAll('#schedule-list .schedule-item-card').forEach(function (card) {
      if (vtuberId === 'all') {
        card.style.display = '';
      } else {
        var cardVtId = card.getAttribute('data-vtuber-id');
        card.style.display = (cardVtId === String(vtuberId)) ? '' : 'none';
      }
    });
  }

  function openScheduleGallery(index) {
    var items = window.scheduleGalleryItems || [];
    if (items.length === 0) return;
    currentGalleryIndex = (index + items.length) % items.length;
    var item = items[currentGalleryIndex];

    var img = document.getElementById('schedule-lightbox-img');
    var caption = document.getElementById('schedule-lightbox-caption');
    var modal = document.getElementById('schedule-lightbox-modal');

    if (img && caption && modal) {
      img.src = item.url;
      caption.innerHTML = '<span style="color:var(--neon-purple);">' + escapeHtml(item.name) + '</span> - '
        + escapeHtml(t('Weekly Schedule')) + ' (' + (currentGalleryIndex + 1) + ' / ' + items.length + ')';
      modal.classList.add('active');
    }
  }

  function openScheduleGalleryByVtuberId(vtuberId) {
    var items = window.scheduleGalleryItems || [];
    var index = items.findIndex(function (item) {
      return item.vtuberId === vtuberId;
    });
    if (index !== -1) {
      openScheduleGallery(index);
    }
  }

  function closeScheduleLightbox() {
    var modal = document.getElementById('schedule-lightbox-modal');
    if (modal) modal.classList.remove('active');
  }

  function prevScheduleImage() {
    openScheduleGallery(currentGalleryIndex - 1);
  }

  function nextScheduleImage() {
    openScheduleGallery(currentGalleryIndex + 1);
  }

  document.addEventListener('keydown', function (e) {
    var modal = document.getElementById('schedule-lightbox-modal');
    if (modal && modal.classList.contains('active')) {
      if (e.key === 'ArrowLeft') prevScheduleImage();
      if (e.key === 'ArrowRight') nextScheduleImage();
      if (e.key === 'Escape') closeScheduleLightbox();
    }
  });

  window.toggleLobbyView = toggleLobbyView;
  window.onLobbySearchInput = onLobbySearchInput;
  window.clearLobbySearch = clearLobbySearch;
  window.filterScheduleTab = filterScheduleTab;
  window.openScheduleGalleryByVtuberId = openScheduleGalleryByVtuberId;
  window.openScheduleGallery = openScheduleGallery;
  window.closeScheduleLightbox = closeScheduleLightbox;
  window.prevScheduleImage = prevScheduleImage;
  window.nextScheduleImage = nextScheduleImage;
})();
