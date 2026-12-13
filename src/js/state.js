export function createDefaultFilters() {
  return {
    dateFrom: '',
    dateTo: '',
    status: 'ALL',
    shop: 'ALL',
    contentType: 'ALL',
    preset: 'ALL',
  };
}

export const state = {
  hasData: false,
  fileName: '',
  rawHeaders: [],
  rawMatrix: [],
  colMap: {},
  quality: null,
  records: [],
  filteredRecords: [],
  activeTab: 'overview',
  filters: createDefaultFilters(),
  trendMetric: 'commission',
  trendGranularity: 'day',
  timePatternMode: 'hour',
  productChartMetric: 'units',
  productSearch: '',
  orderSearch: '',
  orderSort: 'date_desc',
  orderPage: 1,
  orderPageSize: 18,
  charts: {},
  animFrames: {},
  recommendations: [],
  holidays: [],
  promoEvents: [],
  radarFilter: 'ALL',
  clockInterval: null,
  aiAuditMarkdown: '',
  aiAuditFinishReason: '',
  aiAuditMeta: null,
  aiAuditFilterSig: '',
  aiAuditCache: {},
  aiChatHistory: [],
  aiLoading: false,
  aiChatLoading: false,
  aiError: '',
  aiErrorNeedsSettings: false,
};

export function resetAiStateData() {
  state.aiAuditMarkdown = '';
  state.aiAuditFinishReason = '';
  state.aiAuditMeta = null;
  state.aiAuditFilterSig = '';
  state.aiAuditCache = {};
  state.aiChatHistory = [];
  state.aiLoading = false;
  state.aiChatLoading = false;
  state.aiError = '';
  state.aiErrorNeedsSettings = false;
}

export function resetReportStateData() {
  Object.keys(state.charts).forEach((k) => {
    if (state.charts[k]) {
      state.charts[k].destroy();
      delete state.charts[k];
    }
  });
  Object.keys(state.animFrames).forEach((k) => cancelAnimationFrame(state.animFrames[k]));
  state.animFrames = {};
  state.hasData = false;
  state.fileName = '';
  state.rawHeaders = [];
  state.rawMatrix = [];
  state.colMap = {};
  state.quality = null;
  state.records = [];
  state.filteredRecords = [];
  state.recommendations = [];
  state.filters = createDefaultFilters();
  state.productSearch = '';
  state.orderSearch = '';
  state.orderPage = 1;
  resetAiStateData();
}
