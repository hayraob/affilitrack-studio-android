import './styles/main.css';
import { STORAGE_LAST_REPORT_KEY, STORAGE_REMEMBER_KEY, STORAGE_THEME_KEY } from './js/config.js';
import { state } from './js/state.js';
import { refreshIcons } from './js/utils.js';
import { bindAiEvents, renderAiAdvisorUi, renderAiChatUi, updateAiConnectionUi } from './js/aiAdvisor.js';
import { fetchLiveHolidays, renderRadarCampaigns, tickClock } from './js/radar.js';
import { activateReport, bindEvents } from './js/ui.js';

function initApp() {
  try {
    if (localStorage.getItem(STORAGE_THEME_KEY) === 'dark') {
      document.documentElement.classList.add('dark');
      const btn = document.getElementById('btnThemeToggle');
      if (btn) btn.innerHTML = '<i id="themeIcon" data-lucide="sun" class="w-4 h-4"></i>';
    }
  } catch (_) {}

  refreshIcons();
  bindEvents();
  bindAiEvents();
  updateAiConnectionUi();
  renderAiAdvisorUi();
  renderAiChatUi();
  renderRadarCampaigns();
  fetchLiveHolidays();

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
