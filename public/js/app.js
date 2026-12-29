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

  let currentUser = null;
  let currentDates = null;

  // Header & menu elements
  const brandPpaEl = document.getElementById('brand-ppa');
  const userMenuBtn = document.getElementById('user-menu-btn');
  const userDropdown = document.getElementById('user-dropdown');
  const userAvatarEl = document.getElementById('user-avatar');
  const userMenuNameEl = document.getElementById('user-menu-name');
  const dropdownNameEl = document.getElementById('dropdown-name');
  const dropdownEmailEl = document.getElementById('dropdown-email');
  const todayLabelEl = document.getElementById('today-label');

  // Privacy banner
  const privacyBanner = document.getElementById('privacy-banner');
  const dismissPrivacyBtn = document.getElementById('dismiss-privacy-btn');

  // Countdown elements
  const bannerEl = document.getElementById('countdown-banner');
  const statusEl = document.getElementById('countdown-status');
  const weeksLeftEl = document.getElementById('cd-weeks-left');
  const daysLeftEl = document.getElementById('cd-days-left');
  const weeksCompletedEl = document.getElementById('cd-weeks-completed');
  const daysCompletedEl = document.getElementById('cd-days-completed');
  const percentEl = document.getElementById('cd-percent');
  const progressTextEl = document.getElementById('cd-progress-text');
  const progressbarEl = document.getElementById('cd-progressbar');
  const progressFillEl = document.getElementById('cd-progress-fill');
  const startDateEl = document.getElementById('cd-start-date');
  const resumptionDateEl = document.getElementById('cd-resumption-date');
  const endDateEl = document.getElementById('cd-end-date');

  // Edit Dates modal
  const datesForm = document.getElementById('dates-form');
  const datesAlert = document.getElementById('dates-alert');
  const datesSubmitBtn = document.getElementById('dates-submit');
  const inputStart = document.getElementById('input-start-date');
  const inputResumption = document.getElementById('input-resumption-date');
  const inputEnd = document.getElementById('input-end-date');

  // Settings modal & Account deletion
  const settingsNameEl = document.getElementById('settings-user-name');
  const settingsEmailEl = document.getElementById('settings-user-email');
  const settingsPpaEl = document.getElementById('settings-user-ppa');
  const deleteConfirmInput = document.getElementById('delete-confirm-input');
  const deleteAccountBtn = document.getElementById('delete-account-btn');
  const deleteAccountAlert = document.getElementById('delete-account-alert');

  const settingsModal = createModalController(document.getElementById('settings-modal'), {
    onOpen() {
      if (currentUser) {
        settingsNameEl.textContent = currentUser.name;
        settingsEmailEl.textContent = currentUser.email;
        settingsPpaEl.textContent = currentUser.ppaName ? `PPA: ${currentUser.ppaName}` : 'No PPA name set';
      }
      deleteConfirmInput.value = '';
      deleteAccountBtn.disabled = true;
      deleteAccountAlert.hidden = true;
    },
  });

  deleteConfirmInput.addEventListener('input', () => {
    deleteAccountBtn.disabled = deleteConfirmInput.value.trim() !== 'DELETE';
  });

  document.getElementById('settings-edit-dates').addEventListener('click', () => {
    settingsModal.close();
    datesModal.open();
  });

  document.getElementById('settings-customise-options').addEventListener('click', () => {
    settingsModal.close();
    if (window.PPA_LOGS && typeof window.PPA_LOGS.openOptionsModal === 'function') {
      window.PPA_LOGS.openOptionsModal('lab');
    }
  });

  deleteAccountBtn.addEventListener('click', async () => {
    if (deleteConfirmInput.value.trim() !== 'DELETE') return;
    deleteAccountAlert.hidden = true;
    deleteAccountBtn.disabled = true;
    deleteAccountBtn.textContent = 'Deleting account...';

    try {
      await apiFetch('/api/user', {
        method: 'DELETE',
        body: { confirm: 'DELETE' },
      });
      if (window.PPA_NOTES && typeof window.PPA_NOTES.clearLocalData === 'function') {
        window.PPA_NOTES.clearLocalData();
      }
      if (currentUser) {
        try {
          window.localStorage.removeItem(`ppa_privacy_seen_${currentUser.id}`);
        } catch {
          // ignore
        }
      }
      window.location.replace('/login.html');
    } catch (err) {
      deleteAccountAlert.textContent = err.message || 'Could not delete account.';
      deleteAccountAlert.hidden = false;
      deleteAccountBtn.disabled = false;
      deleteAccountBtn.textContent = 'Delete my account and all data';
    }
  });

  const datesModal = createModalController(document.getElementById('dates-modal'), {
    onOpen() {
      datesAlert.hidden = true;
      clearFieldErrors(datesForm);
      if (currentDates) {
        inputStart.value = currentDates.serviceStartDate;
        inputResumption.value = currentDates.resumptionDate;
        inputEnd.value = currentDates.endDate;
      }
    },
  });

  function getInitials(name) {
    const parts = (name || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'U';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }

  function renderUser(user) {
    currentUser = user;
    userAvatarEl.textContent = getInitials(user.name);
    userMenuNameEl.textContent = user.name.split(/\s+/)[0] || user.name;
    dropdownNameEl.textContent = user.name;
    dropdownEmailEl.textContent = user.email;
    brandPpaEl.textContent = user.ppaName || 'NYSC Clinical Log';

    const privacyKey = `ppa_privacy_seen_${user.id}`;
    let seen = false;
    try {
      seen = window.localStorage.getItem(privacyKey) === '1';
    } catch {
      seen = true;
    }
    privacyBanner.hidden = seen;
  }

  dismissPrivacyBtn.addEventListener('click', () => {
    privacyBanner.hidden = true;
    if (currentUser) {
      try {
        window.localStorage.setItem(`ppa_privacy_seen_${currentUser.id}`, '1');
      } catch {
        // ignore storage errors
      }
    }
  });

  function renderCountdown(countdown) {
    bannerEl.classList.remove('countdown-loading');
    statusEl.textContent = countdown.statusMessage;
    weeksLeftEl.textContent = String(countdown.weeksLeft);
    daysLeftEl.textContent = String(countdown.daysLeft);
    weeksCompletedEl.textContent = String(countdown.weeksCompleted);
    daysCompletedEl.textContent = String(countdown.daysCompleted);

    const pct = Number(countdown.percentComplete) || 0;
    const pctLabel = Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
    percentEl.textContent = pctLabel;
    progressTextEl.textContent = `${countdown.daysCompleted} of ${countdown.totalDays} days (${pctLabel})`;
    progressbarEl.setAttribute('aria-valuenow', String(pct));
    progressFillEl.style.width = `${Math.min(100, Math.max(0, pct))}%`;

    startDateEl.textContent = formatDisplayDate(countdown.serviceStartDate);
    resumptionDateEl.textContent = formatDisplayDate(countdown.resumptionDate);
    endDateEl.textContent = formatDisplayDate(countdown.endDate);
    todayLabelEl.textContent = `Today in Lagos: ${formatDisplayDate(countdown.today)}`;
  }

  // Dropdown toggle
  function closeDropdown() {
    userDropdown.hidden = true;
    userMenuBtn.setAttribute('aria-expanded', 'false');
  }

  userMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = userDropdown.hidden;
    userDropdown.hidden = !open;
    userMenuBtn.setAttribute('aria-expanded', String(open));
  });

  document.addEventListener('click', (e) => {
    if (!userDropdown.hidden && !userDropdown.contains(e.target) && e.target !== userMenuBtn) {
      closeDropdown();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !userDropdown.hidden) {
      closeDropdown();
      userMenuBtn.focus();
    }
  });

  // Actions
  document.getElementById('edit-dates-btn').addEventListener('click', () => datesModal.open());
  document.getElementById('menu-edit-dates').addEventListener('click', () => {
    closeDropdown();
    datesModal.open();
  });
  document.getElementById('menu-customise-options').addEventListener('click', () => {
    closeDropdown();
    if (window.PPA_LOGS && typeof window.PPA_LOGS.openOptionsModal === 'function') {
      window.PPA_LOGS.openOptionsModal('lab');
    }
  });
  document.getElementById('menu-settings').addEventListener('click', () => {
    closeDropdown();
    settingsModal.open();
  });

  document.getElementById('menu-logout').addEventListener('click', async () => {
    closeDropdown();
    try {
      await apiFetch('/api/auth/logout', { method: 'POST', skipAuthRedirect: true });
    } catch {
      // Proceed to login even if cookie already expired
    }
    window.location.replace('/login.html');
  });

  // Edit Dates submission
  datesForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    datesAlert.hidden = true;
    clearFieldErrors(datesForm);

    const payload = {
      serviceStartDate: inputStart.value.trim(),
      resumptionDate: inputResumption.value.trim(),
      endDate: inputEnd.value.trim(),
    };

    const localErrors = {};
    if (!payload.serviceStartDate) localErrors.serviceStartDate = ['Start date is required.'];
    if (!payload.resumptionDate) localErrors.resumptionDate = ['Resumption date is required.'];
    if (!payload.endDate) localErrors.endDate = ['End (POP) date is required.'];
    if (Object.keys(localErrors).length === 0) {
      if (payload.serviceStartDate >= payload.resumptionDate) {
        localErrors.resumptionDate = ['Resumption date must be after the start date.'];
      }
      if (payload.resumptionDate > payload.endDate) {
        localErrors.endDate = ['End (POP) date must be on or after the resumption date.'];
      }
    }
    if (Object.keys(localErrors).length > 0) {
      applyFieldErrors(datesForm, localErrors);
      return;
    }

    datesSubmitBtn.disabled = true;
    datesSubmitBtn.textContent = 'Saving...';
    try {
      const data = await apiFetch('/api/user/dates', {
        method: 'PUT',
        body: payload,
      });
      currentDates = data.serviceDates;
      renderCountdown(data.countdown);
      datesModal.close();
      showToast('Service dates updated.', { type: 'success' });
    } catch (err) {
      if (err.fieldErrors) applyFieldErrors(datesForm, err.fieldErrors);
      datesAlert.textContent = err.message;
      datesAlert.hidden = false;
    } finally {
      datesSubmitBtn.disabled = false;
      datesSubmitBtn.textContent = 'Save Dates';
    }
  });

  async function init() {
    try {
      const data = await apiFetch('/api/auth/me');
      renderUser(data.user);
      currentDates = data.serviceDates;
      renderCountdown(data.countdown);
      if (window.PPA_LOGS && typeof window.PPA_LOGS.init === 'function') {
        await window.PPA_LOGS.init(data.countdown.today, data.customOptions);
      }
      if (window.PPA_NOTES && typeof window.PPA_NOTES.init === 'function') {
        window.PPA_NOTES.init(data.user.id, data.shiftNotes, data.shiftNotesUpdatedAt);
      }
    } catch (err) {
      statusEl.textContent = 'Could not load your dashboard. Please refresh.';
      showToast(err.message || 'Failed to load profile.', { type: 'error' });
    }
  }

  init();
})();
