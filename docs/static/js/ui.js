// app/static/js/ui.js

function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;

  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('fade-out');
    toast.addEventListener('animationend', () => {
      toast.remove();
    });
  }, 3000);
}

function formatSeconds(seconds) {
  if (!seconds || isNaN(seconds)) return "00:00";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

document.addEventListener('DOMContentLoaded', () => {
  // Theme Toggle
  const themeToggle = document.getElementById('theme-toggle');
  const html = document.documentElement;
  
  const savedTheme = localStorage.getItem('theme');
  if (savedTheme) {
    html.setAttribute('data-theme', savedTheme);
  }

  if (themeToggle) {
    themeToggle.addEventListener('click', () => {
      const currentTheme = html.getAttribute('data-theme') || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
      const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
      html.setAttribute('data-theme', newTheme);
      localStorage.setItem('theme', newTheme);
    });
  }

  // Mobile Menu
  const hamburger = document.querySelector('.hamburger');
  const navLinks = document.querySelector('.nav-links');
  if (hamburger && navLinks) {
    hamburger.addEventListener('click', () => {
      navLinks.classList.toggle('active');
    });
  }

  // Lazy load images
  if ('IntersectionObserver' in window) {
    const imgObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          const img = entry.target;
          if (img.dataset.src) {
            img.src = img.dataset.src;
            img.removeAttribute('data-src');
          }
          observer.unobserve(img);
        }
      });
    });

    document.querySelectorAll('img[data-src]').forEach(img => {
      imgObserver.observe(img);
    });
  }
});

function openDrawer(drawerId) {
  const drawer = document.getElementById(drawerId);
  if (drawer) {
    drawer.classList.add('open');
  }
}

function closeDrawer(drawerId) {
  const drawer = document.getElementById(drawerId);
  if (drawer) {
    drawer.classList.remove('open');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('[data-drawer-target]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const targetId = btn.getAttribute('data-drawer-target');
      openDrawer(targetId);
    });
  });

  document.querySelectorAll('.drawer-close').forEach(btn => {
    btn.addEventListener('click', () => {
      const drawer = btn.closest('.drawer');
      if (drawer) {
        drawer.classList.remove('open');
      }
    });
  });
});

/**
 * i18n Translation helper
 * @param {string} key 
 * @returns {string} translated text
 */
function _(key) {
    if (window.I18N && window.I18N[key]) {
        return window.I18N[key];
    }
    return key;
}

/**
 * Translate, then fill {placeholders}: _f('{n} songs total', { n: 5 })
 * Values are inserted as-is; escape them first when the result goes into HTML.
 */
function _f(key, params) {
    let text = _(key);
    if (params) {
        Object.keys(params).forEach(name => {
            text = text.split('{' + name + '}').join(String(params[name]));
        });
    }
    return text;
}

// Keyboard activation for accessible role="button" and role="tab" elements
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const target = e.target;
  if (!target || typeof target.matches !== 'function') return;
  if (target.matches('[role="button"][tabindex="0"], [role="tab"][tabindex="0"]')) {
    if (e.key === ' ') e.preventDefault();
    target.click();
  }
});

// Make it global for easy access in other scripts or inline handlers if needed
window._ = _;
window._f = _f;
window.showToast = showToast;
window.formatSeconds = formatSeconds;
window.openDrawer = openDrawer;
window.closeDrawer = closeDrawer;
