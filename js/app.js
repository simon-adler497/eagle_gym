// Eagle Gym — Haupt-Router, Theme-Controller, Live-Banner, Sync-Status & Toast-Engine

import { store } from './store.js';
import { renderHomeView } from './views/homeView.js';
import { cleanupNutritionView, renderNutritionView } from './views/nutritionView.js';
import { formatStopwatch, renderWorkoutView } from './views/workoutView.js';
import { renderCalendarView } from './views/calendarView.js';
import { renderHealthView } from './views/healthView.js';
import { destroyProgressCharts, renderProgressView } from './views/progressView.js';
import { renderSettingsView } from './views/settingsView.js';
import { renderCoachDrawer, toggleCoachDrawer } from './components/aiCoachDrawer.js';

let currentView = 'home';
let viewParams = {};
let bannerTimer = null;

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(-6px)';
    el.style.transition = 'all 0.2s';
    setTimeout(() => el.remove(), 220);
  }, 3200);
}

function applyTheme(theme) {
  const t = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', t);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', t === 'light' ? '#F3F5F9' : '#08090D');

  const iconName = t === 'dark' ? 'sun' : 'moon';
  ['theme-toggle-desktop', 'theme-toggle-mobile'].forEach((id) => {
    const btn = document.getElementById(id);
    if (btn) btn.innerHTML = `<i data-lucide="${iconName}"></i>`;
  });
}

function toggleTheme() {
  const next = store.state.profile.theme === 'dark' ? 'light' : 'dark';
  store.updateProfile({ theme: next });
  applyTheme(next);
  if (window.lucide) window.lucide.createIcons();
}

function updateSyncBadges() {
  const fb = store.state.firebase;
  const pill = document.getElementById('sidebar-sync-pill');
  const mobBtn = document.getElementById('mobile-sync-btn');

  let dotClass = '';
  let text = 'Lokal gespeichert';
  if (fb.status === 'synced') {
    dotClass = 'synced';
    text = fb.user?.email ? `Cloud: ${fb.user.email.split('@')[0]}` : 'Cloud Live-Sync';
  } else if (fb.status === 'signed_out') {
    dotClass = 'warning';
    text = 'Cloud: Bitte anmelden';
  } else if (fb.status === 'connecting') {
    dotClass = 'warning';
    text = 'Verbinde Cloud...';
  } else if (fb.status === 'error') {
    dotClass = 'error';
    text = 'Cloud-Fehler';
  }

  if (pill) {
    pill.innerHTML = `<span class="sync-dot ${dotClass}"></span><span class="sync-text">${text}</span>`;
  }
  if (mobBtn) {
    mobBtn.innerHTML = `<span class="sync-dot ${dotClass}"></span>`;
    mobBtn.title = text;
  }
}

function updateLiveWorkoutBanner() {
  const banner = document.getElementById('live-workout-banner');
  const active = store.state.activeWorkout;
  if (!banner) return;

  if (active && currentView !== 'workout') {
    banner.classList.remove('hidden');
    document.getElementById('live-banner-title').textContent = `Live: ${active.title}`;
    document.getElementById('live-banner-timer').textContent = formatStopwatch(active.startedAt);
    if (!bannerTimer) {
      bannerTimer = setInterval(() => {
        if (store.state.activeWorkout && currentView !== 'workout') {
          const el = document.getElementById('live-banner-timer');
          if (el) el.textContent = formatStopwatch(store.state.activeWorkout.startedAt);
        } else {
          clearInterval(bannerTimer);
          bannerTimer = null;
        }
      }, 1000);
    }
  } else {
    banner.classList.add('hidden');
    if (bannerTimer) {
      clearInterval(bannerTimer);
      bannerTimer = null;
    }
  }
}

function updateNavActive() {
  document.querySelectorAll('[data-nav]').forEach((el) => {
    if (el.classList.contains('nav-item') || el.classList.contains('bottom-nav-item')) {
      el.classList.toggle('active', el.dataset.nav === currentView);
    }
  });
}

const ctx = {
  navigate(view, params = {}) {
    if (currentView === 'nutrition' && view !== 'nutrition') cleanupNutritionView();
    if (currentView === 'progress' && view !== 'progress') destroyProgressCharts();
    currentView = view;
    viewParams = params;
    window.scrollTo({ top: 0, behavior: 'instant' });
    render();
  },
  rerender() {
    render();
  },
  toast: showToast,
  toggleTheme
};

function render() {
  applyTheme(store.state.profile.theme);
  updateSyncBadges();
  updateNavActive();
  updateLiveWorkoutBanner();

  const container = document.getElementById('view-container');
  if (!container) return;

  const viewCtx = { ...ctx, ...viewParams };
  viewParams = {};

  switch (currentView) {
    case 'workout':
      renderWorkoutView(container, viewCtx);
      break;
    case 'calendar':
      renderCalendarView(container, viewCtx);
      break;
    case 'nutrition':
      renderNutritionView(container, viewCtx);
      break;
    case 'health':
      renderHealthView(container, viewCtx);
      break;
    case 'progress':
      renderProgressView(container, viewCtx);
      break;
    case 'settings':
      renderSettingsView(container, viewCtx);
      break;
    case 'home':
    default:
      renderHomeView(container, viewCtx);
      break;
  }

  // Bind any dynamic [data-nav] links rendered inside views
  container.querySelectorAll('[data-nav]').forEach((el) => {
    el.addEventListener('click', () => ctx.navigate(el.dataset.nav));
  });

  if (window.lucide) window.lucide.createIcons();
}

// Global Navigation & Controls
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.sidebar [data-nav], .mobile-header [data-nav], .bottom-nav [data-nav]').forEach((el) => {
    el.addEventListener('click', () => ctx.navigate(el.dataset.nav));
  });

  document.getElementById('theme-toggle-desktop')?.addEventListener('click', toggleTheme);
  document.getElementById('theme-toggle-mobile')?.addEventListener('click', toggleTheme);

  document.getElementById('live-workout-banner')?.addEventListener('click', () => {
    ctx.navigate('workout', { forceLive: true });
  });

  document.getElementById('ai-coach-fab')?.addEventListener('click', () => {
    toggleCoachDrawer(undefined, ctx);
  });
  document.getElementById('mobile-coach-btn')?.addEventListener('click', () => {
    toggleCoachDrawer(undefined, ctx);
  });

  // Subscribe store updates -> re-render
  store.subscribe(() => {
    render();
    renderCoachDrawer(ctx);
  });

  // Init Firebase if configured & render immediately
  store.initFirebase();
  render();

  // Register PWA Service Worker (works on HTTPS & localhost)
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
});
