import './styles/main.css';
import { STORAGE_LAST_REPORT_KEY, STORAGE_REMEMBER_KEY, STORAGE_THEME_KEY } from './js/config.js';
import { state } from './js/state.js';
import {
  initScrollReveals,
  refreshIcons,
  syncAllSlidingIndicators,
  syncSidebarIndicator,
  syncMobileDockIndicator,
} from './js/utils.js';
import { bindAiEvents, renderAiAdvisorUi, renderAiChatUi, updateAiConnectionUi } from './js/aiAdvisor.js';
import { fetchLiveHolidays, renderRadarCampaigns, tickClock } from './js/radar.js';
import { activateReport, bindEvents } from './js/ui.js';

function isZoomableChartTarget(target) {
  return Boolean(
    target &&
      typeof target.closest === 'function' &&
      target.closest('#trendChart, #timePatternChart, #timeChart, [data-chart-zoom="true"]')
  );
}

function initTouchZoomGuards() {
  const preventGesture = (e) => e.preventDefault();
  document.addEventListener('gesturestart', preventGesture, { passive: false });
  document.addEventListener('gesturechange', preventGesture, { passive: false });
  document.addEventListener('gestureend', preventGesture, { passive: false });

  document.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches && e.touches.length > 1 && !isZoomableChartTarget(e.target)) {
        e.preventDefault();
      }
    },
    { passive: false }
  );
}

function initApp() {
  // Default to Matte Obsidian Dark Mode unless user explicitly chose 'light'
  let isDark = true;
  try {
    isDark = localStorage.getItem(STORAGE_THEME_KEY) !== 'light';
  } catch (_) {}
  document.documentElement.classList.toggle('dark', isDark);
  const themeBtn = document.getElementById('btnThemeToggle');
  if (themeBtn) {
    themeBtn.innerHTML = `<i id="themeIcon" data-lucide="${isDark ? 'sun' : 'moon'}" class="w-4 h-4 theme-swap"></i>`;
  }

  refreshIcons();
  initTouchZoomGuards();
  bindEvents();
  bindAiEvents();
  updateAiConnectionUi();
  renderAiAdvisorUi();
  renderAiChatUi();
  renderRadarCampaigns();
  fetchLiveHolidays();
  initScrollReveals();

  requestAnimationFrame(() => {
    syncSidebarIndicator('overview');
    syncMobileDockIndicator('overview');
    syncAllSlidingIndicators();
  });

  window.addEventListener('resize', () => {
    syncSidebarIndicator(state.activeTab);
    syncMobileDockIndicator(state.activeTab);
    syncAllSlidingIndicators();
  });

  // Pause idle CSS pulses when page is hidden (Android WebView battery/GPU friendly)
  const syncVis = () => {
    document.documentElement.classList.toggle('is-page-hidden', document.visibilityState === 'hidden');
  };
  document.addEventListener('visibilitychange', syncVis);
  syncVis();

  if (state.clockInterval) clearInterval(state.clockInterval);
  state.clockInterval = setInterval(tickClock, 1000);

  try {
    if (localStorage.getItem(STORAGE_REMEMBER_KEY) === 'true') {
      const saved = localStorage.getItem(STORAGE_LAST_REPORT_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.headers?.length && parsed?.matrix?.length) {
          activateReport(parsed.headers, parsed.matrix, parsed.fileName, null, false);
        }
      }
    }
  } catch (_) {}
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
