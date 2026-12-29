// NoorPath - Multi-Mosque Management & Pulpit Console Script
const urlParams = new URLSearchParams(window.location.search);
let currentSessionId = urlParams.get('session') || null;

let ws = null;
let sessionStatus = 'idle';
let sessionStartTime = null;
let timerInterval = null;
let mediaStream = null;
let audioContext = null;
let analyser = null;
let micInterval = null;
let micActive = false;
let speechRecognition = null;
let isSimulating = false;
let isSonnoxActive = false; // When true, Soniox handles real-time token streaming
let isSonioxDegraded = false; // True only during 429 rate-limit / service outage
let lastSonioxTokenTime = 0; // Timestamp of latest received streaming token
let publisherLeaseInterval = null; // Timer for renewing publisher mic lease
let wsReconnectTimer = null;

// DOM Views
const viewSessionsList = document.getElementById('view-sessions-list');
const viewSessionConsole = document.getElementById('view-session-console');
const sessionsGridContainer = document.getElementById('sessions-grid-container');
const btnNavSessions = document.getElementById('btn-nav-sessions');
const btnOpenCreateModal = document.getElementById('btn-open-create-modal');
const modalCreateSession = document.getElementById('modal-create-session');
const btnCloseCreateModal = document.getElementById('btn-close-create-modal');
const btnCancelCreate = document.getElementById('btn-cancel-create');
const btnSubmitCreate = document.getElementById('btn-submit-create');
const newMosqueNameInput = document.getElementById('new-mosque-name');
const newSessionIdInput = document.getElementById('new-session-id');
const newPrimaryLangSelect = document.getElementById('new-primary-lang');

// Lock Banner & Console Controls
const lockBanner = document.getElementById('lock-banner');
const lockBannerIcon = document.getElementById('lock-banner-icon');
const lockBannerText = document.getElementById('lock-banner-text');
const mosqueTitle = document.getElementById('mosque-title');
const mosqueSubtitle = document.getElementById('mosque-subtitle');
const sessionBadge = document.getElementById('session-badge');
const sessionStatusText = document.getElementById('session-status-text');
const headerBtnTv = document.getElementById('header-btn-tv');
const liveTimer = document.getElementById('live-timer');
const btnStart = document.getElementById('btn-start');
const btnPause = document.getElementById('btn-pause');
const btnEnd = document.getElementById('btn-end');
const btnSimulate = document.getElementById('btn-simulate');
const btnToggleMic = document.getElementById('btn-toggle-mic');
const micLevelBar = document.getElementById('mic-level-bar');
const manualInput = document.getElementById('manual-input');
const btnInject = document.getElementById('btn-inject');

// Stats & Links
const statAttendees = document.getElementById('stat-attendees');
const statDisplays = document.getElementById('stat-displays');
const languagesBreakdown = document.getElementById('languages-breakdown');
const qrCodeImg = document.getElementById('qr-code-img');
const btnCopyLink = document.getElementById('btn-copy-link');
const btnOpenJoin = document.getElementById('btn-open-join');
const btnOpenTvSide = document.getElementById('btn-open-tv-side');
const transcriptFeed = document.getElementById('transcript-feed');
const transCount = document.getElementById('trans-count');

// Auth elements
const authModal = document.getElementById('auth-modal');
const authModalTitle = document.getElementById('auth-modal-title');
const authModalSubtitle = document.getElementById('auth-modal-subtitle');
const authForm = document.getElementById('auth-form');
const authNoticeMsg = document.getElementById('auth-notice-msg');
const adminPinInput = document.getElementById('admin-pin-input');
const btnSubmitAuth = document.getElementById('btn-submit-auth');
const btnGiveItATry = document.getElementById('btn-give-it-a-try');
const btnSwitchToSharedWrap = document.getElementById('btn-switch-to-shared-wrap');
const btnSwitchToSharedAuth = document.getElementById('btn-switch-to-shared-auth');
const sharedAuthForm = document.getElementById('shared-auth-form');
const sharedAuthMosqueName = document.getElementById('shared-auth-mosque-name');
const sessionPasswordInput = document.getElementById('session-password-input');
const sharedAuthErrorMsg = document.getElementById('shared-auth-error-msg');
const btnSubmitSessionAuth = document.getElementById('btn-submit-session-auth');
const btnSwitchToMasterAuth = document.getElementById('btn-switch-to-master-auth');
const trialModeBanner = document.getElementById('trial-mode-banner');
const btnExitTrial = document.getElementById('btn-exit-trial');
const sharedModeBanner = document.getElementById('shared-mode-banner');
const sharedModeBannerText = document.getElementById('shared-mode-banner-text');
const btnHeaderShare = document.getElementById('btn-header-share');
const authErrorMsg = document.getElementById('auth-error-msg');
const btnLogout = document.getElementById('btn-logout');

// Edit Session Modal elements
const modalEditSession = document.getElementById('modal-edit-session');
const btnCloseEditModal = document.getElementById('btn-close-edit-modal');
const btnCancelEdit = document.getElementById('btn-cancel-edit');
const btnSubmitEdit = document.getElementById('btn-submit-edit');
const editSessionIdHidden = document.getElementById('edit-session-id-hidden');
const editMosqueNameInput = document.getElementById('edit-mosque-name');
const editPrimaryLangSelect = document.getElementById('edit-primary-lang');
const editSessionError = document.getElementById('edit-session-error');

// Share Session Modal elements
const modalShareSession = document.getElementById('modal-share-session');
const btnCloseShareModal = document.getElementById('btn-close-share-modal');
const shareSessionIdHidden = document.getElementById('share-session-id-hidden');
const shareModalMosqueSub = document.getElementById('share-modal-mosque-sub');
const shareStatusBanner = document.getElementById('share-status-banner');
const shareStatusText = document.getElementById('share-status-text');
const sharePasswordInput = document.getElementById('share-password-input');
const btnToggleSharePwdVis = document.getElementById('btn-toggle-share-pwd-vis');
const btnGenerateSharePwd = document.getElementById('btn-generate-share-pwd');
const shareModalFeedback = document.getElementById('share-modal-feedback');
const btnSaveSharePassword = document.getElementById('btn-save-share-password');
const shareLinkSection = document.getElementById('share-link-section');
const shareLinkDisplay = document.getElementById('share-link-display');
const btnCopyShareLink = document.getElementById('btn-copy-share-link');
const btnCopyShareBundle = document.getElementById('btn-copy-share-bundle');
const shareDisableRow = document.getElementById('share-disable-row');
const btnDisableSharing = document.getElementById('btn-disable-sharing');

// Auth, Shared Session & Ephemeral Trial Session State
let authMode = null; // 'admin' | 'session' | 'trial' | null
let trialSessionId = null;
let sharedSessionId = null;
let sharedSessionMosqueName = null;
let pendingSharedSessionInfo = null;
let currentSessionMeta = null;
let lastSavedSharePassword = null;
let trialHeartbeatInterval = null;
let trialCloseSent = false;

function getActiveAuthToken() {
  if (authMode === 'trial') {
    try { return sessionStorage.getItem('mosq_trial_token') || null; } catch (_) { return null; }
  }
  if (authMode === 'session') {
    try { return localStorage.getItem('mosq_shared_token') || null; } catch (_) { return null; }
  }
  if (authMode === 'admin') {
    try { return localStorage.getItem('mosq_admin_token') || null; } catch (_) { return null; }
  }
  try {
    return localStorage.getItem('mosq_admin_token')
      || localStorage.getItem('mosq_shared_token')
      || sessionStorage.getItem('mosq_trial_token')
      || null;
  } catch (_) {
    return null;
  }
}

function clearSharedSessionStorage() {
  try {
    localStorage.removeItem('mosq_shared_token');
    localStorage.removeItem('mosq_shared_session_id');
  } catch (_) {}
}

// Automatically attach Authorization Bearer token to all same-origin /api/ requests from Admin/Trial console
const _nativeFetch = window.fetch.bind(window);
window.fetch = function (input, init) {
  const url = typeof input === 'string' ? input : (input && input.url ? input.url : '');
  const isApiPath = typeof url === 'string' && (url.startsWith('/api/') || url.startsWith(window.location.origin + '/api/'));
  if (isApiPath) {
    const token = getActiveAuthToken();
    if (token) {
      const nextInit = init ? { ...init } : {};
      const headers = new Headers(nextInit.headers || (input instanceof Request ? input.headers : undefined));
      if (!headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      nextInit.headers = headers;
      return _nativeFetch(input, nextInit).then((res) => {
        if (res.status === 401 && authMode === 'session' && !url.includes('/api/auth/')) {
          handleSharedSessionRevoked('Session access expired or password was changed by the Master Admin.');
        }
        return res;
      });
    }
  }
  return _nativeFetch(input, init);
};

// QR Preview Modal elements
const modalQrPreview = document.getElementById('modal-qr-preview');
const btnCloseQrModal = document.getElementById('btn-close-qr-modal');
const qrModalMosqueName = document.getElementById('qr-modal-mosque-name');
const qrModalImg = document.getElementById('qr-modal-img');
const qrModalLinkText = document.getElementById('qr-modal-link-text');
const btnCopyQrModalLink = document.getElementById('btn-copy-qr-modal-link');
const btnOpenQrModalLink = document.getElementById('btn-open-qr-modal-link');

// Session History Modal elements
const btnHeaderHistory = document.getElementById('btn-header-history');
const modalSessionHistory = document.getElementById('modal-session-history');
const btnCloseHistModal = document.getElementById('btn-close-hist-modal');
const histModalTitle = document.getElementById('hist-modal-title');
const histModalSubtitle = document.getElementById('hist-modal-subtitle');
const histModalCountBadge = document.getElementById('hist-modal-count-badge');
const histModalBody = document.getElementById('hist-modal-body');
const btnArchiveCurrentNow = document.getElementById('btn-archive-current-now');

let transcriptItemsCount = 0;

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ─── AUTHENTICATION, SHARED SESSION ACCESS & TEMPORARY TRIAL MODE ───
function updateHeaderShareButton() {
  if (!btnHeaderShare) return;
  const showShare = authMode === 'admin' && Boolean(currentSessionId);
  btnHeaderShare.style.display = showShare ? 'inline-flex' : 'none';
  if (showShare) {
    const isShared = Boolean(currentSessionMeta && currentSessionMeta.shareEnabled);
    btnHeaderShare.textContent = isShared ? '🔗 Shared ✓' : '🔗 Share Session';
    btnHeaderShare.style.borderColor = isShared ? 'rgba(16, 185, 129, 0.65)' : 'rgba(148, 163, 184, 0.35)';
    btnHeaderShare.style.background = isShared ? 'rgba(16, 185, 129, 0.16)' : '';
    btnHeaderShare.style.color = isShared ? '#6ee7b7' : '';
  }
}

function applyAuthModeUI() {
  const isAdmin = authMode === 'admin';
  const isTrial = authMode === 'trial';
  const isShared = authMode === 'session';

  if (trialModeBanner) {
    trialModeBanner.style.display = isTrial ? 'flex' : 'none';
  }
  if (sharedModeBanner) {
    sharedModeBanner.style.display = isShared ? 'flex' : 'none';
    if (isShared && sharedModeBannerText) {
      const mName = escapeHtml(sharedSessionMosqueName || (currentSessionMeta && currentSessionMeta.mosqueName) || 'Mosque Session');
      sharedModeBannerText.innerHTML = `<strong>Shared Mosque Console (${mName}):</strong> You have full live pulpit, microphone, QR code &amp; TV controls for this mosque session.`;
    }
  }
  if (btnNavSessions) {
    btnNavSessions.style.display = (isAdmin && currentSessionId) ? 'inline-flex' : 'none';
  }
  if (btnHeaderHistory) {
    btnHeaderHistory.style.display = isAdmin ? 'inline-flex' : 'none';
  }
  const btnNavAff = document.getElementById('btn-nav-affiliates');
  if (btnNavAff) {
    btnNavAff.style.display = isAdmin ? 'inline-flex' : 'none';
  }
  updateHeaderShareButton();
  if (btnLogout) {
    if (isTrial) {
      btnLogout.textContent = '✕ Exit Trial';
      btnLogout.title = 'End Temporary Session & Lock';
    } else if (isShared) {
      btnLogout.textContent = '🔒 Sign Out';
      btnLogout.title = 'Sign Out of Shared Mosque Session';
    } else {
      btnLogout.textContent = '🔒 Lock';
      btnLogout.title = 'Lock Master Admin Console';
    }
  }
}

function stopTrialHeartbeat() {
  if (trialHeartbeatInterval) {
    clearInterval(trialHeartbeatInterval);
    trialHeartbeatInterval = null;
  }
}

function startTrialHeartbeat(sid) {
  stopTrialHeartbeat();
  if (!sid) return;
  trialHeartbeatInterval = setInterval(() => {
    if (authMode !== 'trial' || !trialSessionId) {
      stopTrialHeartbeat();
      return;
    }
    fetch(`/api/session/${encodeURIComponent(trialSessionId)}/trial-heartbeat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}'
    }).then((res) => {
      if (res.status === 401 || res.status === 404) {
        stopTrialHeartbeat();
        clearTrialStorage();
        showAuthModal();
      }
    }).catch(() => {});
  }, 15000);
}

function clearTrialStorage() {
  try {
    sessionStorage.removeItem('mosq_trial_token');
    sessionStorage.removeItem('mosq_trial_session_id');
  } catch (_) {}
}

function sendTrialCloseBeacon() {
  if (authMode !== 'trial' || !trialSessionId || trialCloseSent) return;
  trialCloseSent = true;
  const sid = trialSessionId;
  let token = null;
  try { token = sessionStorage.getItem('mosq_trial_token'); } catch (_) {}
  const closeUrl = `/api/session/${encodeURIComponent(sid)}/trial-close`;
  const payload = JSON.stringify({ token: token || '' });
  try {
    if (navigator.sendBeacon) {
      navigator.sendBeacon(closeUrl, new Blob([payload], { type: 'application/json' }));
    }
  } catch (_) {}
  try {
    _nativeFetch(closeUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: payload,
      keepalive: true
    }).catch(() => {});
  } catch (_) {}
  stopTrialHeartbeat();
  clearTrialStorage();
}

async function exitTrialSession() {
  stopMicrophone();
  stopTrialHeartbeat();
  if (ws) {
    try { ws.onclose = null; ws.close(); } catch (_) {}
    ws = null;
  }
  sendTrialCloseBeacon();
  authMode = null;
  trialSessionId = null;
  currentSessionId = null;
  trialCloseSent = false;
  if (viewSessionConsole) viewSessionConsole.style.display = 'none';
  if (viewSessionsList) viewSessionsList.style.display = 'none';
  try {
    window.history.replaceState({}, '', '/admin.html');
  } catch (_) {}
  showAuthModal();
}

async function startTemporaryTrialSession() {
  if (btnGiveItATry) {
    btnGiveItATry.disabled = true;
    btnGiveItATry.textContent = '⏳ Launching Temporary Session...';
  }
  if (authErrorMsg) authErrorMsg.style.display = 'none';
  try {
    const res = await _nativeFetch('/api/auth/trial', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mosqueName: 'Temporary Trial Session', primaryLanguage: 'en' })
    });
    const data = await res.json();
    if (res.ok && data.success && data.token && data.sessionId) {
      authMode = 'trial';
      trialSessionId = data.sessionId;
      currentSessionId = data.sessionId;
      trialCloseSent = false;
      try {
        sessionStorage.setItem('mosq_trial_token', data.token);
        sessionStorage.setItem('mosq_trial_session_id', data.sessionId);
      } catch (_) {}
      try {
        window.history.replaceState({}, '', `/admin.html?session=${encodeURIComponent(data.sessionId)}&trial=1`);
      } catch (_) {}
      applyAuthModeUI();
      startTrialHeartbeat(data.sessionId);
      hideAuthModal();
      await initPostAuth();
      return true;
    } else {
      if (authErrorMsg) {
        authErrorMsg.textContent = data.error || 'Could not start temporary trial session.';
        authErrorMsg.style.display = 'block';
      }
    }
  } catch (e) {
    if (authErrorMsg) {
      authErrorMsg.textContent = 'Connection error: ' + e.message;
      authErrorMsg.style.display = 'block';
    }
  } finally {
    if (btnGiveItATry) {
      btnGiveItATry.disabled = false;
      btnGiveItATry.textContent = '✨ Give It a Try (Temporary Session)';
    }
  }
  return false;
}

async function fetchShareInfo(sessionId) {
  if (!sessionId) return null;
  try {
    const res = await _nativeFetch(`/api/session/${encodeURIComponent(sessionId)}/share-info`);
    if (res.ok) return await res.json();
  } catch (_) {}
  return null;
}

async function checkAuth() {
  const isExplicitSharedUrl = urlParams.get('shared') === '1';

  // 1. Check full Master Admin token first (persistent in localStorage)
  let adminToken = null;
  try { adminToken = localStorage.getItem('mosq_admin_token'); } catch (_) {}
  if (adminToken) {
    try {
      const res = await _nativeFetch('/api/auth/verify', {
        headers: { 'Authorization': `Bearer ${adminToken}` }
      });
      if (res.ok) {
        const data = await res.json();
        if (data.authenticated && data.role === 'admin') {
          authMode = 'admin';
          trialSessionId = null;
          sharedSessionId = null;
          clearTrialStorage();
          applyAuthModeUI();
          hideAuthModal();
          return true;
        }
      }
    } catch (_) {}
    try { localStorage.removeItem('mosq_admin_token'); } catch (_) {}
  }

  // 2. Check Shared Mosque Session token (persistent in localStorage, revoked instantly if password changes)
  let sharedToken = null;
  let storedSharedSid = null;
  try {
    sharedToken = localStorage.getItem('mosq_shared_token');
    storedSharedSid = localStorage.getItem('mosq_shared_session_id');
  } catch (_) {}
  if (sharedToken && storedSharedSid) {
    const matchesRequestedSession = !currentSessionId || currentSessionId === storedSharedSid;
    if (matchesRequestedSession) {
      try {
        const res = await _nativeFetch('/api/auth/verify', {
          headers: { 'Authorization': `Bearer ${sharedToken}` }
        });
        if (res.ok) {
          const data = await res.json();
          if (data.authenticated && data.role === 'session' && data.sessionId) {
            authMode = 'session';
            sharedSessionId = data.sessionId;
            sharedSessionMosqueName = data.mosqueName || null;
            currentSessionId = data.sessionId;
            applyAuthModeUI();
            hideAuthModal();
            return true;
          }
        }
      } catch (_) {}
      clearSharedSessionStorage();
    }
  }

  // 3. Check tab-scoped temporary trial token in sessionStorage (skip when opening an explicit shared link)
  if (!isExplicitSharedUrl) {
    let trialToken = null;
    let storedTrialSid = null;
    try {
      trialToken = sessionStorage.getItem('mosq_trial_token');
      storedTrialSid = sessionStorage.getItem('mosq_trial_session_id');
    } catch (_) {}
    if (trialToken && storedTrialSid) {
      try {
        const res = await _nativeFetch('/api/auth/verify', {
          headers: { 'Authorization': `Bearer ${trialToken}` }
        });
        if (res.ok) {
          const data = await res.json();
          if (data.authenticated && data.role === 'trial' && data.sessionId) {
            authMode = 'trial';
            trialSessionId = data.sessionId;
            currentSessionId = data.sessionId;
            trialCloseSent = false;
            applyAuthModeUI();
            startTrialHeartbeat(data.sessionId);
            hideAuthModal();
            return true;
          }
        }
      } catch (_) {}
      clearTrialStorage();
    }
  }

  // 4. Direct "?try=1" entry from landing page launches an ephemeral trial session immediately
  if (urlParams.get('try') === '1') {
    const launched = await startTemporaryTrialSession();
    if (launched) return 'launched';
  }

  // 5. If opening a specific session link, check whether per-session password sharing is enabled
  authMode = null;
  trialSessionId = null;
  sharedSessionId = null;
  if (currentSessionId) {
    const shareInfo = await fetchShareInfo(currentSessionId);
    if (shareInfo && shareInfo.exists && shareInfo.shareEnabled) {
      pendingSharedSessionInfo = shareInfo;
      showAuthModal({ mode: 'shared', info: shareInfo });
      return false;
    }
    if (isExplicitSharedUrl) {
      pendingSharedSessionInfo = null;
      showAuthModal({
        mode: 'master',
        notice: (shareInfo && shareInfo.exists)
          ? `Sharing is currently disabled for "${shareInfo.mosqueName}". Ask your Master Admin to enable sharing or sign in with the Master Passcode.`
          : 'This shared session link is invalid or the session no longer exists.'
      });
      return false;
    }
  }

  pendingSharedSessionInfo = null;
  showAuthModal({ mode: 'master' });
  return false;
}

function showAuthModal(options = {}) {
  const mode = options.mode || (pendingSharedSessionInfo && pendingSharedSessionInfo.shareEnabled ? 'shared' : 'master');
  const info = options.info || pendingSharedSessionInfo;
  if (viewSessionsList) viewSessionsList.style.display = 'none';
  if (viewSessionConsole) viewSessionConsole.style.display = 'none';
  if (authModal) authModal.style.display = 'flex';
  if (authErrorMsg) authErrorMsg.style.display = 'none';
  if (sharedAuthErrorMsg) sharedAuthErrorMsg.style.display = 'none';
  if (authNoticeMsg) {
    if (options.notice) {
      authNoticeMsg.textContent = options.notice;
      authNoticeMsg.style.display = 'block';
    } else {
      authNoticeMsg.style.display = 'none';
    }
  }

  if (mode === 'shared' && info && info.sessionId) {
    if (authModalTitle) authModalTitle.textContent = 'Shared Mosque Console';
    if (authModalSubtitle) authModalSubtitle.textContent = 'Enter the session password shared by your Master Admin to open this pulpit console.';
    if (sharedAuthMosqueName) sharedAuthMosqueName.textContent = info.mosqueName || info.sessionId;
    if (sharedAuthForm) sharedAuthForm.style.display = 'block';
    if (authForm) authForm.style.display = 'none';
    if (options.error && sharedAuthErrorMsg) {
      sharedAuthErrorMsg.textContent = options.error;
      sharedAuthErrorMsg.style.display = 'block';
    }
    if (sessionPasswordInput) setTimeout(() => sessionPasswordInput.focus(), 100);
  } else {
    if (authModalTitle) authModalTitle.textContent = 'Imam & Admin Access';
    if (authModalSubtitle) authModalSubtitle.textContent = 'Pulpit controls, mosque sessions, and live broadcasting are authentication-locked.';
    if (sharedAuthForm) sharedAuthForm.style.display = 'none';
    if (authForm) authForm.style.display = 'block';
    if (btnSwitchToSharedWrap) {
      btnSwitchToSharedWrap.style.display = (info && info.shareEnabled) ? 'block' : 'none';
    }
    if (options.error && authErrorMsg) {
      authErrorMsg.textContent = options.error;
      authErrorMsg.style.display = 'block';
    }
    if (adminPinInput) setTimeout(() => adminPinInput.focus(), 100);
  }
}

function hideAuthModal() {
  if (authModal) authModal.style.display = 'none';
  if (authErrorMsg) authErrorMsg.style.display = 'none';
  if (sharedAuthErrorMsg) sharedAuthErrorMsg.style.display = 'none';
  if (authNoticeMsg) authNoticeMsg.style.display = 'none';
}

async function handleSharedSessionRevoked(message) {
  stopMicrophone();
  if (ws) {
    try { ws.onclose = null; ws.close(); } catch (_) {}
    ws = null;
  }
  const sid = sharedSessionId || currentSessionId;
  clearSharedSessionStorage();
  authMode = null;
  sharedSessionId = null;
  const info = sid ? await fetchShareInfo(sid) : null;
  if (info && info.exists && info.shareEnabled) {
    pendingSharedSessionInfo = info;
    showAuthModal({
      mode: 'shared',
      info,
      error: message || 'Session password was updated by the Master Admin. Please enter the new password.'
    });
  } else {
    pendingSharedSessionInfo = null;
    showAuthModal({
      mode: 'master',
      notice: message || 'Shared access for this session was disabled by the Master Admin.'
    });
  }
}

if (btnSwitchToMasterAuth) {
  btnSwitchToMasterAuth.addEventListener('click', () => {
    showAuthModal({ mode: 'master', info: pendingSharedSessionInfo });
  });
}

if (btnSwitchToSharedAuth) {
  btnSwitchToSharedAuth.addEventListener('click', () => {
    if (pendingSharedSessionInfo && pendingSharedSessionInfo.shareEnabled) {
      showAuthModal({ mode: 'shared', info: pendingSharedSessionInfo });
    }
  });
}

if (btnSubmitSessionAuth) {
  btnSubmitSessionAuth.addEventListener('click', async () => {
    const targetSid = (pendingSharedSessionInfo && pendingSharedSessionInfo.sessionId) || currentSessionId;
    const password = sessionPasswordInput ? sessionPasswordInput.value : '';
    if (!password) {
      if (sharedAuthErrorMsg) {
        sharedAuthErrorMsg.textContent = 'Please enter the session password.';
        sharedAuthErrorMsg.style.display = 'block';
      }
      return;
    }
    btnSubmitSessionAuth.disabled = true;
    btnSubmitSessionAuth.textContent = '⏳ Unlocking Console...';
    if (sharedAuthErrorMsg) sharedAuthErrorMsg.style.display = 'none';
    try {
      const res = await _nativeFetch('/api/auth/session-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: targetSid, password })
      });
      const data = await res.json();
      if (res.ok && data.success && data.token && data.sessionId) {
        try {
          localStorage.setItem('mosq_shared_token', data.token);
          localStorage.setItem('mosq_shared_session_id', data.sessionId);
        } catch (_) {}
        clearTrialStorage();
        authMode = 'session';
        sharedSessionId = data.sessionId;
        sharedSessionMosqueName = data.mosqueName || null;
        currentSessionId = data.sessionId;
        trialSessionId = null;
        if (sessionPasswordInput) sessionPasswordInput.value = '';
        applyAuthModeUI();
        hideAuthModal();
        await initPostAuth();
      } else {
        if (sharedAuthErrorMsg) {
          sharedAuthErrorMsg.textContent = data.error || 'Incorrect session password.';
          sharedAuthErrorMsg.style.display = 'block';
        }
      }
    } catch (e) {
      if (sharedAuthErrorMsg) {
        sharedAuthErrorMsg.textContent = 'Connection error: ' + e.message;
        sharedAuthErrorMsg.style.display = 'block';
      }
    } finally {
      btnSubmitSessionAuth.disabled = false;
      btnSubmitSessionAuth.textContent = '🔓 Open Mosque Console';
    }
  });
}

if (sessionPasswordInput) {
  sessionPasswordInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (btnSubmitSessionAuth) btnSubmitSessionAuth.click();
    }
  });
}

if (btnSubmitAuth) {
  btnSubmitAuth.addEventListener('click', async () => {
    const pin = adminPinInput ? adminPinInput.value : '';
    if (!pin) {
      authErrorMsg.textContent = 'Please enter the Master Admin Passcode.';
      authErrorMsg.style.display = 'block';
      return;
    }
    try {
      const res = await _nativeFetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        localStorage.setItem('mosq_admin_token', data.token);
        clearTrialStorage();
        clearSharedSessionStorage();
        authMode = 'admin';
        trialSessionId = null;
        sharedSessionId = null;
        if (adminPinInput) adminPinInput.value = '';
        applyAuthModeUI();
        hideAuthModal();
        await initPostAuth();
      } else {
        authErrorMsg.textContent = data.error || 'Incorrect Admin Passcode.';
        authErrorMsg.style.display = 'block';
      }
    } catch (e) {
      authErrorMsg.textContent = 'Connection error: ' + e.message;
      authErrorMsg.style.display = 'block';
    }
  });
}

if (btnGiveItATry) {
  btnGiveItATry.addEventListener('click', () => {
    startTemporaryTrialSession();
  });
}

if (btnExitTrial) {
  btnExitTrial.addEventListener('click', () => {
    exitTrialSession();
  });
}

if (adminPinInput) {
  adminPinInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      btnSubmitAuth.click();
    }
  });
}

if (btnLogout) {
  btnLogout.addEventListener('click', async () => {
    if (authMode === 'trial') {
      exitTrialSession();
      return;
    }
    stopMicrophone();
    if (ws) {
      try { ws.onclose = null; ws.close(); } catch (_) {}
      ws = null;
    }
    if (authMode === 'session') {
      const sid = sharedSessionId || currentSessionId;
      clearSharedSessionStorage();
      authMode = null;
      sharedSessionId = null;
      const info = sid ? await fetchShareInfo(sid) : null;
      if (info && info.exists && info.shareEnabled) {
        pendingSharedSessionInfo = info;
        showAuthModal({ mode: 'shared', info });
      } else {
        pendingSharedSessionInfo = null;
        showAuthModal({ mode: 'master' });
      }
      return;
    }
    localStorage.removeItem('mosq_admin_token');
    authMode = null;
    showAuthModal({ mode: 'master' });
  });
}

// ─── SESSIONS VIEW SWITCHER ───
function setupViewRouting() {
  applyAuthModeUI();
  if (authMode === 'trial' && trialSessionId) {
    currentSessionId = trialSessionId;
  } else if (authMode === 'session' && sharedSessionId) {
    currentSessionId = sharedSessionId;
  }
  if (!currentSessionId && authMode === 'admin') {
    // Show Sessions Management View (Master Admin only)
    if (viewSessionsList) viewSessionsList.style.display = 'block';
    if (viewSessionConsole) viewSessionConsole.style.display = 'none';
    const viewAff = document.getElementById('view-affiliates');
    if (viewAff) viewAff.style.display = 'none';
    if (btnNavSessions) btnNavSessions.style.display = 'none';
    updateHeaderShareButton();
    mosqueTitle.textContent = 'NoorPath — Mosque Sessions';
    mosqueSubtitle.textContent = 'Multi-Mosque Live Khutbah Manager';
    loadAllSessionsList();
  } else if (currentSessionId) {
    // Show Console View for specific session
    if (viewSessionsList) viewSessionsList.style.display = 'none';
    if (viewSessionConsole) viewSessionConsole.style.display = 'block';
    const viewAff = document.getElementById('view-affiliates');
    if (viewAff) viewAff.style.display = 'none';
    if (btnNavSessions && authMode === 'admin') {
      btnNavSessions.style.display = 'inline-flex';
      btnNavSessions.onclick = () => {
        window.location.href = '/admin.html';
      };
    }
    updateHeaderShareButton();
    initConsoleSession(currentSessionId);
  }
}

window.NoorPathAdmin = {
  getAuthMode: () => authMode,
  getAdminToken: () => {
    try { return localStorage.getItem('mosq_admin_token'); } catch (_) { return null; }
  },
  showAffiliatesView: () => {
    if (authMode !== 'admin') return false;
    if (viewSessionsList) viewSessionsList.style.display = 'none';
    if (viewSessionConsole) viewSessionConsole.style.display = 'none';
    const viewAff = document.getElementById('view-affiliates');
    if (viewAff) viewAff.style.display = 'block';
    if (btnNavSessions) {
      btnNavSessions.style.display = 'inline-flex';
      btnNavSessions.onclick = () => window.NoorPathAdmin.showSessionsView();
    }
    if (btnHeaderShare) btnHeaderShare.style.display = 'none';
    if (mosqueTitle) mosqueTitle.textContent = 'NoorPath — Affiliate Dashboard';
    if (mosqueSubtitle) mosqueSubtitle.textContent = 'Coupons, Influencer Attribution & Commissions';
    return true;
  },
  showSessionsView: () => {
    const viewAff = document.getElementById('view-affiliates');
    if (viewAff) viewAff.style.display = 'none';
    if (currentSessionId) {
      window.location.href = '/admin.html';
      return;
    }
    if (viewSessionsList) viewSessionsList.style.display = 'block';
    if (viewSessionConsole) viewSessionConsole.style.display = 'none';
    if (btnNavSessions) btnNavSessions.style.display = 'none';
    if (mosqueTitle) mosqueTitle.textContent = 'NoorPath — Mosque Sessions';
    if (mosqueSubtitle) mosqueSubtitle.textContent = 'Multi-Mosque Live Khutbah Manager';
    loadAllSessionsList();
  }
};

// Load and Render All Mosque Sessions
async function loadAllSessionsList() {
  try {
    const res = await fetch('/api/sessions');
    if (!res.ok) return;
    const sessions = await res.json();

    sessionsGridContainer.innerHTML = '';
    if (!sessions || sessions.length === 0) {
      sessionsGridContainer.innerHTML = `
        <div style="grid-column: 1 / -1; text-align: center; padding: 2.5rem 1.5rem; color: #94a3b8; border: 1px dashed rgba(148, 163, 184, 0.25); border-radius: 12px;">
          <div style="font-size: 1.05rem; font-weight: 600; color: #e2e8f0; margin-bottom: 0.35rem;">No mosque sessions yet</div>
          <div style="font-size: 0.85rem;">Create a new session above to start translating.</div>
        </div>
      `;
      return;
    }
    sessions.forEach(sess => {
      const stats = sess.stats || { totalAttendees: 0, totalTVDisplays: 0 };
      const card = document.createElement('div');
      card.className = `session-card-item ${sess.status === 'active' ? 'active' : ''}`;

      const statusMap = {
        active: { class: 'active', text: '● LIVE' },
        paused: { class: 'paused', text: '⏸ PAUSED' },
        idle: { class: 'idle', text: '⏳ WAITING / IDLE' },
        ended: { class: 'ended', text: '⏹ CONCLUDED' }
      };
      const badgeInfo = statusMap[sess.status] || statusMap.idle;

      const shareBadgeHtml = sess.shareEnabled
        ? `<span class="badge-status active" style="background: rgba(56, 189, 248, 0.14); border-color: rgba(56, 189, 248, 0.4); color: #7dd3fc;">🔗 SHARED</span>`
        : '';

      card.innerHTML = `
        <div>
          <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 0.4rem; margin-bottom: 0.5rem;">
            <h3 style="font-size: 1.15rem; font-weight: 700; color: #fff;">${escapeHtml(sess.mosqueName)}</h3>
            <div style="display: flex; gap: 0.35rem; flex-wrap: wrap; justify-content: flex-end;">
              ${shareBadgeHtml}
              <span class="badge-status ${badgeInfo.class}">${badgeInfo.text}</span>
            </div>
          </div>
          <div style="font-size: 0.8rem; color: #94a3b8; font-family: monospace; margin-bottom: 0.75rem;">
            ID: ${escapeHtml(sess.id)}
          </div>
          <div style="display: flex; gap: 1rem; font-size: 0.82rem; color: var(--text-secondary);">
            <span>👥 <strong>${stats.totalAttendees}</strong> Listeners</span>
            <span>📺 <strong>${stats.totalTVDisplays}</strong> TV Screen</span>
          </div>
        </div>

        <div style="display: flex; gap: 0.5rem; flex-wrap: wrap; margin-top: 0.5rem;">
          <a href="/admin.html?session=${encodeURIComponent(sess.id)}" class="btn btn-primary" style="flex: 1 1 100%; text-align: center; font-size: 0.84rem; padding: 0.48rem;">
            🎙️ Open Pulpit Console →
          </a>
          <button type="button" class="btn btn-secondary btn-share-session" data-session-id="${escapeHtml(sess.id)}" data-mosque-name="${escapeHtml(sess.mosqueName)}" data-share-enabled="${sess.shareEnabled ? '1' : '0'}" style="flex: 1; font-size: 0.82rem; padding: 0.45rem; ${sess.shareEnabled ? 'border-color: rgba(16, 185, 129, 0.5); color: #6ee7b7;' : ''}">
            ${sess.shareEnabled ? '🔗 Shared ✓' : '🔗 Share'}
          </button>
          <button type="button" class="btn btn-secondary btn-edit-session" data-session-id="${escapeHtml(sess.id)}" data-mosque-name="${escapeHtml(sess.mosqueName)}" data-lang="${escapeHtml(sess.primaryLanguage || 'en')}" style="flex: 1; font-size: 0.82rem; padding: 0.45rem;">
            ✏️ Edit
          </button>
          <button type="button" class="btn btn-secondary btn-show-session-history" data-session-id="${escapeHtml(sess.id)}" data-mosque-name="${escapeHtml(sess.mosqueName)}" style="flex: 1; font-size: 0.82rem; padding: 0.45rem;">
            📜 History (${sess.historyCount || 0})
          </button>
          <button type="button" class="btn btn-secondary btn-show-session-qr" data-session-id="${escapeHtml(sess.id)}" data-mosque-name="${escapeHtml(sess.mosqueName)}" data-lang="${escapeHtml(sess.primaryLanguage || 'en')}" style="flex: 1; font-size: 0.82rem; padding: 0.45rem;">
            📱 QR Code
          </button>
          <a href="/display.html?session=${encodeURIComponent(sess.id)}" target="_blank" class="btn btn-secondary" style="flex: 1; font-size: 0.82rem; padding: 0.45rem;">
            📺 TV Display ↗
          </a>
          <button type="button" class="btn btn-danger btn-delete-session" data-session-id="${escapeHtml(sess.id)}" data-mosque-name="${escapeHtml(sess.mosqueName)}" style="flex: 1 1 100%; font-size: 0.8rem; padding: 0.42rem; display: flex; align-items: center; justify-content: center; gap: 0.35rem; background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.35); color: #fca5a5; cursor: pointer; transition: all 0.2s;">
            🗑️ Delete Session
          </button>
        </div>
      `;
      sessionsGridContainer.appendChild(card);
    });

    // Wire up Share Session buttons
    document.querySelectorAll('.btn-share-session').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const sid = e.currentTarget.getAttribute('data-session-id');
        const mname = e.currentTarget.getAttribute('data-mosque-name');
        const enabled = e.currentTarget.getAttribute('data-share-enabled') === '1';
        openShareSessionModal(sid, mname, enabled);
      });
    });

    // Wire up Edit Session buttons
    document.querySelectorAll('.btn-edit-session').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const sid = e.currentTarget.getAttribute('data-session-id');
        const mname = e.currentTarget.getAttribute('data-mosque-name');
        const lang = e.currentTarget.getAttribute('data-lang') || 'en';
        openEditSessionModal(sid, mname, lang);
      });
    });

    // Wire up Session History buttons
    document.querySelectorAll('.btn-show-session-history').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const sid = e.currentTarget.getAttribute('data-session-id');
        const mname = e.currentTarget.getAttribute('data-mosque-name');
        openSessionHistoryModal(sid, mname);
      });
    });

    // Wire up QR Code preview buttons
    document.querySelectorAll('.btn-show-session-qr').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const sid = e.currentTarget.getAttribute('data-session-id');
        const mname = e.currentTarget.getAttribute('data-mosque-name');
        const lang = e.currentTarget.getAttribute('data-lang') || 'en';
        openQrModal(sid, mname, lang);
      });
    });

    // Wire up Delete Session buttons
    document.querySelectorAll('.btn-delete-session').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const sid = e.currentTarget.getAttribute('data-session-id');
        const mname = e.currentTarget.getAttribute('data-mosque-name') || sid;
        const ok = confirm(`Are you sure you want to permanently delete session "${mname}" (${sid})?\nThis cannot be undone.`);
        if (!ok) return;

        try {
          const res = await fetch(`/api/session/${encodeURIComponent(sid)}`, {
            method: 'DELETE'
          });
          if (res.ok) {
            await loadAllSessionsList();
          } else {
            alert('Failed to delete session. Please try again.');
          }
        } catch (err) {
          console.warn('Error deleting session:', err);
          alert('Error deleting session: ' + err.message);
        }
      });
    });
  } catch (err) {
    console.warn('Failed loading sessions:', err.message);
  }
}

function openQrModal(sessionId, mosqueName, lang = 'en') {
  const joinUrl = `${window.location.origin}/join.html?session=${encodeURIComponent(sessionId)}&lang=${encodeURIComponent(lang)}`;
  if (qrModalMosqueName) qrModalMosqueName.textContent = mosqueName || sessionId;
  if (qrModalImg) {
    qrModalImg.src = `/api/qrcode?text=${encodeURIComponent(joinUrl)}`;
    qrModalImg.onerror = () => {
      qrModalImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(joinUrl)}`;
    };
  }
  if (qrModalLinkText) qrModalLinkText.textContent = joinUrl;
  if (btnOpenQrModalLink) btnOpenQrModalLink.href = joinUrl;
  if (btnCopyQrModalLink) {
    btnCopyQrModalLink.onclick = () => {
      navigator.clipboard.writeText(joinUrl).then(() => {
        btnCopyQrModalLink.textContent = '✅ Copied!';
        setTimeout(() => btnCopyQrModalLink.textContent = '📋 Copy Link', 2000);
      });
    };
  }
  if (modalQrPreview) modalQrPreview.style.display = 'flex';
}

if (btnCloseQrModal) {
  btnCloseQrModal.addEventListener('click', () => {
    if (modalQrPreview) modalQrPreview.style.display = 'none';
  });
}

// ─── EDIT MOSQUE SESSION MODAL (Master Admin Only) ───
function openEditSessionModal(sessionId, mosqueName, primaryLanguage = 'en') {
  if (!modalEditSession) return;
  if (editSessionIdHidden) editSessionIdHidden.value = sessionId || '';
  if (editMosqueNameInput) editMosqueNameInput.value = mosqueName || '';
  if (editPrimaryLangSelect) editPrimaryLangSelect.value = primaryLanguage || 'en';
  if (editSessionError) editSessionError.style.display = 'none';
  modalEditSession.style.display = 'flex';
  if (editMosqueNameInput) setTimeout(() => editMosqueNameInput.focus(), 80);
}

function closeEditSessionModal() {
  if (modalEditSession) modalEditSession.style.display = 'none';
}

if (btnCloseEditModal) btnCloseEditModal.addEventListener('click', closeEditSessionModal);
if (btnCancelEdit) btnCancelEdit.addEventListener('click', closeEditSessionModal);

if (btnSubmitEdit) {
  btnSubmitEdit.addEventListener('click', async () => {
    const sid = editSessionIdHidden ? editSessionIdHidden.value.trim() : '';
    const mName = editMosqueNameInput ? editMosqueNameInput.value.trim() : '';
    const lang = editPrimaryLangSelect ? editPrimaryLangSelect.value : 'en';
    if (!sid || !mName) {
      if (editSessionError) {
        editSessionError.textContent = 'Please enter a Mosque / Center Name.';
        editSessionError.style.display = 'block';
      }
      return;
    }
    btnSubmitEdit.disabled = true;
    btnSubmitEdit.textContent = '⏳ Saving...';
    if (editSessionError) editSessionError.style.display = 'none';
    try {
      const res = await fetch(`/api/session/${encodeURIComponent(sid)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mosqueName: mName, primaryLanguage: lang })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        closeEditSessionModal();
        if (currentSessionId && currentSessionId === sid && mosqueTitle) {
          mosqueTitle.textContent = `${data.session.mosqueName} — Pulpit Console`;
          if (currentSessionMeta) {
            currentSessionMeta.mosqueName = data.session.mosqueName;
            currentSessionMeta.primaryLanguage = data.session.primaryLanguage;
          }
        } else {
          await loadAllSessionsList();
        }
      } else if (editSessionError) {
        editSessionError.textContent = data.error || 'Could not update session.';
        editSessionError.style.display = 'block';
      }
    } catch (err) {
      if (editSessionError) {
        editSessionError.textContent = 'Error updating session: ' + err.message;
        editSessionError.style.display = 'block';
      }
    } finally {
      btnSubmitEdit.disabled = false;
      btnSubmitEdit.textContent = '💾 Save Changes';
    }
  });
}

// ─── SHARE SESSION CONSOLE MODAL (Master Admin Only) ───
function getShareConsoleUrl(sessionId) {
  return `${window.location.origin}/admin.html?session=${encodeURIComponent(sessionId)}&shared=1`;
}

function setShareModalFeedback(message, isError = false) {
  if (!shareModalFeedback) return;
  if (!message) {
    shareModalFeedback.style.display = 'none';
    return;
  }
  shareModalFeedback.textContent = message;
  shareModalFeedback.style.display = 'block';
  shareModalFeedback.style.background = isError ? 'rgba(239, 68, 68, 0.14)' : 'rgba(16, 185, 129, 0.16)';
  shareModalFeedback.style.border = isError ? '1px solid rgba(239, 68, 68, 0.35)' : '1px solid rgba(16, 185, 129, 0.4)';
  shareModalFeedback.style.color = isError ? '#fca5a5' : '#6ee7b7';
}

function renderShareModalState(sessionId, mosqueName, shareEnabled, savedPlainPassword = null) {
  if (shareSessionIdHidden) shareSessionIdHidden.value = sessionId || '';
  if (shareModalMosqueSub) {
    shareModalMosqueSub.textContent = `${mosqueName || sessionId} (${sessionId})`;
  }
  lastSavedSharePassword = savedPlainPassword;

  if (shareEnabled) {
    if (shareStatusBanner) {
      shareStatusBanner.style.background = 'rgba(16, 185, 129, 0.14)';
      shareStatusBanner.style.borderColor = 'rgba(16, 185, 129, 0.42)';
      shareStatusBanner.style.color = '#6ee7b7';
    }
    if (shareStatusText) shareStatusText.textContent = '✅ Sharing Active (Password Protected) — Ready to hand over to the Imam.';
    if (btnSaveSharePassword) btnSaveSharePassword.textContent = '🔐 Update Session Password';
    const shareUrl = getShareConsoleUrl(sessionId);
    if (shareLinkDisplay) shareLinkDisplay.textContent = shareUrl;
    if (shareLinkSection) shareLinkSection.style.display = 'block';
    if (shareDisableRow) shareDisableRow.style.display = 'flex';
    if (btnCopyShareBundle) {
      btnCopyShareBundle.style.display = savedPlainPassword ? 'inline-flex' : 'none';
    }
  } else {
    if (shareStatusBanner) {
      shareStatusBanner.style.background = 'rgba(148, 163, 184, 0.12)';
      shareStatusBanner.style.borderColor = 'rgba(148, 163, 184, 0.28)';
      shareStatusBanner.style.color = '#cbd5e1';
    }
    if (shareStatusText) shareStatusText.textContent = '🔒 Sharing is currently disabled. Set a password below to generate a link.';
    if (btnSaveSharePassword) btnSaveSharePassword.textContent = '🔐 Save Password & Enable Share Link';
    if (shareLinkSection) shareLinkSection.style.display = 'none';
    if (shareDisableRow) shareDisableRow.style.display = 'none';
    if (btnCopyShareBundle) btnCopyShareBundle.style.display = 'none';
  }
}

async function openShareSessionModal(sessionId, mosqueName, shareEnabled = false) {
  if (!modalShareSession || authMode !== 'admin') return;
  if (sharePasswordInput) {
    sharePasswordInput.value = '';
    sharePasswordInput.type = 'password';
  }
  setShareModalFeedback('');
  renderShareModalState(sessionId, mosqueName, Boolean(shareEnabled), null);
  modalShareSession.style.display = 'flex';

  // Refresh latest state from server so status is always accurate
  const info = await fetchShareInfo(sessionId);
  if (info && info.exists) {
    renderShareModalState(info.sessionId, info.mosqueName || mosqueName, Boolean(info.shareEnabled), null);
  }
  if (sharePasswordInput) setTimeout(() => sharePasswordInput.focus(), 80);
}

function closeShareSessionModal() {
  if (modalShareSession) modalShareSession.style.display = 'none';
  lastSavedSharePassword = null;
}

if (btnCloseShareModal) btnCloseShareModal.addEventListener('click', closeShareSessionModal);

if (btnHeaderShare) {
  btnHeaderShare.addEventListener('click', () => {
    if (authMode !== 'admin' || !currentSessionId) return;
    const mName = (currentSessionMeta && currentSessionMeta.mosqueName) || currentSessionId;
    const enabled = Boolean(currentSessionMeta && currentSessionMeta.shareEnabled);
    openShareSessionModal(currentSessionId, mName, enabled);
  });
}

if (btnToggleSharePwdVis && sharePasswordInput) {
  btnToggleSharePwdVis.addEventListener('click', () => {
    const isHidden = sharePasswordInput.type === 'password';
    sharePasswordInput.type = isHidden ? 'text' : 'password';
    btnToggleSharePwdVis.textContent = isHidden ? '🙈' : '👁️';
  });
}

if (btnGenerateSharePwd && sharePasswordInput) {
  btnGenerateSharePwd.addEventListener('click', () => {
    const words = ['noor', 'masjid', 'salam', 'huda', 'badr', 'falah', 'khutbah', 'rahma'];
    const word = words[Math.floor(Math.random() * words.length)];
    const digits = String(Math.floor(1000 + Math.random() * 9000));
    sharePasswordInput.value = `${word}-${digits}`;
    sharePasswordInput.type = 'text';
    if (btnToggleSharePwdVis) btnToggleSharePwdVis.textContent = '🙈';
  });
}

if (btnSaveSharePassword) {
  btnSaveSharePassword.addEventListener('click', async () => {
    const sid = shareSessionIdHidden ? shareSessionIdHidden.value.trim() : '';
    const pwd = sharePasswordInput ? sharePasswordInput.value.trim() : '';
    if (!sid) return;
    if (pwd.length < 4) {
      setShareModalFeedback('Please enter a session password with at least 4 characters.', true);
      return;
    }
    btnSaveSharePassword.disabled = true;
    btnSaveSharePassword.textContent = '⏳ Saving Password...';
    setShareModalFeedback('');
    try {
      const res = await fetch(`/api/session/${encodeURIComponent(sid)}/share`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: true, password: pwd })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (currentSessionMeta && currentSessionMeta.id === sid) {
          currentSessionMeta.shareEnabled = true;
          updateHeaderShareButton();
        }
        renderShareModalState(sid, data.mosqueName, true, pwd);
        setShareModalFeedback('✅ Password saved! Share the link & password below with the Imam.', false);
        if (!currentSessionId) loadAllSessionsList();
      } else {
        setShareModalFeedback(data.error || 'Could not save share password.', true);
      }
    } catch (err) {
      setShareModalFeedback('Connection error: ' + err.message, true);
    } finally {
      btnSaveSharePassword.disabled = false;
      if (btnSaveSharePassword.textContent.includes('Saving')) {
        btnSaveSharePassword.textContent = '🔐 Update Session Password';
      }
    }
  });
}

if (btnCopyShareLink) {
  btnCopyShareLink.addEventListener('click', () => {
    const url = shareLinkDisplay ? shareLinkDisplay.textContent.trim() : '';
    if (!url) return;
    navigator.clipboard.writeText(url).then(() => {
      btnCopyShareLink.textContent = '✅ Link Copied!';
      setTimeout(() => { btnCopyShareLink.textContent = '📋 Copy Link'; }, 2000);
    }).catch(() => {});
  });
}

if (btnCopyShareBundle) {
  btnCopyShareBundle.addEventListener('click', () => {
    const url = shareLinkDisplay ? shareLinkDisplay.textContent.trim() : '';
    const sub = shareModalMosqueSub ? shareModalMosqueSub.textContent.trim() : 'Mosque Session';
    if (!url || !lastSavedSharePassword) return;
    const bundle = `NoorPath — Shared Mosque Console\nSession: ${sub}\nConsole Link: ${url}\nPassword: ${lastSavedSharePassword}`;
    navigator.clipboard.writeText(bundle).then(() => {
      btnCopyShareBundle.textContent = '✅ Copied Both!';
      setTimeout(() => { btnCopyShareBundle.textContent = '📋 Copy Link + Password'; }, 2200);
    }).catch(() => {});
  });
}

if (btnDisableSharing) {
  btnDisableSharing.addEventListener('click', async () => {
    const sid = shareSessionIdHidden ? shareSessionIdHidden.value.trim() : '';
    if (!sid) return;
    const ok = confirm('Disable sharing for this session?\nAnyone currently logged in with the shared password will be signed out immediately.');
    if (!ok) return;
    btnDisableSharing.disabled = true;
    try {
      const res = await fetch(`/api/session/${encodeURIComponent(sid)}/share`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: false })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (currentSessionMeta && currentSessionMeta.id === sid) {
          currentSessionMeta.shareEnabled = false;
          updateHeaderShareButton();
        }
        if (sharePasswordInput) sharePasswordInput.value = '';
        renderShareModalState(sid, data.mosqueName, false, null);
        setShareModalFeedback('Sharing disabled and all shared access revoked.', false);
        if (!currentSessionId) loadAllSessionsList();
      } else {
        setShareModalFeedback(data.error || 'Failed to disable sharing.', true);
      }
    } catch (err) {
      setShareModalFeedback('Connection error: ' + err.message, true);
    } finally {
      btnDisableSharing.disabled = false;
    }
  });
}

// ─── SESSION HISTORY MODAL ───
async function openSessionHistoryModal(sessionId, mosqueName) {
  if (!modalSessionHistory) return;
  modalSessionHistory.style.display = 'flex';

  if (histModalTitle) {
    histModalTitle.textContent = `${mosqueName || sessionId} — Sermon History`;
  }
  if (histModalSubtitle) {
    histModalSubtitle.textContent = `Session ID: ${sessionId} • Multi-day sermon archive`;
  }
  if (histModalCountBadge) {
    histModalCountBadge.textContent = 'Loading...';
  }
  if (btnArchiveCurrentNow) {
    btnArchiveCurrentNow.dataset.sessionId = sessionId;
  }
  if (histModalBody) {
    histModalBody.innerHTML = '<div style="text-align: center; padding: 2rem; color: #94a3b8;">Loading recorded sermon history...</div>';
  }

  try {
    const res = await fetch(`/api/session/${encodeURIComponent(sessionId)}/history`);
    if (!res.ok) throw new Error('Failed to fetch history');
    const runs = await res.json();

    if (histModalCountBadge) {
      histModalCountBadge.textContent = `${runs.length} Run${runs.length === 1 ? '' : 's'}`;
    }

    if (!histModalBody) return;

    if (!runs || runs.length === 0) {
      histModalBody.innerHTML = `
        <div style="text-align: center; padding: 3rem 1.5rem; background: rgba(15, 23, 42, 0.6); border: 1px dashed rgba(148, 163, 184, 0.2); border-radius: 12px;">
          <div style="font-size: 2.2rem; margin-bottom: 0.5rem;">📜</div>
          <h4 style="font-size: 1.05rem; font-weight: 700; color: #f8fafc; margin-bottom: 0.35rem;">No History Runs Yet</h4>
          <p style="font-size: 0.85rem; color: #94a3b8; max-width: 420px; margin: 0 auto 1.25rem; line-height: 1.5;">
            Sermon runs are automatically archived here when a session ends, clears, or restarts on a new day.
          </p>
          <p style="font-size: 0.8rem; color: #64748b;">
            💡 Tip: Click <strong>"💾 Archive Current"</strong> above to snapshot current speech immediately.
          </p>
        </div>
      `;
      return;
    }

    let html = `
      <div style="margin-bottom: 0.5rem; display: flex; justify-content: space-between; align-items: center;">
        <span style="font-size: 0.85rem; color: #94a3b8;">Found <strong style="color: #38bdf8;">${runs.length}</strong> recorded sermon ${runs.length === 1 ? 'run' : 'runs'}:</span>
      </div>
      <div style="display: flex; flex-direction: column; gap: 1.25rem;">
    `;

    runs.forEach((run, index) => {
      const tvLangUpper = (run.tvLanguage || 'en').toUpperCase();
      const transcripts = run.transcripts || [];
      const totalAttendance = run.totalAttendance !== undefined ? run.totalAttendance : ((run.attendance && run.attendance.total) || 0);
      const phoneCount = (run.attendance && run.attendance.phoneAttendees) || run.phoneAttendees || 0;
      const tvCount = (run.attendance && run.attendance.computerDisplays) || run.computerDisplays || 0;

      html += `
        <div class="history-run-card" style="background: rgba(15, 23, 42, 0.85); border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 10px; overflow: hidden; box-shadow: 0 4px 14px rgba(0,0,0,0.3);">
          <!-- Header Bar -->
          <div style="padding: 1rem 1.25rem; background: rgba(30, 41, 59, 0.6); border-bottom: 1px solid rgba(255, 255, 255, 0.08); display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0.75rem;">
            <div>
              <div style="display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.35rem;">
                <span style="font-weight: 800; font-size: 0.72rem; padding: 2px 7px; border-radius: 4px; background: rgba(56, 189, 248, 0.15); border: 1px solid rgba(56, 189, 248, 0.35); color: #7dd3fc;">
                  #${runs.length - index}
                </span>
                <h4 style="font-size: 1.05rem; font-weight: 700; color: #f8fafc; margin: 0;">
                  📅 ${escapeHtml(run.dateDisplay)}
                </h4>
                <span style="font-size: 0.85rem; color: #94a3b8; margin-left: 0.25rem;">
                  🕒 ${escapeHtml(run.timeDisplay)}
                </span>
              </div>
              <div style="display: flex; flex-wrap: wrap; gap: 0.75rem; font-size: 0.8rem; color: #cbd5e1;">
                <span>⏱️ Duration: <strong>${escapeHtml(run.durationDisplay)}</strong></span>
                <span>👥 Attendance: <strong>${totalAttendance}</strong> <span style="color: #64748b;">(📱 ${phoneCount} Phone, 📺 ${tvCount} TV)</span></span>
                <span>📺 TV Translation: <strong style="color: #10b981;">${tvLangUpper}</strong></span>
                <span>🗣️ <strong>${transcripts.length}</strong> Spoken Lines</span>
              </div>
            </div>
            <div style="display: flex; gap: 0.5rem; align-items: center;">
              <button type="button" class="btn btn-secondary btn-toggle-run-transcripts" data-target="run-trans-${index}" style="font-size: 0.78rem; padding: 0.35rem 0.75rem;">
                👁️ View Transcripts (${transcripts.length})
              </button>
              <button type="button" class="btn btn-danger btn-delete-history-run" data-history-id="${run.id}" data-session-id="${sessionId}" data-mosque-name="${mosqueName || sessionId}" style="font-size: 0.78rem; padding: 0.35rem 0.65rem; background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.3); color: #fca5a5; cursor: pointer;">
                🗑️
              </button>
            </div>
          </div>

          <!-- Transcripts Container (Collapsible) -->
          <div id="run-trans-${index}" style="display: none; padding: 1rem 1.25rem; background: rgba(10, 17, 30, 0.95); max-height: 380px; overflow-y: auto; border-top: 1px solid rgba(255, 255, 255, 0.05);">
            ${transcripts.length === 0 ? '<div style="color: #64748b; font-size: 0.85rem; font-style: italic;">No speech transcripts recorded in this run.</div>' : `
              <div style="display: flex; flex-direction: column; gap: 0.85rem;">
                ${transcripts.map((t, tIdx) => `
                  <div style="padding-bottom: 0.75rem; border-bottom: 1px solid rgba(255, 255, 255, 0.06);">
                    <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 0.35rem;">
                      <span style="font-size: 0.72rem; color: #64748b; font-family: monospace;">Line ${tIdx + 1}</span>
                      <div style="font-family: var(--font-arabic); direction: rtl; text-align: right; color: #fef08a; font-size: 1.15rem; line-height: 1.6; flex: 1; margin-left: 1rem;">
                        ${escapeHtml(t.original)}
                      </div>
                    </div>
                    <div style="color: #6ee7b7; font-size: 0.92rem; line-height: 1.5; padding-left: 0.5rem; border-left: 2px solid #10b981;">
                      ➔ ${escapeHtml(t.translation || '(No translation)')}
                    </div>
                  </div>
                `).join('')}
              </div>
            `}
          </div>
        </div>
      `;
    });

    html += '</div>';
    histModalBody.innerHTML = html;

    // Wire up toggle transcripts buttons
    document.querySelectorAll('.btn-toggle-run-transcripts').forEach(btn => {
      btn.addEventListener('click', () => {
        const targetId = btn.getAttribute('data-target');
        const targetEl = document.getElementById(targetId);
        if (targetEl) {
          const isHidden = targetEl.style.display === 'none';
          targetEl.style.display = isHidden ? 'block' : 'none';
          btn.textContent = isHidden ? '🙈 Hide Transcripts' : `👁️ View Transcripts (${btn.textContent.match(/\d+/) ? btn.textContent.match(/\d+/)[0] : ''})`;
        }
      });
    });

    // Wire up delete history run buttons
    document.querySelectorAll('.btn-delete-history-run').forEach(btn => {
      btn.addEventListener('click', async () => {
        const hid = btn.getAttribute('data-history-id');
        const sid = btn.getAttribute('data-session-id');
        const mname = btn.getAttribute('data-mosque-name');
        if (!confirm('Are you sure you want to delete this recorded sermon history run?')) return;

        try {
          const dRes = await fetch(`/api/history/${encodeURIComponent(hid)}`, { method: 'DELETE' });
          if (dRes.ok) {
            openSessionHistoryModal(sid, mname);
            loadAllSessionsList(); // update run count on session cards
          } else {
            alert('Failed to delete history run.');
          }
        } catch (err) {
          alert('Delete error: ' + err.message);
        }
      });
    });

  } catch (err) {
    if (histModalBody) {
      histModalBody.innerHTML = `<div style="text-align: center; padding: 2rem; color: #fca5a5;">Error loading history: ${escapeHtml(err.message)}</div>`;
    }
  }
}

if (btnCloseHistModal) {
  btnCloseHistModal.addEventListener('click', () => {
    if (modalSessionHistory) modalSessionHistory.style.display = 'none';
  });
}

if (btnHeaderHistory) {
  btnHeaderHistory.addEventListener('click', () => {
    if (!currentSessionId) return;
    const mName = mosqueTitle ? mosqueTitle.textContent.replace(' — Pulpit Console', '').trim() : currentSessionId;
    openSessionHistoryModal(currentSessionId, mName);
  });
}

if (btnArchiveCurrentNow) {
  btnArchiveCurrentNow.addEventListener('click', async () => {
    const sid = btnArchiveCurrentNow.dataset.sessionId || currentSessionId;
    if (!sid) return;
    try {
      btnArchiveCurrentNow.disabled = true;
      btnArchiveCurrentNow.textContent = 'Archiving...';
      const res = await fetch(`/api/session/${encodeURIComponent(sid)}/archive-current`, {
        method: 'POST'
      });
      const data = await res.json();
      if (res.ok && data.success) {
        const mName = mosqueTitle ? mosqueTitle.textContent.replace(' — Pulpit Console', '').trim() : sid;
        await openSessionHistoryModal(sid, mName);
        loadAllSessionsList();
      } else {
        alert(data.error || 'No active speech to archive in this session yet.');
      }
    } catch (err) {
      alert('Error archiving session: ' + err.message);
    } finally {
      btnArchiveCurrentNow.disabled = false;
      btnArchiveCurrentNow.textContent = '💾 Archive Current';
    }
  });
}

// Create New Session Modal Logic
if (btnOpenCreateModal) {
  btnOpenCreateModal.addEventListener('click', () => {
    modalCreateSession.style.display = 'flex';
    newMosqueNameInput.value = '';
    newSessionIdInput.value = '';
    newMosqueNameInput.focus();
  });
}

if (btnCloseCreateModal) btnCloseCreateModal.addEventListener('click', () => modalCreateSession.style.display = 'none');
if (btnCancelCreate) btnCancelCreate.addEventListener('click', () => modalCreateSession.style.display = 'none');

if (newMosqueNameInput) {
  newMosqueNameInput.addEventListener('input', () => {
    // Auto-slugify mosque name with secure random suffix
    const slug = newMosqueNameInput.value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)+/g, '');
    if (slug) {
      if (!newSessionIdInput.dataset.token) {
        newSessionIdInput.dataset.token = Math.random().toString(36).substring(2, 8);
      }
      newSessionIdInput.value = `${slug}-${newSessionIdInput.dataset.token}`;
    } else {
      newSessionIdInput.value = '';
      delete newSessionIdInput.dataset.token;
    }
  });
}

if (btnOpenCreateModal) {
  btnOpenCreateModal.addEventListener('click', () => {
    modalCreateSession.style.display = 'flex';
    newMosqueNameInput.value = '';
    if (newSessionIdInput) {
      delete newSessionIdInput.dataset.token;
      newSessionIdInput.value = '';
    }
    newMosqueNameInput.focus();
  });
}

if (btnSubmitCreate) {
  btnSubmitCreate.addEventListener('click', async () => {
    const mosqueName = newMosqueNameInput.value.trim();
    const sessionId = newSessionIdInput.value.trim();
    const primaryLanguage = newPrimaryLangSelect.value;

    if (!mosqueName || !sessionId) {
      alert('Please fill in both the Mosque Name and Session ID.');
      return;
    }

    try {
      btnSubmitCreate.disabled = true;
      btnSubmitCreate.textContent = 'Creating...';
      const res = await fetch('/api/session/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, mosqueName, primaryLanguage })
      });
      if (res.ok) {
        const createdSession = await res.json();
        modalCreateSession.style.display = 'none';
        window.location.href = `/admin.html?session=${encodeURIComponent(createdSession.id || sessionId)}`;
      } else {
        const err = await res.json();
        alert('Error creating session: ' + (err.error || 'Failed'));
        btnSubmitCreate.disabled = false;
        btnSubmitCreate.textContent = 'Create & Launch Console →';
      }
    } catch (e) {
      alert('Error: ' + e.message);
      btnSubmitCreate.disabled = false;
      btnSubmitCreate.textContent = 'Create & Launch Console →';
    }
  });
}

// ─── STRICT CONTROL LOCKING LOGIC ───
function updateControlLockState() {
  const isLive = (sessionStatus === 'active');

  // Lock or Unlock Live Mic
  btnToggleMic.disabled = !isLive;

  // Lock or Unlock Manual Text Injection
  manualInput.disabled = !isLive;
  btnInject.disabled = !isLive;

  if (isLive) {
    manualInput.placeholder = 'Type or paste Arabic text / Ayah to test...';
    lockBanner.className = 'control-lock-banner unlocked';
    lockBannerIcon.textContent = '🟢';
    lockBannerText.innerHTML = '<strong>Session is LIVE!</strong> Microphone input and live translation broadcasting are enabled.';
  } else if (sessionStatus === 'paused') {
    manualInput.placeholder = 'Session paused. Click "▶ Resume" to continue...';
    lockBanner.className = 'control-lock-banner';
    lockBannerIcon.textContent = '⏸';
    lockBannerText.innerHTML = '<strong>Session is PAUSED.</strong> Translation is paused. Click <strong>"▶ Resume"</strong> to continue.';
    if (micActive) stopMicrophone();
  } else {
    manualInput.placeholder = 'Click "▶ Start" first to enable live translation testing...';
    lockBanner.className = 'control-lock-banner';
    lockBannerIcon.textContent = '🔒';
    lockBannerText.innerHTML = 'Controls are locked. Click <strong>"▶ Start"</strong> to activate the microphone and begin live translation broadcasting.';

    if (micActive) {
      stopMicrophone();
    }
  }
}

// ─── SESSION CONSOLE LIFECYCLE ───
function setSessionActive(startedAt) {
  sessionStatus = 'active';
  sessionBadge.className = 'badge badge-live';
  sessionStatusText.textContent = 'LIVE';
  btnStart.textContent = '▶ Start';
  btnStart.disabled = true;
  btnPause.textContent = '⏸ Pause';
  btnPause.disabled = false;
  btnEnd.textContent = '⏹ End';
  btnEnd.disabled = false;

  sessionStartTime = startedAt ? new Date(startedAt) : new Date();
  if (!timerInterval) {
    timerInterval = setInterval(updateTimerDisplay, 1000);
  }
  updateControlLockState();
}

function setSessionPaused() {
  stopMicrophone();
  sessionStatus = 'paused';
  sessionBadge.className = 'badge badge-idle';
  sessionStatusText.textContent = 'PAUSED';
  btnStart.textContent = '▶ Resume';
  btnStart.disabled = false;
  btnPause.disabled = true;
  btnEnd.disabled = false;
  updateControlLockState();
}

function setSessionEnded() {
  stopMicrophone();
  sessionStatus = 'ended';
  sessionBadge.className = 'badge badge-idle';
  sessionStatusText.textContent = 'ENDED';
  btnStart.textContent = '▶ Start';
  btnStart.disabled = false;
  btnPause.disabled = true;
  btnEnd.disabled = true;
  btnSimulate.textContent = '⚡ Simulate Demo';
  isSimulating = false;

  clearInterval(timerInterval);
  timerInterval = null;
  updateControlLockState();
}

function updateTimerDisplay() {
  if (!sessionStartTime) return;
  const elapsed = Math.floor((new Date() - sessionStartTime) / 1000);
  const hrs = String(Math.floor(elapsed / 3600)).padStart(2, '0');
  const mins = String(Math.floor((elapsed % 3600) / 60)).padStart(2, '0');
  const secs = String(elapsed % 60).padStart(2, '0');
  liveTimer.textContent = `${hrs}:${mins}:${secs}`;
}

// Button Listeners
btnStart.addEventListener('click', async () => {
  btnStart.disabled = true;
  const originalText = btnStart.textContent;
  btnStart.textContent = 'Starting...';
  try {
    const res = await fetch(`/api/session/${currentSessionId}/start`, { method: 'POST' });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alert('Failed to start session: ' + (err.error || res.statusText));
      btnStart.disabled = false;
      btnStart.textContent = originalText;
      return;
    }
    const data = await res.json();
    setSessionActive(data.startedAt || new Date().toISOString());
  } catch (e) {
    console.warn('Start error:', e.message);
    alert('Network error starting session: ' + e.message);
    btnStart.disabled = false;
    btnStart.textContent = originalText;
  }
});

btnPause.addEventListener('click', async () => {
  stopMicrophone();
  btnPause.disabled = true;
  const originalText = btnPause.textContent;
  btnPause.textContent = 'Pausing...';
  try {
    const res = await fetch(`/api/session/${currentSessionId}/pause`, { method: 'POST' });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alert('Failed to pause session: ' + (err.error || res.statusText));
      btnPause.disabled = false;
      btnPause.textContent = originalText;
      return;
    }
    setSessionPaused();
  } catch (e) {
    console.warn('Pause error:', e.message);
    alert('Network error pausing session: ' + e.message);
    btnPause.disabled = false;
    btnPause.textContent = originalText;
  }
});

btnEnd.addEventListener('click', async () => {
  if (confirm('Are you sure you want to conclude this session?')) {
    stopMicrophone();
    btnEnd.disabled = true;
    const originalText = btnEnd.textContent;
    btnEnd.textContent = 'Ending...';
    try {
      const res = await fetch(`/api/session/${currentSessionId}/end`, { method: 'POST' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert('Failed to end session: ' + (err.error || res.statusText));
        btnEnd.disabled = false;
        btnEnd.textContent = originalText;
        return;
      }
      setSessionEnded();
    } catch (e) {
      console.warn('End error:', e.message);
      alert('Network error ending session: ' + e.message);
      btnEnd.disabled = false;
      btnEnd.textContent = originalText;
    }
  }
});

const btnClearScreen = document.getElementById('btn-clear-screen');
if (btnClearScreen) {
  btnClearScreen.addEventListener('click', async () => {
    if (!currentSessionId) return;
    const ok = confirm('Clear all current speech text on the TV display and attendee mobile screens for this session?');
    if (!ok) return;

    try {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
          type: 'CLEAR_SESSION_TEXT',
          sessionId: currentSessionId
        }));
      }

      await fetch(`/api/session/${currentSessionId}/clear`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
    } catch (e) {
      console.warn('Clear text error:', e.message);
    }
  });
}

btnSimulate.addEventListener('click', async () => {
  if (!isSimulating) {
    if (sessionStatus !== 'active') setSessionActive(new Date().toISOString());
    try {
      await fetch(`/api/session/${currentSessionId}/start`, { method: 'POST' });
      await fetch(`/api/session/${currentSessionId}/simulate/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ intervalMs: 3800 })
      });
    } catch (e) {}
    isSimulating = true;
    btnSimulate.textContent = '⏹ Stop Simulation';
    btnSimulate.className = 'btn btn-danger';
  } else {
    try {
      await fetch(`/api/session/${currentSessionId}/simulate/stop`, { method: 'POST' });
    } catch (e) {}
    isSimulating = false;
    btnSimulate.textContent = '⚡ Simulate Demo';
    btnSimulate.className = 'btn btn-accent';
  }
});

// Manual Text Injection (Strictly guarded)
btnInject.addEventListener('click', async () => {
  if (sessionStatus !== 'active') {
    alert('Session is not active! Please click "▶ Start" or "▶ Resume" first.');
    return;
  }
  const text = manualInput.value.trim();
  if (!text) return;

  try {
    const res = await fetch(`/api/session/${currentSessionId}/inject-text`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text })
    });
    if (!res.ok) {
      const err = await res.json();
      alert(err.error || 'Failed injecting text');
      return;
    }
    manualInput.value = '';
  } catch (err) {
    console.warn('Inject error:', err.message);
  }
});

manualInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') btnInject.click();
});

// ─── HARDWARE MIC INPUT (Web Speech API) ───
btnToggleMic.addEventListener('click', async () => {
  if (sessionStatus !== 'active') {
    alert('Please click "▶ Start" before turning on the live microphone.');
    return;
  }

  if (!micActive) {
    startMicrophone();
  } else {
    stopMicrophone();
  }
});

const chkMicDsp = document.getElementById('chk-mic-dsp');
const micLevelStatusEl = document.getElementById('mic-level-status');
const micCaptureModeEl = document.getElementById('mic-capture-mode');
const micHealthWarningEl = document.getElementById('mic-health-warning');

let micLateFrameCount = 0;
let micLastFrameAt = 0;
let micUsingWorklet = false;
let micLowSignalStreak = 0;

if (chkMicDsp) {
  try {
    const savedMicDsp = localStorage.getItem('noorpath_mic_dsp');
    chkMicDsp.checked = (savedMicDsp !== null ? savedMicDsp : localStorage.getItem('mishkah_mic_dsp')) === 'true';
  } catch (_) {}
  chkMicDsp.addEventListener('change', () => {
    try {
      localStorage.setItem('noorpath_mic_dsp', chkMicDsp.checked ? 'true' : 'false');
    } catch (_) {}
    if (micActive) {
      stopMicrophone();
      setTimeout(() => startMicrophone(), 150);
    }
  });
}

function updateMicHealthWarning(reasonText) {
  if (!micHealthWarningEl) return;
  if (!micActive) {
    micHealthWarningEl.style.display = 'none';
    micHealthWarningEl.textContent = '';
    return;
  }
  if (document.hidden) {
    micHealthWarningEl.style.display = 'block';
    micHealthWarningEl.textContent = '⚠ Admin tab is in the background — browser throttling may delay live audio. Keep this tab visible.';
    return;
  }
  if (reasonText) {
    micHealthWarningEl.style.display = 'block';
    micHealthWarningEl.textContent = reasonText;
    return;
  }
  micHealthWarningEl.style.display = 'none';
  micHealthWarningEl.textContent = '';
}

document.addEventListener('visibilitychange', () => {
  if (micActive) {
    updateMicHealthWarning(null);
  }
});

function updateMicMeterUi(rms, peak) {
  if (!micLevelBar) return;
  const pct = Math.min(100, Math.round(Math.max(rms * 380, peak * 100)));
  micLevelBar.style.width = `${pct}%`;

  if (peak >= 0.96) {
    micLowSignalStreak = 0;
    micLevelBar.style.background = '#ef4444';
    if (micLevelStatusEl) {
      micLevelStatusEl.textContent = 'Clipping!';
      micLevelStatusEl.style.color = '#f87171';
    }
    return;
  }
  if (rms < 0.004) {
    micLowSignalStreak++;
    micLevelBar.style.background = micLowSignalStreak > 25 ? '#f59e0b' : '#475569';
    if (micLevelStatusEl) {
      micLevelStatusEl.textContent = micLowSignalStreak > 25 ? 'Too quiet' : 'Listening';
      micLevelStatusEl.style.color = micLowSignalStreak > 25 ? '#fbbf24' : '#94a3b8';
    }
    return;
  }
  micLowSignalStreak = 0;
  micLevelBar.style.background = '#10b981';
  if (micLevelStatusEl) {
    micLevelStatusEl.textContent = 'Good level';
    micLevelStatusEl.style.color = '#34d399';
  }
}

async function startMicrophone() {
  try {
    const dspEnabled = Boolean(chkMicDsp && chkMicDsp.checked);
    const audioConstraints = {
      channelCount: 1,
      echoCancellation: dspEnabled,
      noiseSuppression: dspEnabled,
      autoGainControl: dspEnabled
    };
    mediaStream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
    try {
      audioContext = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });
    } catch (_) {
      audioContext = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioContext.state === 'suspended') {
      try { await audioContext.resume(); } catch (_) {}
    }
    const source = audioContext.createMediaStreamSource(mediaStream);
    analyser = audioContext.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);

    micLateFrameCount = 0;
    micLastFrameAt = 0;
    micUsingWorklet = false;
    micLowSignalStreak = 0;

    let clientSilenceFrames = 0;
    const handleCapturedFrame = (inputData, inputSampleRate, providedRms, providedPeak) => {
      if (sessionStatus !== 'active' || !currentSessionId || !micActive) return;

      const now = Date.now();
      if (micLastFrameAt > 0) {
        const gapMs = now - micLastFrameAt;
        if (gapMs > 300) {
          micLateFrameCount++;
          updateMicHealthWarning(`⚠ Audio frame gap detected (${gapMs}ms, ${micLateFrameCount} late frames) — avoid sharing this tab/CPU with heavy windows.`);
        }
      }
      micLastFrameAt = now;

      let rms = providedRms;
      let peak = providedPeak;
      if (typeof rms !== 'number' || typeof peak !== 'number') {
        let sum = 0;
        peak = 0;
        for (let i = 0; i < inputData.length; i++) {
          const v = inputData[i];
          const abs = v < 0 ? -v : v;
          if (abs > peak) peak = abs;
          sum += v * v;
        }
        rms = Math.sqrt(sum / Math.max(1, inputData.length));
      }
      updateMicMeterUi(rms, peak);

      if (!ws || ws.readyState !== WebSocket.OPEN) {
        if (!ws || ws.readyState === WebSocket.CLOSED) {
          connectWebSocket(currentSessionId);
        }
        return;
      }

      // Fast browser-side RMS voice check: if room is dead silent (< 0.001) for > ~5s, suppress frame spam
      if (rms < 0.001) {
        clientSilenceFrames++;
        if (clientSilenceFrames > 48) {
          return;
        }
      } else {
        clientSilenceFrames = 0;
      }

      const pcm16 = downsampleTo16kPCM(inputData, inputSampleRate || audioContext.sampleRate);
      if (pcm16 && pcm16.byteLength > 0) {
        ws.send(pcm16.buffer);
      }
    };

    // Prefer off-main-thread AudioWorklet (~100ms PCM frames); fall back to ScriptProcessor only if unsupported
    let workletReady = false;
    if (audioContext.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
      try {
        await audioContext.audioWorklet.addModule('/pcm-worklet.js');
        const workletNode = new AudioWorkletNode(audioContext, 'pcm-capture-processor');
        workletNode.port.onmessage = (ev) => {
          if (!ev || !ev.data || !ev.data.samples) return;
          handleCapturedFrame(ev.data.samples, ev.data.sampleRate || audioContext.sampleRate, ev.data.rms, ev.data.peak);
        };
        source.connect(workletNode);
        const muteGain = audioContext.createGain();
        muteGain.gain.value = 0;
        workletNode.connect(muteGain);
        muteGain.connect(audioContext.destination);
        micAudioProcessor = workletNode;
        workletReady = true;
        micUsingWorklet = true;
      } catch (workletErr) {
        console.warn('[Live Mic] AudioWorklet unavailable, falling back to ScriptProcessor:', workletErr.message);
      }
    }

    if (!workletReady) {
      try {
        const bufferSize = 2048;
        micAudioProcessor = audioContext.createScriptProcessor(bufferSize, 1, 1);
        source.connect(micAudioProcessor);
        const muteGain = audioContext.createGain();
        muteGain.gain.value = 0;
        micAudioProcessor.connect(muteGain);
        muteGain.connect(audioContext.destination);
        micAudioProcessor.onaudioprocess = (e) => {
          const inputData = e.inputBuffer.getChannelData(0);
          handleCapturedFrame(inputData, audioContext.sampleRate);
        };
      } catch (procErr) {
        console.warn('[Live Mic] Audio processor setup notice:', procErr.message);
      }
    }

    if (micCaptureModeEl) {
      const rateKhz = Math.round((audioContext.sampleRate || 16000) / 100) / 10;
      micCaptureModeEl.textContent = `${micUsingWorklet ? 'AudioWorklet' : 'ScriptProc'} · ${rateKhz}kHz · DSP ${dspEnabled ? 'On' : 'Off'}`;
    }

    micActive = true;
    btnToggleMic.textContent = '🛑 Stop Live Mic';
    btnToggleMic.className = 'btn btn-danger';
    updateMicHealthWarning(null);

    // Start periodic publisher mic lease renewals ($0 cost guarantee) + audio health telemetry
    if (publisherLeaseInterval) {
      clearInterval(publisherLeaseInterval);
      publisherLeaseInterval = null;
    }
    const renewPublisherLease = () => {
      if (!micActive || !currentSessionId || sessionStatus !== 'active') return;
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({
            type: 'PUBLISHER_HEARTBEAT',
            sessionId: currentSessionId,
            lateFrames: micLateFrameCount,
            tabHidden: Boolean(document.hidden),
            sampleRate: audioContext ? audioContext.sampleRate : 16000,
            usingWorklet: micUsingWorklet
          }));
        } catch (_) {}
      }
      try {
        fetch(`/api/session/${encodeURIComponent(currentSessionId)}/publisher-lease`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ active: true, leaseDurationMs: 10000 })
        }).catch(() => {});
      } catch (_) {}
    };
    renewPublisherLease();
    publisherLeaseInterval = setInterval(renewPublisherLease, 3000);

    // Auto-activate session if idle when user starts live microphone
    if (sessionStatus === 'idle') {
      console.log('[Live Mic] Auto-activating session for live pulpit speech...');
      setSessionActive(new Date().toISOString());
      try {
        await fetch(`/api/session/${currentSessionId}/start`, { method: 'POST' });
      } catch (e) {
        console.warn('Auto-start error:', e.message);
      }
    }

    // Check if Soniox streaming provider is available
    if (!isSonnoxActive) {
      try {
        const statusRes = await fetch('/api/status');
        if (statusRes.ok) {
          const sData = await statusRes.json();
          isSonnoxActive = sData.providers && (sData.providers.sonioxStreaming === true || sData.providers.sonioxConfigured === true);
        }
      } catch (_) {}
    }

    if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
      console.warn('[Live Mic] Web Speech API not supported in this browser.');
      return;
    }

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    speechRecognition = new SpeechRec();
    speechRecognition.continuous = true;
    speechRecognition.interimResults = false;
    const webSpeechLangMap = {
      en: 'en-US', ar: 'ar-SA', uz: 'uz-UZ', tr: 'tr-TR',
      ur: 'ur-PK', bn: 'bn-BD', fr: 'fr-FR', zh: 'zh-CN',
      'zh-TW': 'zh-TW', id: 'id-ID', so: 'so-SO'
    };
    speechRecognition.lang = webSpeechLangMap[activeSourceLang] || 'ar-SA';
    speechRecognition.maxAlternatives = 1;

    let lastProcessedIndex = -1;
    let isRestarting = false;
    let lastSentText = '';
    let lastSentTime = 0;

    speechRecognition.onresult = async (evt) => {
      if (sessionStatus !== 'active') return;

      for (let i = evt.resultIndex; i < evt.results.length; ++i) {
        if (evt.results[i].isFinal) {
          const transcript = evt.results[i][0].transcript.trim();
          if (!transcript) continue;

          // Always suppress Web Speech fallback when Soniox is configured and healthy
          // (natural >=3.5s speech pauses or 12s silence closes recover via Soniox audioQueue).
          if (isSonnoxActive && !isSonioxDegraded) {
            console.log('[Live Mic] Suppressing Web Speech fallback — Soniox pipeline active');
            continue;
          }

          // Prevent duplicate firing within 5 seconds of exact same text during fallback mode
          const now = Date.now();
          if (transcript === lastSentText && now - lastSentTime < 5000) {
            continue;
          }

          lastSentText = transcript;
          lastSentTime = now;
          lastProcessedIndex = i;

          console.log('[Live Mic Recognized]:', transcript);
          try {
            await fetch(`/api/session/${currentSessionId}/inject-text`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ text: transcript, source: 'browser_mic' })
            });
          } catch (err) {
            console.warn('[Live Mic] Inject error:', err.message);
          }
        }
      }
    };

    speechRecognition.onerror = (e) => {
      console.warn('[Live Mic] Speech recognition event:', e.error);
      if (e.error === 'no-speech') {
        // Natural pause between verses or sentences - keep mic alive!
        return;
      }
      if (e.error === 'not-allowed') {
        alert('Microphone permission was denied. Please allow microphone access.');
        stopMicrophone();
      }
    };

    speechRecognition.onend = () => {
      // CRITICAL: Reset index because a newly started SpeechRecognition instance resets results to index 0
      lastProcessedIndex = -1;

      // Auto-restart recognition seamlessly when mic is active so Imam pauses don't stop the session
      if (micActive && sessionStatus === 'active' && !isRestarting) {
        isRestarting = true;
        setTimeout(() => {
          isRestarting = false;
          if (micActive && sessionStatus === 'active') {
            try {
              speechRecognition.start();
            } catch (e) {}
          }
        }, 200);
      }
    };

    speechRecognition.start();
    micActive = true;
    btnToggleMic.textContent = '🛑 Stop Live Mic';
    btnToggleMic.className = 'btn btn-danger';
  } catch (err) {
    alert('Could not access microphone: ' + err.message);
  }
}

const firKernelCache = new Map();

function getLowPassFirKernel(inputRate, targetRate) {
  const key = `${inputRate}:${targetRate}`;
  if (firKernelCache.has(key)) return firKernelCache.get(key);
  const half = 7; // 15-tap Hamming-windowed sinc anti-aliasing low-pass FIR filter
  const taps = half * 2 + 1;
  const fc = Math.min(0.45, (0.45 * targetRate) / inputRate);
  const kernel = new Float32Array(taps);
  let sum = 0;
  for (let i = 0; i < taps; i++) {
    const k = i - half;
    const sinc = k === 0 ? (2 * fc) : (Math.sin(2 * Math.PI * fc * k) / (Math.PI * k));
    const win = 0.54 + 0.46 * Math.cos((Math.PI * k) / half);
    const val = sinc * win;
    kernel[i] = val;
    sum += val;
  }
  if (sum !== 0) {
    for (let i = 0; i < taps; i++) kernel[i] /= sum;
  }
  firKernelCache.set(key, kernel);
  return kernel;
}

function downsampleTo16kPCM(input, inputRate, targetRate = 16000) {
  if (!input || input.length === 0) return new Int16Array(0);
  if (inputRate === targetRate || !inputRate) {
    const output = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      output[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
    }
    return output;
  }
  const ratio = inputRate / targetRate;
  const newLength = Math.max(1, Math.round(input.length / ratio));
  const output = new Int16Array(newLength);
  const kernel = getLowPassFirKernel(inputRate, targetRate);
  const half = (kernel.length - 1) >> 1;
  const lastIdx = input.length - 1;

  for (let i = 0; i < newLength; i++) {
    const center = Math.round(i * ratio);
    let acc = 0;
    for (let k = -half; k <= half; k++) {
      const idx = center + k;
      const clamped = idx < 0 ? 0 : (idx > lastIdx ? lastIdx : idx);
      acc += input[clamped] * kernel[k + half];
    }
    const s = Math.max(-1, Math.min(1, acc));
    output[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
  }
  return output;
}

let micAudioProcessor = null;

function stopMicrophone() {
  micActive = false;

  if (publisherLeaseInterval) {
    clearInterval(publisherLeaseInterval);
    publisherLeaseInterval = null;
  }

  // Immediately notify server that mic is off so Soniox gates shut down in 0ms ($0 cost)
  if (currentSessionId) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({
          type: 'MIC_OFF',
          sessionId: currentSessionId
        }));
      } catch (_) {}
    }
    const offUrl = `/api/session/${encodeURIComponent(currentSessionId)}/mic-off`;
    const activeTok = getActiveAuthToken();
    try {
      if (navigator.sendBeacon) {
        navigator.sendBeacon(offUrl, new Blob([JSON.stringify({ token: activeTok || '' })], { type: 'application/json' }));
      }
    } catch (_) {}
    try {
      fetch(offUrl, { method: 'POST', keepalive: true }).catch(() => {});
    } catch (_) {}
  }

  if (micAudioProcessor) {
    try { micAudioProcessor.disconnect(); } catch (_) {}
    micAudioProcessor = null;
  }
  if (speechRecognition) {
    try { speechRecognition.stop(); } catch (e) {}
    speechRecognition = null;
  }
  if (mediaStream) {
    try {
      mediaStream.getTracks().forEach(t => t.stop());
    } catch (_) {}
    mediaStream = null;
  }
  if (audioContext) {
    try {
      audioContext.close();
    } catch (_) {}
    audioContext = null;
  }
  clearInterval(micInterval);
  if (micLevelBar) {
    micLevelBar.style.width = '0%';
    micLevelBar.style.background = '#10b981';
  }
  if (micLevelStatusEl) {
    micLevelStatusEl.textContent = 'Idle';
    micLevelStatusEl.style.color = '#94a3b8';
  }
  if (micCaptureModeEl) micCaptureModeEl.textContent = '';
  updateMicHealthWarning(null);
  btnToggleMic.textContent = '🎤 Enable Live Mic';
  btnToggleMic.className = 'btn btn-secondary';
}

// Window lifecycle listeners to ensure microphone, server gates, & temporary trial sessions clean up on tab close/nav
window.addEventListener('pagehide', () => {
  if (micActive) {
    stopMicrophone();
  }
  if (authMode === 'trial') {
    sendTrialCloseBeacon();
  }
});
window.addEventListener('beforeunload', () => {
  if (micActive) {
    stopMicrophone();
  }
  if (authMode === 'trial') {
    sendTrialCloseBeacon();
  }
});

// ─── INITIALIZE CONSOLE SESSION ───
async function initConsoleSession(sessionId) {
  try {
    const res = await fetch(`/api/session/${sessionId}`);
    if (res.status === 404) {
      if (authMode === 'trial') {
        stopTrialHeartbeat();
        clearTrialStorage();
        authMode = null;
        trialSessionId = null;
        currentSessionId = null;
        try { window.history.replaceState({}, '', '/admin.html'); } catch (_) {}
        showAuthModal({ mode: 'master' });
        return;
      }
      if (authMode === 'session') {
        await handleSharedSessionRevoked('This mosque session no longer exists.');
        return;
      }
      window.location.href = '/admin.html';
      return;
    }
    if (res.ok) {
      const data = await res.json();
      currentSessionMeta = {
        id: data.id || sessionId,
        mosqueName: data.mosqueName,
        primaryLanguage: data.primaryLanguage || 'en',
        shareEnabled: Boolean(data.shareEnabled)
      };
      if (authMode === 'session') {
        sharedSessionMosqueName = data.mosqueName;
      }
      applyAuthModeUI();
      mosqueTitle.textContent = `${data.mosqueName} — Pulpit Console`;
      if (data.status === 'active') setSessionActive(data.startedAt);
      else if (data.status === 'paused') setSessionPaused();
      else if (data.status === 'ended') setSessionEnded();
      else updateControlLockState();

      if (data.stats) updateStatsDisplay(data.stats);
      if (data.tvFontSize) syncTvFontSizeUI(data.tvFontSize, data.tvCapacity);
      if (data.tvAudioEnabled !== undefined) syncTvAudioUI(data.tvAudioEnabled);
      if (data.tvShowQr !== undefined) syncTvQrUI(data.tvShowQr);
      syncTvScreenOptionsUI({
        sourceLang: data.sourceLanguage || 'auto',
        tvTargetLang: data.tvLanguage || data.primaryLanguage || 'en',
        tvScreenMode: data.tvScreenMode || 'split',
        tvTextAlign: data.tvTextAlign || 'center'
      });

      // Update dynamic links with session primary language
      const joinUrl = `${window.location.origin}/join.html?session=${encodeURIComponent(sessionId)}&lang=${encodeURIComponent(data.primaryLanguage || 'en')}`;
      const tvUrl = `/display.html?session=${encodeURIComponent(sessionId)}`;
      if (btnOpenJoin) btnOpenJoin.href = joinUrl;
      if (btnOpenTvSide) btnOpenTvSide.href = tvUrl;
      if (headerBtnTv) headerBtnTv.href = tvUrl;

      if (qrCodeImg) {
        qrCodeImg.src = `/api/qrcode?text=${encodeURIComponent(joinUrl)}`;
      }

      if (btnCopyLink) {
        btnCopyLink.onclick = () => {
          navigator.clipboard.writeText(joinUrl).then(() => {
            btnCopyLink.textContent = '✅ Copied!';
            setTimeout(() => btnCopyLink.textContent = '📋 Copy Link', 2000);
          });
        };
      }
    }
  } catch (err) {}

  connectWebSocket(sessionId);
  startAdminStatsSync();
}

let adminStatsSyncInterval = null;
function startAdminStatsSync() {
  if (adminStatsSyncInterval) clearInterval(adminStatsSyncInterval);
  adminStatsSyncInterval = setInterval(async () => {
    if (!currentSessionId) return;
    try {
      const res = await fetch(`/api/session/${currentSessionId}`);
      if (res.ok) {
        const data = await res.json();
        if (data.stats) updateStatsDisplay(data.stats);
        if (authMode === 'session' && !data.shareEnabled) {
          await handleSharedSessionRevoked('Shared access for this session was disabled by the Master Admin.');
          return;
        }
        if (data.mosqueName && mosqueTitle) {
          mosqueTitle.textContent = `${data.mosqueName} — Pulpit Console`;
          if (currentSessionMeta) {
            currentSessionMeta.mosqueName = data.mosqueName;
            currentSessionMeta.shareEnabled = Boolean(data.shareEnabled);
            updateHeaderShareButton();
          }
        }
      } else if (res.status === 404 && authMode === 'session') {
        await handleSharedSessionRevoked('This mosque session was removed by the Master Admin.');
      }
    } catch (e) {}
  }, 3000);
}

function updateStatsDisplay(stats) {
  if (!stats) return;
  const phones = stats.phoneAttendees !== undefined ? stats.phoneAttendees : (stats.totalAttendees || 0);
  const computers = stats.computerDisplays !== undefined ? stats.computerDisplays : (stats.tvDisplays || stats.totalTVDisplays || 0);
  const total = stats.totalBrowsers !== undefined ? stats.totalBrowsers : (phones + computers);

  if (statAttendees) statAttendees.textContent = phones;
  if (statDisplays) statDisplays.textContent = computers;

  const totalBadge = document.getElementById('stat-total-badge');
  if (totalBadge) {
    totalBadge.textContent = `${total} Active Browser${total === 1 ? '' : 's'}`;
  }

  if (languagesBreakdown) {
    languagesBreakdown.innerHTML = '';
    const counts = stats.languageCounts || {};
    const entries = Object.entries(counts);
    if (entries.length === 0) {
      languagesBreakdown.innerHTML = '<span style="font-size: 0.8rem; color: var(--text-muted);">None active yet</span>';
    } else {
      entries.forEach(([lang, num]) => {
        const tag = document.createElement('span');
        tag.style.cssText = 'background: #334155; padding: 0.2rem 0.5rem; border-radius: 4px; font-size: 0.75rem; font-weight: 600;';
        tag.textContent = `${lang.toUpperCase()}: ${num}`;
        languagesBreakdown.appendChild(tag);
      });
    }
  }
}

// ─── WEBSOCKET CONNECTION ───
let adminHeartbeatTimer = null;
function startAdminHeartbeat(sessionId) {
  if (adminHeartbeatTimer) clearInterval(adminHeartbeatTimer);
  adminHeartbeatTimer = setInterval(() => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({
          type: 'HEARTBEAT',
          sessionId,
          role: 'admin'
        }));
      } catch (_) {}
    }
  }, 10000);
}

function connectWebSocket(sessionId) {
  if (wsReconnectTimer) {
    clearTimeout(wsReconnectTimer);
    wsReconnectTimer = null;
  }
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
    return;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsToken = getActiveAuthToken() || '';
  ws = new WebSocket(`${protocol}//${window.location.host}/ws?session=${encodeURIComponent(sessionId)}&role=admin&token=${encodeURIComponent(wsToken)}`);

  ws.onopen = () => {
    ws.send(JSON.stringify({
      type: 'JOIN_ROOM',
      sessionId,
      role: 'admin',
      token: wsToken
    }));
    startAdminHeartbeat(sessionId);
  };

  ws.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      if (data.type === 'AUTH_REQUIRED') {
        if (authMode === 'session') {
          handleSharedSessionRevoked(data.error || 'Session access expired or password was changed by the Master Admin.');
          return;
        }
        stopMicrophone();
        stopTrialHeartbeat();
        if (authMode === 'trial') clearTrialStorage();
        else try { localStorage.removeItem('mosq_admin_token'); } catch (_) {}
        authMode = null;
        showAuthModal({ mode: 'master' });
        return;
      }
      if (data.type === 'SESSION_STATUS') {
        if (data.status === 'active') setSessionActive(data.startedAt);
        else if (data.status === 'paused') setSessionPaused();
        else if (data.status === 'ended') setSessionEnded();
      }
      if (data.type === 'SESSION_STATS' || data.type === 'STATS_UPDATE') {
        updateStatsDisplay(data.stats);
      }
      if (data.type === 'TV_SETTINGS_UPDATE') {
        syncTvFontSizeUI(data.tvFontSize, data.tvCapacity);
        if (data.tvAudioEnabled !== undefined) syncTvAudioUI(data.tvAudioEnabled);
        if (data.tvShowQr !== undefined) syncTvQrUI(data.tvShowQr);
        syncTvScreenOptionsUI({
          sourceLang: data.sourceLanguage,
          tvTargetLang: data.tvTargetLang,
          tvScreenMode: data.tvScreenMode,
          tvTextAlign: data.tvTextAlign
        });
      }
      if (data.type === 'SOURCE_LANGUAGE_CHANGED') {
        syncTvScreenOptionsUI({ sourceLang: data.sourceLang });
      }
      if (data.type === 'STREAMING_TOKEN') {
        lastSonioxTokenTime = Date.now();
        isSonioxDegraded = false;
      }
      if (data.type === 'SONIOX_STATUS') {
        if (data.operational === false || data.reason === '429_rate_limit') {
          isSonioxDegraded = true;
          lastSonioxTokenTime = 0; // Force immediate fallback
        } else if (data.streaming === true || data.operational === true) {
          isSonioxDegraded = false;
          lastSonioxTokenTime = Date.now();
        }
      }
      if (data.type === 'LIVE_SUBTITLE') addTranscriptEntry(data);
    } catch (e) {}
  };

  ws.onclose = () => {
    if (adminHeartbeatTimer) clearInterval(adminHeartbeatTimer);
    if (wsReconnectTimer) clearTimeout(wsReconnectTimer);
    wsReconnectTimer = setTimeout(() => {
      wsReconnectTimer = null;
      connectWebSocket(sessionId);
    }, 2500);
  };
}

function addTranscriptEntry({ arabic, translations, ayah }) {
  if (!arabic) return;
  transcriptItemsCount++;
  if (transCount) transCount.textContent = `${transcriptItemsCount} lines`;

  const item = document.createElement('div');
  item.style.cssText = 'padding: 0.5rem 0; border-bottom: 1px solid rgba(255,255,255,0.06); font-family: var(--font-arabic); font-size: 1.15rem; direction: rtl; text-align: right; color: #f8fafc;';

  if (ayah) {
    const badge = document.createElement('span');
    badge.style.cssText = 'background: #f59e0b; color: #000; font-size: 0.68rem; font-weight: 700; padding: 2px 6px; border-radius: 4px; margin-left: 0.5rem; font-family: sans-serif;';
    badge.textContent = `📖 ${ayah.reference || 'QURAN'}`;
    item.appendChild(badge);
  }

  const textSpan = document.createElement('span');
  item.appendChild(textSpan);

  if (transcriptFeed.children[0] && transcriptFeed.children[0].textContent.includes('Spoken Arabic')) {
    transcriptFeed.innerHTML = '';
  }
  transcriptFeed.prepend(item);

  const words = arabic.split(/\s+/).filter(Boolean);
  let wIdx = 0;
  const timer = setInterval(() => {
    if (wIdx < words.length) {
      textSpan.textContent += (wIdx === 0 ? '' : ' ') + words[wIdx];
      wIdx++;
    } else {
      clearInterval(timer);
    }
  }, 75);
}

// ─── CUSTOM KHUTBAH STREAMER (Preserved) ───
const customKhutbahText = document.getElementById('custom-khutbah-text');
const customKhutbahStatus = document.getElementById('custom-khutbah-status');
const btnDeliverKhutbah = document.getElementById('btn-deliver-khutbah');
const btnStopKhutbah = document.getElementById('btn-stop-khutbah');
const btnTplTaqwa = document.getElementById('btn-tpl-taqwa');
const btnTplEase = document.getElementById('btn-tpl-ease');
const btnTplCharacter = document.getElementById('btn-tpl-character');

const KHUTBAH_TEMPLATES = {
  taqwa: `الحمد لله نحمده ونستعينه ونستغفره، ونعوذ بالله من شرور أنفسنا.
يا أيها الذين آمنوا اتقوا الله حق تقاته ولا تموتن إلا وأنتم مسلمون.
إن أصدق الحديث كتاب الله، وخير الهدي هدي محمد صلى الله عليه وسلم.`,
  ease: `الحمد لله رب العالمين، والصلاة والسلام على رسوله الكريم.
أيها المسلمون، إن مع العسر يسرا، وإن دوام الحال من المحال.
فإن مع العسر يسرا، إن مع العسر يسرا.`,
  character: `الحمد لله الذي ألف بين قلوبنا فأصبحنا بنعمته إخوانا.
المسلم أخو المسلم، لا يظلمه ولا يسلمه ولا يخذله.
إنما بعثت لأتمم مكارم الأخلاق.`
};

if (btnTplTaqwa) btnTplTaqwa.onclick = () => { customKhutbahText.value = KHUTBAH_TEMPLATES.taqwa; customKhutbahStatus.textContent = 'Template 1 Loaded'; };
if (btnTplEase) btnTplEase.onclick = () => { customKhutbahText.value = KHUTBAH_TEMPLATES.ease; customKhutbahStatus.textContent = 'Template 2 Loaded'; };
if (btnTplCharacter) btnTplCharacter.onclick = () => { customKhutbahText.value = KHUTBAH_TEMPLATES.character; customKhutbahStatus.textContent = 'Template 3 Loaded'; };

let deliveryQueue = [];
let deliveryIndex = 0;
let deliveryTimer = null;

if (btnDeliverKhutbah) {
  btnDeliverKhutbah.onclick = () => {
    const text = customKhutbahText.value.trim();
    if (!text) { alert('Please paste Arabic Khutbah text.'); return; }
    if (sessionStatus !== 'active') {
      setSessionActive(new Date().toISOString());
      fetch(`/api/session/${currentSessionId}/start`, { method: 'POST' }).catch(() => {});
    }

    deliveryQueue = text.split('\n').map(l => l.trim()).filter(l => l.length > 2);
    deliveryIndex = 0;
    btnDeliverKhutbah.style.display = 'none';
    btnStopKhutbah.style.display = 'inline-block';
    deliverNextSentence();
  };
}

if (btnStopKhutbah) {
  btnStopKhutbah.onclick = () => {
    clearTimeout(deliveryTimer);
    btnDeliverKhutbah.style.display = 'inline-block';
    btnStopKhutbah.style.display = 'none';
    customKhutbahStatus.textContent = 'Delivery stopped';
  };
}

async function deliverNextSentence() {
  if (deliveryIndex >= deliveryQueue.length) {
    btnDeliverKhutbah.style.display = 'inline-block';
    btnStopKhutbah.style.display = 'none';
    customKhutbahStatus.textContent = 'Khutbah delivered completely!';
    return;
  }

  const sentence = deliveryQueue[deliveryIndex];
  customKhutbahStatus.textContent = `Delivering sentence ${deliveryIndex + 1}/${deliveryQueue.length}...`;
  try {
    await fetch(`/api/session/${currentSessionId}/inject-text`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: sentence })
    });
  } catch (e) {}

  deliveryIndex++;
  deliveryTimer = setTimeout(deliverNextSentence, 4500);
}

// ─── TV DISPLAY SCREEN CONTROLS (Input Language, Output Language, Screen Type & Alignment) ───
let activeSourceLang = 'auto';
let activeTvTargetLang = 'en';
let activeTvScreenMode = 'split';
let activeTvTextAlign = 'center';

const LANG_DISPLAY_NAMES = {
  auto: 'Auto-Detect Any',
  ar: 'Arabic (العربية)',
  en: 'English',
  uz: 'Uzbek (O‘zbekcha)',
  tr: 'Turkish (Türkçe)',
  ur: 'Urdu (اردو)',
  bn: 'Bengali (বাংলা)',
  fr: 'French (Français)',
  zh: 'Chinese Mandarin (中文 普通话)',
  'zh-TW': 'Traditional Chinese (中文 繁體)',
  id: 'Indonesian (Bahasa)',
  so: 'Somali (Soomaali)'
};

function getAdminSourceLangSelect() { return document.getElementById('admin-source-lang'); }
function getAdminTvTargetLangSelect() { return document.getElementById('admin-tv-target-lang'); }
function getBadgeCurrentSourceLang() { return document.getElementById('badge-current-source-lang'); }
function getBadgeCurrentTvLang() { return document.getElementById('badge-current-tv-lang'); }
function getBadgeCurrentScreenMode() { return document.getElementById('badge-current-screen-mode'); }
function getBadgeCurrentTextAlign() { return document.getElementById('badge-current-text-align'); }
function getBtnScreenSplit() { return document.getElementById('btn-screen-split'); }
function getBtnScreenTransOnly() { return document.getElementById('btn-screen-trans-only'); }

function syncTvScreenOptionsUI({ sourceLang, tvTargetLang, tvScreenMode, tvTextAlign } = {}) {
  if (sourceLang !== undefined && sourceLang !== null) {
    activeSourceLang = sourceLang;
    const select = getAdminSourceLangSelect();
    if (select && select.value !== activeSourceLang) select.value = activeSourceLang;
    const badge = getBadgeCurrentSourceLang();
    if (badge) badge.textContent = LANG_DISPLAY_NAMES[activeSourceLang] || activeSourceLang;
  }

  if (tvTargetLang !== undefined && tvTargetLang !== null) {
    activeTvTargetLang = tvTargetLang;
    const select = getAdminTvTargetLangSelect();
    if (select && select.value !== activeTvTargetLang) select.value = activeTvTargetLang;
    const badge = getBadgeCurrentTvLang();
    if (badge) badge.textContent = LANG_DISPLAY_NAMES[activeTvTargetLang] || activeTvTargetLang;
  }

  if (tvScreenMode !== undefined && tvScreenMode !== null) {
    activeTvScreenMode = (tvScreenMode === 'translation-only') ? 'translation-only' : 'split';
    const badge = getBadgeCurrentScreenMode();
    const btnSplit = getBtnScreenSplit();
    const btnTransOnly = getBtnScreenTransOnly();

    if (activeTvScreenMode === 'translation-only') {
      if (badge) {
        badge.textContent = 'Translation Only';
        badge.style.color = '#38bdf8';
      }
      if (btnSplit) {
        btnSplit.classList.remove('active');
        btnSplit.style.borderColor = 'rgba(148, 163, 184, 0.2)';
        btnSplit.style.background = 'rgba(30, 41, 59, 0.7)';
        btnSplit.style.color = '#f1f5f9';
      }
      if (btnTransOnly) {
        btnTransOnly.classList.add('active');
        btnTransOnly.style.borderColor = '#10b981';
        btnTransOnly.style.background = 'rgba(16, 185, 129, 0.2)';
        btnTransOnly.style.color = '#34d399';
      }
    } else {
      if (badge) {
        badge.textContent = 'Dual Screen (Split)';
        badge.style.color = '#34d399';
      }
      if (btnSplit) {
        btnSplit.classList.add('active');
        btnSplit.style.borderColor = '#10b981';
        btnSplit.style.background = 'rgba(16, 185, 129, 0.2)';
        btnSplit.style.color = '#34d399';
      }
      if (btnTransOnly) {
        btnTransOnly.classList.remove('active');
        btnTransOnly.style.borderColor = 'rgba(148, 163, 184, 0.2)';
        btnTransOnly.style.background = 'rgba(30, 41, 59, 0.7)';
        btnTransOnly.style.color = '#f1f5f9';
      }
    }
  }

  if (tvTextAlign === 'left' || tvTextAlign === 'center' || tvTextAlign === 'right') {
    activeTvTextAlign = tvTextAlign;
    const alignBadge = getBadgeCurrentTextAlign();
    const alignLabels = { left: 'Left', center: 'Center', right: 'Right' };
    if (alignBadge) alignBadge.textContent = alignLabels[activeTvTextAlign];

    document.querySelectorAll('.btn-tv-align').forEach((btn) => {
      const isMatch = btn.getAttribute('data-align') === activeTvTextAlign;
      btn.classList.toggle('active', isMatch);
      btn.style.borderColor = isMatch ? '#10b981' : 'rgba(148, 163, 184, 0.2)';
      btn.style.background = isMatch ? 'rgba(16, 185, 129, 0.2)' : 'rgba(30, 41, 59, 0.7)';
      btn.style.color = isMatch ? '#34d399' : '#f1f5f9';
    });
  }
}

async function updateTvScreenSetting(updates) {
  if (updates.sourceLang !== undefined) activeSourceLang = updates.sourceLang;
  if (updates.tvTargetLang !== undefined) activeTvTargetLang = updates.tvTargetLang;
  if (updates.tvScreenMode !== undefined) activeTvScreenMode = updates.tvScreenMode;
  if (updates.tvTextAlign !== undefined) activeTvTextAlign = updates.tvTextAlign;

  syncTvScreenOptionsUI({
    sourceLang: activeSourceLang,
    tvTargetLang: activeTvTargetLang,
    tvScreenMode: activeTvScreenMode,
    tvTextAlign: activeTvTextAlign
  });

  if (!currentSessionId) return;

  const settingsBody = {
    fontSize: activeTvFontSize,
    capacity: activeTvCapacity,
    audioEnabled: activeTvAudioEnabled,
    showQr: activeTvShowQr,
    sourceLanguage: activeSourceLang,
    tvTargetLang: activeTvTargetLang,
    tvScreenMode: activeTvScreenMode,
    tvTextAlign: activeTvTextAlign
  };

  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({
      type: 'UPDATE_TV_SETTINGS',
      sessionId: currentSessionId,
      ...settingsBody
    }));
  }

  try {
    await fetch(`/api/session/${currentSessionId}/tv-settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settingsBody)
    });
  } catch (e) {}
}

function initTvScreenControls() {
  const sourceSelect = getAdminSourceLangSelect();
  if (sourceSelect) {
    sourceSelect.addEventListener('change', () => {
      updateTvScreenSetting({ sourceLang: sourceSelect.value });
    });
  }

  const targetSelect = getAdminTvTargetLangSelect();
  if (targetSelect) {
    targetSelect.addEventListener('change', () => {
      updateTvScreenSetting({ tvTargetLang: targetSelect.value });
    });
  }

  const btnSplit = getBtnScreenSplit();
  if (btnSplit) {
    btnSplit.addEventListener('click', () => {
      updateTvScreenSetting({ tvScreenMode: 'split' });
    });
  }

  const btnTransOnly = getBtnScreenTransOnly();
  if (btnTransOnly) {
    btnTransOnly.addEventListener('click', () => {
      updateTvScreenSetting({ tvScreenMode: 'translation-only' });
    });
  }

  document.querySelectorAll('.btn-tv-align').forEach((btn) => {
    btn.addEventListener('click', () => {
      const align = btn.getAttribute('data-align');
      if (align) updateTvScreenSetting({ tvTextAlign: align });
    });
  });
}

// ─── TV DISPLAY FONT SIZE & CAPACITY CONTROLS ───
const TV_PRESETS_INFO = {
  small: { scale: 80, capacity: 18, label: '18 Lines (High Capacity)', name: 'Compact' },
  medium: { scale: 100, capacity: 12, label: '12 Lines (3X Capacity)', name: 'Standard' },
  large: { scale: 125, capacity: 8, label: '8 Lines (Large Font)', name: 'Large' },
  xlarge: { scale: 150, capacity: 5, label: '5 Lines (Extra Large)', name: 'Extra Lg' }
};

let activeTvFontSize = 'medium';
let activeTvCapacity = 12;
let activeTvAudioEnabled = false; // Default: OFF (Admin controlled)
let activeTvShowQr = true; // Default: ON (Admin controlled)

function getTvCapacityBadge() { return document.getElementById('tv-capacity-badge'); }
function getTvScaleDisplay() { return document.getElementById('tv-scale-display'); }
function getTvFontSlider() { return document.getElementById('tv-font-slider'); }
function getTvAudioStatusBadge() { return document.getElementById('tv-audio-status-badge'); }
function getBtnToggleTvAudio() { return document.getElementById('btn-toggle-tv-audio'); }
function getTvAudioBtnIcon() { return document.getElementById('tv-audio-btn-icon'); }
function getTvAudioBtnText() { return document.getElementById('tv-audio-btn-text'); }
function getTvQrStatusBadge() { return document.getElementById('tv-qr-status-badge'); }
function getBtnToggleTvQr() { return document.getElementById('btn-toggle-tv-qr'); }
function getTvQrBtnIcon() { return document.getElementById('tv-qr-btn-icon'); }
function getTvQrBtnText() { return document.getElementById('tv-qr-btn-text'); }

function syncTvQrUI(showQr) {
  activeTvShowQr = showQr !== false;
  const badge = getTvQrStatusBadge();
  const btn = getBtnToggleTvQr();
  const icon = getTvQrBtnIcon();
  const text = getTvQrBtnText();

  if (activeTvShowQr) {
    if (badge) {
      badge.textContent = 'Visible (Shown)';
      badge.style.background = 'rgba(16, 185, 129, 0.2)';
      badge.style.color = '#34d399';
      badge.style.borderColor = 'rgba(16, 185, 129, 0.4)';
    }
    if (btn) {
      btn.style.borderColor = 'rgba(239, 68, 68, 0.35)';
      btn.style.background = 'rgba(239, 68, 68, 0.15)';
      btn.style.color = '#fca5a5';
    }
    if (icon) icon.textContent = '👁️‍🗨️';
    if (text) text.textContent = 'Hide QR';
  } else {
    if (badge) {
      badge.textContent = 'Hidden (Removed)';
      badge.style.background = 'rgba(148, 163, 184, 0.15)';
      badge.style.color = '#94a3b8';
      badge.style.borderColor = 'rgba(148, 163, 184, 0.3)';
    }
    if (btn) {
      btn.style.borderColor = 'rgba(16, 185, 129, 0.4)';
      btn.style.background = 'rgba(16, 185, 129, 0.15)';
      btn.style.color = '#34d399';
    }
    if (icon) icon.textContent = '📱';
    if (text) text.textContent = 'Show QR';
  }
}

async function toggleTvQr() {
  const nextState = !activeTvShowQr;
  activeTvShowQr = nextState;
  syncTvQrUI(nextState);

  if (!currentSessionId) return;

  // 1. Instant WebSocket broadcast to connected TV displays
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({
      type: 'UPDATE_TV_SETTINGS',
      sessionId: currentSessionId,
      fontSize: activeTvFontSize,
      capacity: activeTvCapacity,
      audioEnabled: activeTvAudioEnabled,
      showQr: nextState
    }));
  }

  // 2. Persist to server session storage
  try {
    await fetch(`/api/session/${currentSessionId}/tv-settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fontSize: activeTvFontSize,
        capacity: activeTvCapacity,
        audioEnabled: activeTvAudioEnabled,
        showQr: nextState
      })
    });
  } catch (e) {}
}

function syncTvAudioUI(enabled) {
  activeTvAudioEnabled = Boolean(enabled);
  const badge = getTvAudioStatusBadge();
  const btn = getBtnToggleTvAudio();
  const icon = getTvAudioBtnIcon();
  const text = getTvAudioBtnText();

  if (activeTvAudioEnabled) {
    if (badge) {
      badge.textContent = '🔊 LIVE ON TV';
      badge.style.background = 'rgba(16, 185, 129, 0.2)';
      badge.style.color = '#34d399';
      badge.style.borderColor = 'rgba(16, 185, 129, 0.4)';
    }
    if (btn) {
      btn.style.borderColor = '#10b981';
      btn.style.background = 'rgba(16, 185, 129, 0.25)';
      btn.style.color = '#34d399';
    }
    if (icon) icon.textContent = '⏸';
    if (text) text.textContent = 'Turn OFF TV Audio';
  } else {
    if (badge) {
      badge.textContent = 'OFF (Muted)';
      badge.style.background = 'rgba(148, 163, 184, 0.15)';
      badge.style.color = '#94a3b8';
      badge.style.borderColor = 'rgba(148, 163, 184, 0.3)';
    }
    if (btn) {
      btn.style.borderColor = 'rgba(148, 163, 184, 0.3)';
      btn.style.background = 'rgba(30, 41, 59, 0.8)';
      btn.style.color = '#f8fafc';
    }
    if (icon) icon.textContent = '▶';
    if (text) text.textContent = 'Turn ON TV Audio';
  }
}

async function toggleTvAudio() {
  const nextState = !activeTvAudioEnabled;
  activeTvAudioEnabled = nextState;
  syncTvAudioUI(nextState);

  if (!currentSessionId) return;

  // 1. Instant WebSocket broadcast to connected TV displays
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({
      type: 'UPDATE_TV_SETTINGS',
      sessionId: currentSessionId,
      fontSize: activeTvFontSize,
      capacity: activeTvCapacity,
      audioEnabled: nextState,
      showQr: activeTvShowQr
    }));
  }

  // 2. Persist to server session storage
  try {
    await fetch(`/api/session/${currentSessionId}/tv-settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fontSize: activeTvFontSize,
        capacity: activeTvCapacity,
        audioEnabled: nextState,
        showQr: activeTvShowQr
      })
    });
  } catch (e) {}
}

function syncTvFontSizeUI(fontSize, capacity) {
  if (!fontSize) return;
  activeTvFontSize = fontSize;
  if (capacity) activeTvCapacity = Number(capacity);

  const tvPresetBtns = document.querySelectorAll('.btn-tv-preset');
  tvPresetBtns.forEach(btn => {
    const isMatch = btn.getAttribute('data-size') === String(fontSize);
    if (isMatch) {
      btn.classList.add('active');
      btn.style.borderColor = '#10b981';
      btn.style.background = 'rgba(16, 185, 129, 0.2)';
      btn.style.color = '#34d399';
      btn.style.fontWeight = '700';
    } else {
      btn.classList.remove('active');
      btn.style.borderColor = 'rgba(148, 163, 184, 0.2)';
      btn.style.background = 'rgba(30, 41, 59, 0.7)';
      btn.style.color = '#f1f5f9';
      btn.style.fontWeight = 'normal';
    }
  });

  let scaleNum = 100;
  let capacityText = `${activeTvCapacity} Lines (3X Capacity)`;

  if (TV_PRESETS_INFO[fontSize]) {
    scaleNum = TV_PRESETS_INFO[fontSize].scale;
    activeTvCapacity = TV_PRESETS_INFO[fontSize].capacity;
    capacityText = TV_PRESETS_INFO[fontSize].label;
  } else if (!isNaN(Number(fontSize))) {
    scaleNum = Number(fontSize);
    activeTvCapacity = capacity || Math.max(4, Math.round(12 / (scaleNum / 100)));
    capacityText = `${activeTvCapacity} Lines (~${scaleNum}%)`;
  }

  const slider = getTvFontSlider();
  const scaleDisplay = getTvScaleDisplay();
  const capacityBadge = getTvCapacityBadge();

  if (slider) slider.value = scaleNum;
  if (scaleDisplay) scaleDisplay.textContent = `${scaleNum}%`;
  if (capacityBadge) capacityBadge.textContent = capacityText;
}

async function setTvFontSize(fontSize, capacity = null) {
  activeTvFontSize = fontSize;
  let targetCap = capacity;
  if (!targetCap && TV_PRESETS_INFO[fontSize]) {
    targetCap = TV_PRESETS_INFO[fontSize].capacity;
  }
  syncTvFontSizeUI(fontSize, targetCap);

  if (!currentSessionId) return;

  // 1. Instant WebSocket broadcast to connected TV displays
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({
      type: 'UPDATE_TV_SETTINGS',
      sessionId: currentSessionId,
      fontSize,
      capacity: targetCap,
      audioEnabled: activeTvAudioEnabled,
      showQr: activeTvShowQr
    }));
  }

  // 2. Persist to server session storage
  try {
    await fetch(`/api/session/${currentSessionId}/tv-settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fontSize,
        capacity: targetCap,
        audioEnabled: activeTvAudioEnabled,
        showQr: activeTvShowQr
      })
    });
  } catch (e) {}
}

function initTvFontControls() {
  const tvPresetBtns = document.querySelectorAll('.btn-tv-preset');
  tvPresetBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const size = btn.getAttribute('data-size');
      setTvFontSize(size);
    });
  });

  const slider = getTvFontSlider();
  if (slider) {
    let sliderDebounceTimer = null;
    slider.addEventListener('input', (e) => {
      const scale = Number(e.target.value);
      const capacity = Math.max(4, Math.round(12 / (scale / 100)));
      syncTvFontSizeUI(scale, capacity);
      if (sliderDebounceTimer) clearTimeout(sliderDebounceTimer);
      sliderDebounceTimer = setTimeout(() => {
        sliderDebounceTimer = null;
        setTvFontSize(scale, capacity);
      }, 150);
    });

    slider.addEventListener('change', (e) => {
      if (sliderDebounceTimer) {
        clearTimeout(sliderDebounceTimer);
        sliderDebounceTimer = null;
      }
      const scale = Number(e.target.value);
      const capacity = Math.max(4, Math.round(12 / (scale / 100)));
      setTvFontSize(scale, capacity);
    });
  }

  const btnToggleTvAudio = getBtnToggleTvAudio();
  if (btnToggleTvAudio) {
    btnToggleTvAudio.addEventListener('click', toggleTvAudio);
  }

  const btnToggleTvQr = getBtnToggleTvQr();
  if (btnToggleTvQr) {
    btnToggleTvQr.addEventListener('click', toggleTvQr);
  }
}

// ─── INITIALIZATION ───
let controlsInitialized = false;
async function initPostAuth() {
  try {
    const res = await fetch('/api/status');
    if (res.ok) {
      const data = await res.json();
      isSonioxActive = Boolean(data.providers && (data.providers.sonioxStreaming === true || data.providers.sonioxConfigured === true));
      isSonioxDegraded = false;
      if (isSonioxActive) {
        console.log('[Soniox] Real-time streaming is ACTIVE - Web Speech fallback will be skipped');
      }
    }
  } catch (e) {
    console.warn('[Init] Could not check Soniox status:', e.message);
  }
  setupViewRouting();
}

async function init() {
  if (!controlsInitialized) {
    controlsInitialized = true;
    initTvScreenControls();
    initTvFontControls();
  }
  const authed = await checkAuth();
  if (authed === true) {
    await initPostAuth();
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
