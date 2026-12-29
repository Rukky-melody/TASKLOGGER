(function () {
  'use strict';

  const { apiFetch } = window.PPA_API;
  const {
    showToast,
    createModalController,
    clearFieldErrors,
    applyFieldErrors,
    formatDisplayDate,
  } = window.PPA_UI;

  const UNDO_WINDOW_MS = 8000;
  const PAGE_LIMIT = 25;
  const desktopMq = window.matchMedia('(min-width: 768px)');

  const DEFAULT_LAB_TESTS = ['FBC', 'MP', 'Urine MCS', 'Stool MCS', 'LFT', 'E/U/Cr', 'Widal', 'FBS', 'HbA1c'];
  const DEFAULT_SCAN_TYPES = [
    'Abdominopelvic scan',
    'Obstetric scan',
    'TVSS',
    'Thyroid mass',
    'Abdominal scan',
    'Pelvic scan',
    'Breast scan',
    'Prostate scan',
  ];

  const state = {
    today: '',
    q: '',
    type: '',
    status: '',
    date: 'all', // 'all' | 'today' | 'week' | 'YYYY-MM-DD'
    page: 1,
    totalPages: 1,
    total: 0,
    items: [],
    editingId: null,
    labTests: [...DEFAULT_LAB_TESTS],
    scanTypes: [...DEFAULT_SCAN_TYPES],
  };

  let searchTimer = null;
  let openCardMenu = null;
  let loggerPreviousFocus = null;
  const pendingDeletes = new Map(); // id -> timeoutId

  // DOM refs: KPIs & pills
  const kpiTodayEl = document.getElementById('kpi-today');
  const kpiTotalEl = document.getElementById('kpi-total');
  const kpiPendingEl = document.getElementById('kpi-pending');
  const kpiSignedEl = document.getElementById('kpi-signed');
  const kpiButtons = document.querySelectorAll('[data-kpi-filter]');
  const typePillButtons = document.querySelectorAll('[data-type-pill]');

  // DOM refs: Logger
  const loggerHost = document.getElementById('logger-host');
  const loggerForm = document.getElementById('logger-form');
  const loggerAlert = document.getElementById('logger-alert');
  const loggerSubmit = document.getElementById('logger-submit');
  const loggerCloseBtn = document.getElementById('logger-close-btn');
  const fabLogBtn = document.getElementById('fab-log-btn');
  const logPatientInput = document.getElementById('log-patient');
  const logTypeInput = document.getElementById('log-type-input');
  const logTypeChoices = document.querySelectorAll('[data-log-type]');
  const logDateInput = document.getElementById('log-date');
  const logStatusInput = document.getElementById('log-status');
  const logNotesInput = document.getElementById('log-notes');
  const logNotesCount = document.getElementById('log-notes-count');

  // DOM refs: Dynamic detail field panels (Quick Logger)
  const loggerDetailsGi = document.getElementById('logger-details-gi');
  const loggerDetailsLab = document.getElementById('logger-details-lab');
  const loggerDetailsHist = document.getElementById('logger-details-hist');
  const loggerDetailsScan = document.getElementById('logger-details-scan');
  const logSnInput = document.getElementById('log-sn');
  const logGiAgeInput = document.getElementById('log-gi-age');
  const logGiSexInput = document.getElementById('log-gi-sex');
  const logTimeGivenInput = document.getElementById('log-time-given');
  const logLabAgeInput = document.getElementById('log-lab-age');
  const logLabSexInput = document.getElementById('log-lab-sex');
  const logTestTypeInput = document.getElementById('log-test-type');
  const logHistNoInput = document.getElementById('log-hist-no');
  const logUssCodeInput = document.getElementById('log-uss-code');
  const logScanTypeInput = document.getElementById('log-scan-type');

  // DOM refs: Dynamic detail field panels (Edit Modal)
  const editDetailsGi = document.getElementById('edit-details-gi');
  const editDetailsLab = document.getElementById('edit-details-lab');
  const editDetailsHist = document.getElementById('edit-details-hist');
  const editDetailsScan = document.getElementById('edit-details-scan');
  const editSnInput = document.getElementById('edit-sn');
  const editGiAgeInput = document.getElementById('edit-gi-age');
  const editGiSexInput = document.getElementById('edit-gi-sex');
  const editTimeGivenInput = document.getElementById('edit-time-given');
  const editLabAgeInput = document.getElementById('edit-lab-age');
  const editLabSexInput = document.getElementById('edit-lab-sex');
  const editTestTypeInput = document.getElementById('edit-test-type');
  const editHistNoInput = document.getElementById('edit-hist-no');
  const editUssCodeInput = document.getElementById('edit-uss-code');
  const editScanTypeInput = document.getElementById('edit-scan-type');

  // DOM refs: Customisable options chips, datalists & modal
  const labQuickChipsEl = document.getElementById('lab-quick-chips');
  const scanQuickChipsEl = document.getElementById('scan-quick-chips');
  const optionsAlertEl = document.getElementById('options-alert');
  const optTabLab = document.getElementById('opt-tab-lab');
  const optTabScan = document.getElementById('opt-tab-scan');
  const optPanelLab = document.getElementById('opt-panel-lab');
  const optPanelScan = document.getElementById('opt-panel-scan');
  const optLabInput = document.getElementById('opt-lab-input');
  const optLabAdd = document.getElementById('opt-lab-add');
  const optLabList = document.getElementById('opt-lab-list');
  const optScanInput = document.getElementById('opt-scan-input');
  const optScanAdd = document.getElementById('opt-scan-add');
  const optScanList = document.getElementById('opt-scan-list');
  const optionsResetBtn = document.getElementById('options-reset-btn');
  const optionsSaveBtn = document.getElementById('options-save-btn');

  let draftLabTests = [];
  let draftScanTypes = [];

  // DOM refs: Toolbar & Filters
  const searchInput = document.getElementById('search-input');
  const searchClearBtn = document.getElementById('search-clear-btn');
  const openFiltersBtn = document.getElementById('open-filters-btn');
  const filterActiveBadge = document.getElementById('filter-active-badge');
  const toolbarOverflowBtn = document.getElementById('toolbar-overflow-btn');
  const toolbarOverflowMenu = document.getElementById('toolbar-overflow-menu');
  const mobileExportBtn = document.getElementById('mobile-export-csv');
  const mobileClearFiltersBtn = document.getElementById('mobile-clear-filters');

  const filterTypeSel = document.getElementById('filter-type');
  const filterStatusSel = document.getElementById('filter-status');
  const filterDatePresetSel = document.getElementById('filter-date-preset');
  const filterSpecificDateInput = document.getElementById('filter-specific-date');
  const desktopClearFiltersBtn = document.getElementById('desktop-clear-filters');
  const desktopExportBtn = document.getElementById('desktop-export-csv');

  // DOM refs: Filter bottom sheet
  const filtersSheetForm = document.getElementById('filters-sheet-form');
  const sheetTypeSel = document.getElementById('sheet-filter-type');
  const sheetStatusSel = document.getElementById('sheet-filter-status');
  const sheetDateButtons = document.querySelectorAll('[data-sheet-date]');
  const sheetSpecificDate = document.getElementById('sheet-filter-date');
  const filtersClearBtn = document.getElementById('filters-clear-btn');

  // DOM refs: Logs list & states
  const logsCountLabel = document.getElementById('logs-count-label');
  const logsLoadingEl = document.getElementById('logs-loading');
  const logsErrorEl = document.getElementById('logs-error');
  const logsErrorMsgEl = document.getElementById('logs-error-msg');
  const logsRetryBtn = document.getElementById('logs-retry-btn');
  const logsEmptyEl = document.getElementById('logs-empty');
  const logsEmptyTitleEl = document.getElementById('logs-empty-title');
  const logsEmptyMsgEl = document.getElementById('logs-empty-msg');
  const logsEmptyActionBtn = document.getElementById('logs-empty-action');
  const logCardsEl = document.getElementById('log-cards');
  const logTableWrapEl = document.getElementById('log-table-wrap');
  const logTableBodyEl = document.getElementById('log-table-body');
  const paginationEl = document.getElementById('pagination');
  const pagePrevBtn = document.getElementById('page-prev');
  const pageNextBtn = document.getElementById('page-next');
  const pageInfoEl = document.getElementById('page-info');

  // DOM refs: Edit modal
  const editLogForm = document.getElementById('edit-log-form');
  const editLogAlert = document.getElementById('edit-log-alert');
  const editLogSubmit = document.getElementById('edit-log-submit');
  const editPatient = document.getElementById('edit-patient');
  const editType = document.getElementById('edit-type');
  const editDate = document.getElementById('edit-date');
  const editStatus = document.getElementById('edit-status');
  const editNotes = document.getElementById('edit-notes');

  let sheetDraftDatePreset = 'all';

  // ---------- Modals ----------
  const filtersModal = createModalController(document.getElementById('filters-modal'), {
    onOpen() {
      sheetTypeSel.value = state.type;
      sheetStatusSel.value = state.status;
      if (state.date === 'today' || state.date === 'week' || state.date === 'all') {
        sheetDraftDatePreset = state.date;
        sheetSpecificDate.value = '';
      } else {
        sheetDraftDatePreset = '';
        sheetSpecificDate.value = state.date;
      }
      updateSheetDateButtons();
    },
  });

  const editLogModal = createModalController(document.getElementById('edit-log-modal'), {
    onOpen() {
      editLogAlert.hidden = true;
      clearFieldErrors(editLogForm);
      if (state.today) editDate.max = state.today;
    },
    onClose() {
      state.editingId = null;
    },
  });

  const optionsModal = createModalController(document.getElementById('options-modal'), {
    onOpen() {
      optionsAlertEl.hidden = true;
      draftLabTests = [...state.labTests];
      draftScanTypes = [...state.scanTypes];
      optLabInput.value = '';
      optScanInput.value = '';
      renderOptionEditorList(optLabList, draftLabTests, () => renderOptionEditorList(optLabList, draftLabTests));
      renderOptionEditorList(optScanList, draftScanTypes, () => renderOptionEditorList(optScanList, draftScanTypes));
    },
  });

  function setOptionsTab(tab) {
    const isLab = tab === 'lab';
    optTabLab.setAttribute('aria-selected', String(isLab));
    optTabScan.setAttribute('aria-selected', String(!isLab));
    optPanelLab.hidden = !isLab;
    optPanelScan.hidden = isLab;
  }

  optTabLab.addEventListener('click', () => setOptionsTab('lab'));
  optTabScan.addEventListener('click', () => setOptionsTab('scan'));

  function openOptionsModal(tab = 'lab') {
    setOptionsTab(tab);
    optionsModal.open();
  }

  document.querySelectorAll('[data-open-options]').forEach((btn) => {
    btn.addEventListener('click', () => openOptionsModal(btn.getAttribute('data-open-options')));
  });

  function renderOptionEditorList(container, arr) {
    container.innerHTML = '';
    if (arr.length === 0) {
      const empty = document.createElement('span');
      empty.className = 'field-hint';
      empty.textContent = 'No options yet — add one above.';
      container.appendChild(empty);
      return;
    }
    arr.forEach((label, idx) => {
      const chip = document.createElement('span');
      chip.className = 'option-chip';
      const txt = document.createElement('span');
      txt.textContent = label;
      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'option-chip-remove';
      removeBtn.setAttribute('aria-label', `Remove ${label}`);
      removeBtn.textContent = '×';
      removeBtn.addEventListener('click', () => {
        arr.splice(idx, 1);
        renderOptionEditorList(container, arr);
      });
      chip.append(txt, removeBtn);
      container.appendChild(chip);
    });
  }

  function addDraftOption(input, arr, container) {
    const value = input.value.trim();
    if (!value) return;
    if (arr.length >= 60) {
      optionsAlertEl.textContent = 'You can save up to 60 options per list.';
      optionsAlertEl.hidden = false;
      return;
    }
    if (!arr.some((item) => item.toLowerCase() === value.toLowerCase())) {
      arr.push(value);
      renderOptionEditorList(container, arr);
    }
    optionsAlertEl.hidden = true;
    input.value = '';
    input.focus();
  }

  optLabAdd.addEventListener('click', () => addDraftOption(optLabInput, draftLabTests, optLabList));
  optScanAdd.addEventListener('click', () => addDraftOption(optScanInput, draftScanTypes, optScanList));
  optLabInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addDraftOption(optLabInput, draftLabTests, optLabList);
    }
  });
  optScanInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addDraftOption(optScanInput, draftScanTypes, optScanList);
    }
  });

  optionsResetBtn.addEventListener('click', () => {
    draftLabTests = [...DEFAULT_LAB_TESTS];
    draftScanTypes = [...DEFAULT_SCAN_TYPES];
    renderOptionEditorList(optLabList, draftLabTests);
    renderOptionEditorList(optScanList, draftScanTypes);
    optionsAlertEl.hidden = true;
  });

  optionsSaveBtn.addEventListener('click', async () => {
    optionsAlertEl.hidden = true;
    optionsSaveBtn.disabled = true;
    optionsSaveBtn.textContent = 'Saving...';
    try {
      const data = await apiFetch('/api/user/options', {
        method: 'PUT',
        body: { labTests: draftLabTests, scanTypes: draftScanTypes },
      });
      state.labTests = data.customOptions.labTests;
      state.scanTypes = data.customOptions.scanTypes;
      renderQuickOptions();
      optionsModal.close();
      showToast('Custom options saved.', { type: 'success' });
    } catch (err) {
      optionsAlertEl.textContent = err.message || 'Could not save options.';
      optionsAlertEl.hidden = false;
    } finally {
      optionsSaveBtn.disabled = false;
      optionsSaveBtn.textContent = 'Save Options';
    }
  });

  function renderQuickChipsFor(container, options, inputEl) {
    if (!container) return;
    container.innerHTML = '';
    const current = inputEl.value.trim().toLowerCase();
    options.forEach((opt) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `quick-chip${current === opt.toLowerCase() ? ' is-selected' : ''}`;
      btn.textContent = opt;
      btn.addEventListener('click', () => {
        inputEl.value = opt;
        renderQuickChipsFor(container, options, inputEl);
      });
      container.appendChild(btn);
    });
  }

  function renderQuickOptions() {
    renderQuickChipsFor(labQuickChipsEl, state.labTests, logTestTypeInput);
    renderQuickChipsFor(scanQuickChipsEl, state.scanTypes, logScanTypeInput);
  }

  logTestTypeInput.addEventListener('input', () => {
    renderQuickChipsFor(labQuickChipsEl, state.labTests, logTestTypeInput);
  });
  logScanTypeInput.addEventListener('input', () => {
    renderQuickChipsFor(scanQuickChipsEl, state.scanTypes, logScanTypeInput);
  });

  function updateSheetDateButtons() {
    sheetDateButtons.forEach((btn) => {
      const val = btn.getAttribute('data-sheet-date');
      btn.setAttribute('aria-pressed', String(val === sheetDraftDatePreset));
    });
  }

  // ---------- Mobile logger sheet controller ----------
  function openLoggerSheet() {
    if (desktopMq.matches) {
      logPatientInput.focus();
      return;
    }
    loggerPreviousFocus = document.activeElement;
    loggerHost.classList.add('is-sheet-open');
    document.body.classList.add('modal-open');
    window.requestAnimationFrame(() => logPatientInput.focus());
  }

  function closeLoggerSheet() {
    if (!loggerHost.classList.contains('is-sheet-open')) return;
    loggerHost.classList.remove('is-sheet-open');
    document.body.classList.remove('modal-open');
    if (loggerPreviousFocus && typeof loggerPreviousFocus.focus === 'function') {
      loggerPreviousFocus.focus();
    }
  }

  fabLogBtn.addEventListener('click', openLoggerSheet);
  loggerCloseBtn.addEventListener('click', closeLoggerSheet);
  loggerHost.addEventListener('click', (e) => {
    if (e.target === loggerHost && loggerHost.classList.contains('is-sheet-open')) {
      closeLoggerSheet();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && loggerHost.classList.contains('is-sheet-open')) {
      closeLoggerSheet();
    }
  });
  desktopMq.addEventListener('change', (e) => {
    if (e.matches && loggerHost.classList.contains('is-sheet-open')) {
      loggerHost.classList.remove('is-sheet-open');
      document.body.classList.remove('modal-open');
    }
  });

  // ---------- Logger form behavior ----------
  function syncDetailPanels(resultType, panels) {
    const isGi = resultType === 'Upper GI' || resultType === 'Lower GI';
    const isLab = resultType === 'Laboratory';
    const isHist = resultType === 'Histology' || resultType === 'Cytology';
    const isScan = resultType === 'Scan';
    panels.gi.hidden = !isGi;
    panels.lab.hidden = !isLab;
    panels.hist.hidden = !isHist;
    panels.scan.hidden = !isScan;
  }

  function readLoggerDetails(resultType) {
    if (resultType === 'Upper GI' || resultType === 'Lower GI') {
      return {
        serialNumber: logSnInput.value.trim(),
        age: logGiAgeInput.value.trim(),
        sex: logGiSexInput.value,
        timeGiven: logTimeGivenInput.value.trim(),
      };
    }
    if (resultType === 'Laboratory') {
      return {
        age: logLabAgeInput.value.trim(),
        sex: logLabSexInput.value,
        testType: logTestTypeInput.value.trim(),
      };
    }
    if (resultType === 'Histology' || resultType === 'Cytology') {
      return {
        histologyNumber: logHistNoInput.value.trim(),
      };
    }
    if (resultType === 'Scan') {
      return {
        ussCode: logUssCodeInput.value.trim(),
        scanType: logScanTypeInput.value.trim(),
      };
    }
    return {};
  }

  function clearLoggerDetails() {
    logSnInput.value = '';
    logGiAgeInput.value = '';
    logGiSexInput.value = '';
    logTimeGivenInput.value = '';
    logLabAgeInput.value = '';
    logLabSexInput.value = '';
    logTestTypeInput.value = '';
    logHistNoInput.value = '';
    logUssCodeInput.value = '';
    logScanTypeInput.value = '';
  }

  function readEditDetails(resultType) {
    if (resultType === 'Upper GI' || resultType === 'Lower GI') {
      return {
        serialNumber: editSnInput.value.trim(),
        age: editGiAgeInput.value.trim(),
        sex: editGiSexInput.value,
        timeGiven: editTimeGivenInput.value.trim(),
      };
    }
    if (resultType === 'Laboratory') {
      return {
        age: editLabAgeInput.value.trim(),
        sex: editLabSexInput.value,
        testType: editTestTypeInput.value.trim(),
      };
    }
    if (resultType === 'Histology' || resultType === 'Cytology') {
      return {
        histologyNumber: editHistNoInput.value.trim(),
      };
    }
    if (resultType === 'Scan') {
      return {
        ussCode: editUssCodeInput.value.trim(),
        scanType: editScanTypeInput.value.trim(),
      };
    }
    return {};
  }

  function formatDetailsSummary(log) {
    const d = log.details || {};
    const parts = [];
    if (log.resultType === 'Upper GI' || log.resultType === 'Lower GI') {
      if (d.serialNumber) parts.push(`S/N ${d.serialNumber}`);
      if (d.age) parts.push(d.age);
      if (d.sex) parts.push(d.sex);
      if (d.timeGiven) parts.push(d.timeGiven);
    } else if (log.resultType === 'Laboratory') {
      if (d.testType) parts.push(d.testType);
      if (d.age) parts.push(d.age);
      if (d.sex) parts.push(d.sex);
    } else if (log.resultType === 'Histology' || log.resultType === 'Cytology') {
      if (d.histologyNumber) parts.push(`Hist # ${d.histologyNumber}`);
    } else if (log.resultType === 'Scan') {
      if (d.ussCode) parts.push(d.ussCode);
      if (d.scanType) parts.push(d.scanType);
    }
    return parts.join(' · ');
  }

  function setLoggerType(typeVal) {
    logTypeInput.value = typeVal;
    logTypeChoices.forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.getAttribute('data-log-type') === typeVal));
    });
    syncDetailPanels(typeVal, {
      gi: loggerDetailsGi,
      lab: loggerDetailsLab,
      hist: loggerDetailsHist,
      scan: loggerDetailsScan,
    });
  }

  editType.addEventListener('change', () => {
    syncDetailPanels(editType.value, {
      gi: editDetailsGi,
      lab: editDetailsLab,
      hist: editDetailsHist,
      scan: editDetailsScan,
    });
  });

  logTypeChoices.forEach((btn) => {
    btn.addEventListener('click', () => setLoggerType(btn.getAttribute('data-log-type')));
  });

  logNotesInput.addEventListener('input', () => {
    logNotesCount.textContent = `${logNotesInput.value.length} / 500`;
  });

  // Ctrl/Cmd + Enter submits on desktop
  loggerForm.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      loggerForm.requestSubmit();
    }
  });

  loggerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    loggerAlert.hidden = true;
    clearFieldErrors(loggerForm);

    const payload = {
      patientName: logPatientInput.value.trim(),
      resultType: logTypeInput.value,
      date: logDateInput.value.trim(),
      status: logStatusInput.value,
      details: readLoggerDetails(logTypeInput.value),
      notes: logNotesInput.value.trim(),
    };

    const localErrors = {};
    if (!payload.patientName) {
      localErrors.patientName = ['Patient initials or case ID is required.'];
    }
    if (!payload.resultType) {
      localErrors.resultType = ['Please select a result type.'];
    }
    if (!payload.date) {
      localErrors.date = ['Date is required.'];
    } else if (state.today && payload.date > state.today) {
      localErrors.date = ['Date cannot be in the future.'];
    }
    if (Object.keys(localErrors).length > 0) {
      applyFieldErrors(loggerForm, localErrors);
      const firstErr = loggerForm.querySelector('[aria-invalid="true"]');
      if (firstErr) firstErr.focus();
      return;
    }

    loggerSubmit.disabled = true;
    loggerSubmit.textContent = 'Saving...';
    try {
      await apiFetch('/api/logs', {
        method: 'POST',
        body: payload,
      });

      // Reset fields but keep selected result type & date for rapid logging
      logPatientInput.value = '';
      logNotesInput.value = '';
      logNotesCount.textContent = '0 / 500';
      logStatusInput.value = 'Drafted';
      clearLoggerDetails();
      renderQuickOptions();
      state.page = 1;

      await Promise.all([fetchStats(), fetchLogs()]);
      showToast('Result logged.', { type: 'success' });

      if (loggerHost.classList.contains('is-sheet-open')) {
        closeLoggerSheet();
      } else {
        logPatientInput.focus();
      }
    } catch (err) {
      if (err.fieldErrors) applyFieldErrors(loggerForm, err.fieldErrors);
      loggerAlert.textContent = err.message;
      loggerAlert.hidden = false;
    } finally {
      loggerSubmit.disabled = false;
      loggerSubmit.textContent = 'Save Result';
    }
  });

  // ---------- Query string builder ----------
  function buildFilterParams({ includePaging = true } = {}) {
    const params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.type) params.set('type', state.type);
    if (state.status) params.set('status', state.status);
    if (state.date && state.date !== 'all') params.set('date', state.date);
    if (includePaging) {
      params.set('page', String(state.page));
      params.set('limit', String(PAGE_LIMIT));
    }
    return params;
  }

  function hasActiveFilters() {
    return Boolean(state.q || state.type || state.status || (state.date && state.date !== 'all'));
  }

  function countSheetFilters() {
    let count = 0;
    if (state.type) count += 1;
    if (state.status) count += 1;
    if (state.date && state.date !== 'all') count += 1;
    return count;
  }

  function syncFilterControls() {
    // Search clear button
    searchClearBtn.hidden = !state.q;

    // Desktop selects
    filterTypeSel.value = state.type;
    filterStatusSel.value = state.status;
    if (state.date === 'all' || state.date === 'today' || state.date === 'week') {
      filterDatePresetSel.value = state.date;
      filterSpecificDateInput.hidden = true;
      filterSpecificDateInput.value = '';
    } else {
      filterDatePresetSel.value = 'specific';
      filterSpecificDateInput.hidden = false;
      filterSpecificDateInput.value = state.date;
    }

    const activeCount = countSheetFilters();
    filterActiveBadge.textContent = String(activeCount);
    filterActiveBadge.hidden = activeCount === 0;
    desktopClearFiltersBtn.hidden = !hasActiveFilters();

    // Category pills active state
    typePillButtons.forEach((btn) => {
      const t = btn.getAttribute('data-type-pill');
      const active = state.type === t;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    // KPI cards active state
    kpiButtons.forEach((btn) => {
      const filter = btn.getAttribute('data-kpi-filter');
      let active = false;
      if (filter === 'today') active = state.date === 'today' && !state.status;
      if (filter === 'pending') active = state.status === 'pending';
      if (filter === 'completed') active = state.status === 'completed';
      btn.classList.toggle('is-active', active);
    });
  }

  function clearAllFilters() {
    state.q = '';
    state.type = '';
    state.status = '';
    state.date = 'all';
    state.page = 1;
    searchInput.value = '';
    syncFilterControls();
    fetchLogs();
  }

  // ---------- Stats ----------
  async function fetchStats() {
    try {
      const stats = await apiFetch('/api/logs/stats');
      kpiTodayEl.textContent = String(stats.loggedToday ?? 0);
      kpiTotalEl.textContent = String(stats.totalLogged ?? 0);
      kpiPendingEl.textContent = String(stats.pendingDrafted ?? 0);
      kpiSignedEl.textContent = String(stats.signedPrinted ?? 0);

      document.querySelectorAll('[data-type-count]').forEach((el) => {
        const typeName = el.getAttribute('data-type-count');
        el.textContent = String(stats.byType?.[typeName] ?? 0);
      });
    } catch {
      // Keep last known numbers quietly if stats fail during refresh
    }
  }

  // KPI shortcuts
  kpiButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const filter = btn.getAttribute('data-kpi-filter');
      if (filter === 'today') {
        state.date = state.date === 'today' ? 'all' : 'today';
        state.status = '';
      } else if (filter === 'all') {
        state.date = 'all';
        state.status = '';
        state.type = '';
      } else if (filter === 'pending') {
        state.status = state.status === 'pending' ? '' : 'pending';
      } else if (filter === 'completed') {
        state.status = state.status === 'completed' ? '' : 'completed';
      }
      state.page = 1;
      syncFilterControls();
      fetchLogs();
    });
  });

  // Category pill filter toggle
  typePillButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const typeVal = btn.getAttribute('data-type-pill');
      state.type = state.type === typeVal ? '' : typeVal;
      state.page = 1;
      syncFilterControls();
      fetchLogs();
    });
  });

  // ---------- Toolbar & Filter Listeners ----------
  searchInput.addEventListener('input', () => {
    const val = searchInput.value.trim();
    searchClearBtn.hidden = !searchInput.value;
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      state.q = val;
      state.page = 1;
      syncFilterControls();
      fetchLogs();
    }, 280);
  });

  searchClearBtn.addEventListener('click', () => {
    searchInput.value = '';
    state.q = '';
    state.page = 1;
    syncFilterControls();
    fetchLogs();
    searchInput.focus();
  });

  filterTypeSel.addEventListener('change', () => {
    state.type = filterTypeSel.value;
    state.page = 1;
    syncFilterControls();
    fetchLogs();
  });

  filterStatusSel.addEventListener('change', () => {
    state.status = filterStatusSel.value;
    state.page = 1;
    syncFilterControls();
    fetchLogs();
  });

  filterDatePresetSel.addEventListener('change', () => {
    const val = filterDatePresetSel.value;
    if (val === 'specific') {
      filterSpecificDateInput.hidden = false;
      filterSpecificDateInput.focus();
      if (filterSpecificDateInput.value) {
        state.date = filterSpecificDateInput.value;
        state.page = 1;
        fetchLogs();
      }
    } else {
      filterSpecificDateInput.hidden = true;
      state.date = val;
      state.page = 1;
      syncFilterControls();
      fetchLogs();
    }
  });

  filterSpecificDateInput.addEventListener('change', () => {
    state.date = filterSpecificDateInput.value || 'all';
    state.page = 1;
    syncFilterControls();
    fetchLogs();
  });

  desktopClearFiltersBtn.addEventListener('click', clearAllFilters);

  // Mobile filter sheet
  openFiltersBtn.addEventListener('click', () => filtersModal.open());

  sheetDateButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      sheetDraftDatePreset = btn.getAttribute('data-sheet-date');
      sheetSpecificDate.value = '';
      updateSheetDateButtons();
    });
  });

  sheetSpecificDate.addEventListener('input', () => {
    if (sheetSpecificDate.value) {
      sheetDraftDatePreset = '';
      updateSheetDateButtons();
    }
  });

  filtersClearBtn.addEventListener('click', () => {
    sheetTypeSel.value = '';
    sheetStatusSel.value = '';
    sheetSpecificDate.value = '';
    sheetDraftDatePreset = 'all';
    updateSheetDateButtons();
  });

  filtersSheetForm.addEventListener('submit', (e) => {
    e.preventDefault();
    state.type = sheetTypeSel.value;
    state.status = sheetStatusSel.value;
    if (sheetSpecificDate.value) {
      state.date = sheetSpecificDate.value;
    } else {
      state.date = sheetDraftDatePreset || 'all';
    }
    state.page = 1;
    filtersModal.close();
    syncFilterControls();
    fetchLogs();
  });

  // Mobile toolbar overflow menu
  function closeToolbarOverflow() {
    toolbarOverflowMenu.hidden = true;
    toolbarOverflowBtn.setAttribute('aria-expanded', 'false');
  }

  toolbarOverflowBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = toolbarOverflowMenu.hidden;
    toolbarOverflowMenu.hidden = !open;
    toolbarOverflowBtn.setAttribute('aria-expanded', String(open));
  });

  mobileClearFiltersBtn.addEventListener('click', () => {
    closeToolbarOverflow();
    clearAllFilters();
  });

  function closeOpenCardMenu() {
    if (openCardMenu) {
      openCardMenu.menu.hidden = true;
      openCardMenu.btn.setAttribute('aria-expanded', 'false');
      openCardMenu = null;
    }
  }

  document.addEventListener('click', (e) => {
    if (!toolbarOverflowMenu.hidden && !toolbarOverflowMenu.contains(e.target) && e.target !== toolbarOverflowBtn) {
      closeToolbarOverflow();
    }
    if (openCardMenu && !openCardMenu.menu.contains(e.target) && !openCardMenu.btn.contains(e.target)) {
      closeOpenCardMenu();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeToolbarOverflow();
      closeOpenCardMenu();
    }
  });

  // ---------- CSV Export ----------
  async function exportCsv() {
    const params = buildFilterParams({ includePaging: false });
    const url = `/api/logs/export${params.toString() ? `?${params.toString()}` : ''}`;
    try {
      const res = await fetch(url, {
        method: 'GET',
        credentials: 'same-origin',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      if (res.status === 401) {
        window.location.replace('/login.html');
        return;
      }
      if (!res.ok) {
        throw new Error('Could not export CSV. Please try again.');
      }
      const blob = await res.blob();
      const cd = res.headers.get('content-disposition') || '';
      const match = /filename="([^"]+)"/.exec(cd);
      const filename = match ? match[1] : `ppa-logs-${state.today || 'export'}.csv`;

      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(link.href), 2000);
      showToast(`Exported ${filename}`, { type: 'success' });
    } catch (err) {
      showToast(err.message || 'CSV export failed.', { type: 'error' });
    }
  }

  desktopExportBtn.addEventListener('click', exportCsv);
  mobileExportBtn.addEventListener('click', () => {
    closeToolbarOverflow();
    exportCsv();
  });

  // ---------- Row Actions: Status cycle, Edit, Soft-delete + Undo ----------
  function statusClass(status) {
    return `status-badge status-${String(status || 'drafted').toLowerCase()}`;
  }

  function createStatusButton(log) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = statusClass(log.status);
    btn.textContent = log.status;
    btn.title = 'Click to cycle status';
    btn.setAttribute('aria-label', `Status ${log.status}. Activate to cycle status.`);
    btn.addEventListener('click', () => handleCycleStatus(log, btn));
    return btn;
  }

  async function handleCycleStatus(log, btn) {
    btn.disabled = true;
    try {
      const data = await apiFetch(`/api/logs/${log.id}`, {
        method: 'PATCH',
        body: { cycleStatus: true },
      });
      const updated = data.log;
      state.items = state.items.map((item) => (item.id === updated.id ? updated : item));
      renderLogViews();
      fetchStats();
      showToast(`Status updated to ${updated.status}.`, { type: 'info', duration: 2500 });
    } catch (err) {
      btn.disabled = false;
      showToast(err.message || 'Could not update status.', { type: 'error' });
    }
  }

  function openEditModal(log) {
    closeOpenCardMenu();
    state.editingId = log.id;
    editPatient.value = log.patientName;
    editType.value = log.resultType;
    editDate.value = log.date;
    editStatus.value = log.status;
    editNotes.value = log.notes || '';

    const d = log.details || {};
    editSnInput.value = d.serialNumber || '';
    editGiAgeInput.value = d.age || '';
    editGiSexInput.value = d.sex || '';
    editTimeGivenInput.value = d.timeGiven || '';
    editLabAgeInput.value = d.age || '';
    editLabSexInput.value = d.sex || '';
    editTestTypeInput.value = d.testType || '';
    editHistNoInput.value = d.histologyNumber || '';
    editUssCodeInput.value = d.ussCode || '';
    editScanTypeInput.value = d.scanType || '';

    syncDetailPanels(log.resultType, {
      gi: editDetailsGi,
      lab: editDetailsLab,
      hist: editDetailsHist,
      scan: editDetailsScan,
    });
    editLogModal.open();
  }

  editLogForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.editingId) return;
    editLogAlert.hidden = true;
    clearFieldErrors(editLogForm);

    const payload = {
      patientName: editPatient.value.trim(),
      resultType: editType.value,
      date: editDate.value.trim(),
      status: editStatus.value,
      details: readEditDetails(editType.value),
      notes: editNotes.value.trim(),
    };

    const localErrors = {};
    if (!payload.patientName) localErrors.patientName = ['Patient initials or case ID is required.'];
    if (!payload.date) localErrors.date = ['Date is required.'];
    else if (state.today && payload.date > state.today) localErrors.date = ['Date cannot be in the future.'];
    if (Object.keys(localErrors).length > 0) {
      applyFieldErrors(editLogForm, localErrors);
      return;
    }

    editLogSubmit.disabled = true;
    editLogSubmit.textContent = 'Saving...';
    try {
      await apiFetch(`/api/logs/${state.editingId}`, {
        method: 'PATCH',
        body: payload,
      });
      editLogModal.close();
      await Promise.all([fetchStats(), fetchLogs()]);
      showToast('Log updated.', { type: 'success' });
    } catch (err) {
      if (err.fieldErrors) applyFieldErrors(editLogForm, err.fieldErrors);
      editLogAlert.textContent = err.message;
      editLogAlert.hidden = false;
    } finally {
      editLogSubmit.disabled = false;
      editLogSubmit.textContent = 'Save Changes';
    }
  });

  async function handleDeleteLog(log) {
    closeOpenCardMenu();
    try {
      await apiFetch(`/api/logs/${log.id}`, { method: 'DELETE' });
      await Promise.all([fetchStats(), fetchLogs()]);

      // Schedule permanent delete after the 8-second Undo window
      const timerId = window.setTimeout(async () => {
        pendingDeletes.delete(log.id);
        try {
          await apiFetch(`/api/logs/${log.id}?permanent=true`, { method: 'DELETE' });
        } catch {
          // Already removed or offline
        }
      }, UNDO_WINDOW_MS);
      pendingDeletes.set(log.id, timerId);

      showToast(`Deleted "${log.patientName}".`, {
        duration: UNDO_WINDOW_MS,
        actionLabel: 'Undo',
        async onAction() {
          const pendingTimer = pendingDeletes.get(log.id);
          if (pendingTimer) {
            window.clearTimeout(pendingTimer);
            pendingDeletes.delete(log.id);
          }
          try {
            await apiFetch(`/api/logs/${log.id}/restore`, { method: 'POST' });
            await Promise.all([fetchStats(), fetchLogs()]);
            showToast(`Restored "${log.patientName}".`, { type: 'success' });
          } catch (err) {
            showToast(err.message || 'Could not restore entry.', { type: 'error' });
          }
        },
      });
    } catch (err) {
      showToast(err.message || 'Could not delete entry.', { type: 'error' });
    }
  }

  // ---------- Render Dual Views (Cards < 768px, Table >= 768px) ----------
  function renderCardView() {
    logCardsEl.innerHTML = '';
    state.items.forEach((log) => {
      const card = document.createElement('article');
      card.className = 'log-card';

      const top = document.createElement('div');
      top.className = 'log-card-top';

      const titleGroup = document.createElement('div');
      titleGroup.className = 'log-card-title-group';
      const idEl = document.createElement('p');
      idEl.className = 'log-card-id';
      idEl.textContent = log.patientName;
      const dateEl = document.createElement('p');
      dateEl.className = 'log-card-date';
      dateEl.textContent = formatDisplayDate(log.date);
      titleGroup.append(idEl, dateEl);

      // Card overflow menu (Edit / Delete)
      const menuWrap = document.createElement('div');
      menuWrap.className = 'overflow-wrap';

      const menuBtn = document.createElement('button');
      menuBtn.type = 'button';
      menuBtn.className = 'icon-btn';
      menuBtn.setAttribute('aria-haspopup', 'menu');
      menuBtn.setAttribute('aria-expanded', 'false');
      menuBtn.setAttribute('aria-label', `Actions for ${log.patientName}`);
      menuBtn.innerHTML =
        '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>';

      const menu = document.createElement('div');
      menu.className = 'overflow-menu';
      menu.setAttribute('role', 'menu');
      menu.hidden = true;

      const editItem = document.createElement('button');
      editItem.type = 'button';
      editItem.className = 'dropdown-item';
      editItem.setAttribute('role', 'menuitem');
      editItem.textContent = 'Edit';
      editItem.addEventListener('click', () => openEditModal(log));

      const deleteItem = document.createElement('button');
      deleteItem.type = 'button';
      deleteItem.className = 'dropdown-item danger';
      deleteItem.setAttribute('role', 'menuitem');
      deleteItem.textContent = 'Delete';
      deleteItem.addEventListener('click', () => handleDeleteLog(log));

      menu.append(editItem, deleteItem);
      menuBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = menu.hidden;
        closeOpenCardMenu();
        if (willOpen) {
          menu.hidden = false;
          menuBtn.setAttribute('aria-expanded', 'true');
          openCardMenu = { menu, btn: menuBtn };
        }
      });

      menuWrap.append(menuBtn, menu);
      top.append(titleGroup, menuWrap);
      card.appendChild(top);

      const metaSummary = formatDetailsSummary(log);
      if (metaSummary) {
        const metaEl = document.createElement('p');
        metaEl.className = 'log-card-meta';
        metaEl.textContent = metaSummary;
        card.appendChild(metaEl);
      }

      if (log.notes) {
        const notesEl = document.createElement('p');
        notesEl.className = 'log-card-notes';
        notesEl.textContent = log.notes;
        card.appendChild(notesEl);
      }

      const bottom = document.createElement('div');
      bottom.className = 'log-card-bottom';
      const typeBadge = document.createElement('span');
      typeBadge.className = 'type-badge';
      typeBadge.textContent = log.resultType;
      bottom.append(typeBadge, createStatusButton(log));
      card.appendChild(bottom);

      logCardsEl.appendChild(card);
    });
  }

  function renderTableView() {
    logTableBodyEl.innerHTML = '';
    state.items.forEach((log) => {
      const tr = document.createElement('tr');

      const tdDate = document.createElement('td');
      tdDate.textContent = formatDisplayDate(log.date);
      tdDate.style.whiteSpace = 'nowrap';

      const tdId = document.createElement('td');
      tdId.className = 'table-case-id';
      tdId.textContent = log.patientName;
      const metaSummary = formatDetailsSummary(log);
      if (metaSummary) {
        const metaEl = document.createElement('div');
        metaEl.className = 'table-meta';
        metaEl.textContent = metaSummary;
        tdId.appendChild(metaEl);
      }

      const tdType = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = 'type-badge';
      badge.textContent = log.resultType;
      tdType.appendChild(badge);

      const tdStatus = document.createElement('td');
      tdStatus.appendChild(createStatusButton(log));

      const tdNotes = document.createElement('td');
      tdNotes.className = 'table-notes';
      tdNotes.textContent = log.notes || '—';
      if (log.notes) tdNotes.title = log.notes;

      const tdActions = document.createElement('td');
      const actions = document.createElement('div');
      actions.className = 'table-actions';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn-ghost table-action-btn';
      editBtn.textContent = 'Edit';
      editBtn.setAttribute('aria-label', `Edit ${log.patientName}`);
      editBtn.addEventListener('click', () => openEditModal(log));

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-ghost table-action-btn';
      delBtn.style.color = 'var(--danger)';
      delBtn.textContent = 'Delete';
      delBtn.setAttribute('aria-label', `Delete ${log.patientName}`);
      delBtn.addEventListener('click', () => handleDeleteLog(log));

      actions.append(editBtn, delBtn);
      tdActions.appendChild(actions);

      tr.append(tdDate, tdId, tdType, tdStatus, tdNotes, tdActions);
      logTableBodyEl.appendChild(tr);
    });
  }

  function renderLogViews() {
    closeOpenCardMenu();
    logsCountLabel.textContent = `${state.total} ${state.total === 1 ? 'entry' : 'entries'}`;

    if (state.items.length === 0) {
      logCardsEl.innerHTML = '';
      logTableBodyEl.innerHTML = '';
      logTableWrapEl.hidden = true;
      paginationEl.hidden = true;
      logsEmptyEl.hidden = false;

      if (hasActiveFilters()) {
        logsEmptyTitleEl.textContent = 'No matching logs';
        logsEmptyMsgEl.textContent = 'Try adjusting your search or clearing your active filters.';
        logsEmptyActionBtn.textContent = 'Clear filters';
        logsEmptyActionBtn.onclick = clearAllFilters;
      } else {
        logsEmptyTitleEl.textContent = 'No results logged yet';
        logsEmptyMsgEl.textContent = 'Log your first case using initials or a lab number to start tracking your PPA work.';
        logsEmptyActionBtn.textContent = 'Log your first result';
        logsEmptyActionBtn.onclick = openLoggerSheet;
      }
      return;
    }

    logsEmptyEl.hidden = true;
    logTableWrapEl.hidden = false;
    renderCardView();
    renderTableView();

    if (state.totalPages > 1) {
      paginationEl.hidden = false;
      pageInfoEl.textContent = `Page ${state.page} of ${state.totalPages}`;
      pagePrevBtn.disabled = state.page <= 1;
      pageNextBtn.disabled = state.page >= state.totalPages;
    } else {
      paginationEl.hidden = true;
    }
  }

  pagePrevBtn.addEventListener('click', () => {
    if (state.page > 1) {
      state.page -= 1;
      fetchLogs();
    }
  });

  pageNextBtn.addEventListener('click', () => {
    if (state.page < state.totalPages) {
      state.page += 1;
      fetchLogs();
    }
  });

  logsRetryBtn.addEventListener('click', fetchLogs);

  async function fetchLogs() {
    logsLoadingEl.hidden = false;
    logsErrorEl.hidden = true;
    logsEmptyEl.hidden = true;

    try {
      const params = buildFilterParams({ includePaging: true });
      const data = await apiFetch(`/api/logs?${params.toString()}`);
      state.items = data.items || [];
      state.total = data.pagination?.total ?? 0;
      state.totalPages = data.pagination?.totalPages ?? 1;
      state.page = data.pagination?.page ?? 1;

      // If deleting the last item on page > 1, step back one page
      if (state.items.length === 0 && state.total > 0 && state.page > 1) {
        state.page = state.totalPages;
        return fetchLogs();
      }

      logsLoadingEl.hidden = true;
      renderLogViews();
    } catch (err) {
      logsLoadingEl.hidden = true;
      logCardsEl.innerHTML = '';
      logTableBodyEl.innerHTML = '';
      logTableWrapEl.hidden = true;
      paginationEl.hidden = true;
      logsErrorMsgEl.textContent = err.message || 'Please check your connection and try again.';
      logsErrorEl.hidden = false;
    }
  }

  async function init(todayStr, customOptions) {
    state.today = todayStr || '';
    if (customOptions) {
      if (Array.isArray(customOptions.labTests)) state.labTests = customOptions.labTests;
      if (Array.isArray(customOptions.scanTypes)) state.scanTypes = customOptions.scanTypes;
    }
    if (state.today) {
      logDateInput.value = state.today;
      logDateInput.max = state.today;
      editDate.max = state.today;
      filterSpecificDateInput.max = state.today;
      sheetSpecificDate.max = state.today;
    }
    renderQuickOptions();
    syncFilterControls();
    await Promise.all([fetchStats(), fetchLogs()]);
  }

  window.PPA_LOGS = {
    init,
    openOptionsModal,
    refresh: () => Promise.all([fetchStats(), fetchLogs()]),
  };
})();
