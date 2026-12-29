// NoorPath — Master Admin Affiliate & Coupon Analytics Controller
(() => {
  'use strict';

  const btnNavAffiliates = document.getElementById('btn-nav-affiliates');
  const btnCopySignup = document.getElementById('btn-aff-copy-signup');
  const btnExportCsv = document.getElementById('btn-aff-export-csv');
  const btnRefresh = document.getElementById('btn-aff-refresh');
  const btnOpenCreate = document.getElementById('btn-aff-open-create');
  const feedbackEl = document.getElementById('aff-feedback');

  const kpiPartners = document.getElementById('aff-kpi-partners');
  const kpiPartnersSub = document.getElementById('aff-kpi-partners-sub');
  const kpiRedemptions = document.getElementById('aff-kpi-redemptions');
  const kpiDiscountsSub = document.getElementById('aff-kpi-discounts-sub');
  const kpiNet = document.getElementById('aff-kpi-net');
  const kpiGrossSub = document.getElementById('aff-kpi-gross-sub');
  const kpiUnpaid = document.getElementById('aff-kpi-unpaid');
  const kpiPaidSub = document.getElementById('aff-kpi-paid-sub');

  const tableBody = document.getElementById('aff-table-body');
  const redemptionsBody = document.getElementById('aff-redemptions-body');
  const filterPartner = document.getElementById('aff-filter-partner');
  const searchInput = document.getElementById('aff-search-input');

  const modal = document.getElementById('affiliate-modal');
  const modalTitle = document.getElementById('aff-modal-title');
  const btnModalClose = document.getElementById('btn-aff-modal-close');
  const btnCancel = document.getElementById('btn-aff-cancel');
  const btnGenCode = document.getElementById('btn-aff-gen-code');
  const form = document.getElementById('aff-form');
  const editIdEl = document.getElementById('aff-edit-id');
  const nameEl = document.getElementById('aff-name');
  const emailEl = document.getElementById('aff-email');
  const channelEl = document.getElementById('aff-channel');
  const codeEl = document.getElementById('aff-code');
  const discountEl = document.getElementById('aff-discount');
  const commissionEl = document.getElementById('aff-commission');
  const statusEl = document.getElementById('aff-status');
  const passwordEl = document.getElementById('aff-password');
  const notesEl = document.getElementById('aff-notes');
  const formErrorEl = document.getElementById('aff-form-error');

  let cachedAffiliates = [];
  let searchTimer = null;

  function esc(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function fmtMoney(n) {
    return '$' + Number(n || 0).toFixed(2);
  }

  function fmtDate(ms) {
    if (!ms) return '-';
    try {
      return new Date(ms).toLocaleString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch (_) {
      return new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
    }
  }

  function getAuthHeaders(extra = {}) {
    const token = window.NoorPathAdmin && window.NoorPathAdmin.getAdminToken
      ? window.NoorPathAdmin.getAdminToken()
      : localStorage.getItem('mosq_admin_token');
    return {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...extra
    };
  }

  function showFeedback(msg, isError = false) {
    if (!feedbackEl) return;
    feedbackEl.textContent = msg;
    feedbackEl.style.display = 'block';
    feedbackEl.style.background = isError ? 'rgba(239,68,68,0.14)' : 'rgba(16,185,129,0.14)';
    feedbackEl.style.border = isError ? '1px solid rgba(239,68,68,0.4)' : '1px solid rgba(16,185,129,0.4)';
    feedbackEl.style.color = isError ? '#fca5a5' : '#6ee7b7';
    clearTimeout(showFeedback._t);
    showFeedback._t = setTimeout(() => {
      feedbackEl.style.display = 'none';
    }, 5000);
  }

  async function copyText(text, successMsg) {
    try {
      await navigator.clipboard.writeText(text);
      showFeedback(successMsg);
    } catch (_) {
      window.prompt('Copy this:', text);
    }
  }

  async function loadDashboard() {
    const params = new URLSearchParams();
    if (filterPartner && filterPartner.value) params.set('affiliateId', filterPartner.value);
    if (searchInput && searchInput.value.trim()) params.set('search', searchInput.value.trim());

    try {
      const res = await fetch(`/api/admin/affiliates/dashboard?${params.toString()}`, {
        headers: getAuthHeaders()
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showFeedback(data.error || 'Could not load affiliate dashboard.', true);
        return;
      }

      cachedAffiliates = data.affiliates || [];
      renderSummary(data.summary || {});
      renderPartnerFilter(cachedAffiliates);
      renderAffiliatesTable(cachedAffiliates);
      renderRedemptionsTable(data.redemptions || []);
    } catch (err) {
      showFeedback('Network error loading affiliate dashboard: ' + err.message, true);
    }
  }

  function renderSummary(s) {
    if (kpiPartners) kpiPartners.textContent = String(s.activeAffiliates || 0);
    if (kpiPartnersSub) kpiPartnersSub.textContent = `${s.totalAffiliates || 0} total (${s.pausedAffiliates || 0} paused)`;
    if (kpiRedemptions) kpiRedemptions.textContent = String(s.totalRedemptions || 0);
    if (kpiDiscountsSub) kpiDiscountsSub.textContent = `${fmtMoney(s.totalDiscountGiven)} discounts given`;
    if (kpiNet) kpiNet.textContent = fmtMoney(s.netRevenue);
    if (kpiGrossSub) kpiGrossSub.textContent = `${fmtMoney(s.grossRevenue)} gross before discount`;
    if (kpiUnpaid) kpiUnpaid.textContent = fmtMoney(s.unpaidCommission);
    if (kpiPaidSub) kpiPaidSub.textContent = `${fmtMoney(s.paidCommission)} already paid`;
  }

  function renderPartnerFilter(affiliates) {
    if (!filterPartner) return;
    const current = filterPartner.value;
    filterPartner.innerHTML = '<option value="">All Affiliates</option>' + affiliates.map((a) =>
      `<option value="${esc(a.id)}">${esc(a.name)} (${esc(a.code)})</option>`
    ).join('');
    filterPartner.value = current;
  }

  function renderAffiliatesTable(affiliates) {
    if (!tableBody) return;
    if (!affiliates.length) {
      tableBody.innerHTML = '<tr><td colspan="8" style="padding:1.6rem;text-align:center;color:#94a3b8;">No affiliates yet. Click <strong>＋ Create Affiliate / Coupon</strong> or share <strong>/affiliate.html</strong> with influencers.</td></tr>';
      return;
    }
    tableBody.innerHTML = affiliates.map((a) => {
      const statusHtml = a.status === 'active'
        ? '<span class="badge-status active">ACTIVE</span>'
        : '<span class="badge-status paused">PAUSED</span>';
      const sourceTag = a.source === 'self_signup'
        ? '<span style="font-size:0.68rem;color:#7dd3fc;margin-left:0.35rem;">(Self-Signup)</span>'
        : '';
      const toggleLabel = a.status === 'active' ? 'Pause' : 'Resume';
      return `
        <tr style="border-bottom: 1px solid rgba(148,163,184,0.12);">
          <td style="padding: 0.7rem 0.5rem;">
            <div style="font-weight:700;color:#f8fafc;">${esc(a.name)}${sourceTag}</div>
            <div style="font-size:0.75rem;color:#94a3b8;">${esc(a.email || a.channel || 'No email')}</div>
          </td>
          <td style="padding: 0.7rem 0.5rem;">
            <span style="font-family:monospace;font-weight:800;font-size:0.9rem;color:#fde68a;background:rgba(245,158,11,0.12);border:1px solid rgba(245,158,11,0.32);padding:0.2rem 0.45rem;border-radius:6px;">${esc(a.code)}</span>
            <button type="button" class="btn btn-secondary" data-action="copy-code" data-code="${esc(a.code)}" style="padding:0.18rem 0.45rem;font-size:0.72rem;margin-left:0.25rem;" title="Copy Code">📋</button>
          </td>
          <td style="padding: 0.7rem 0.5rem; color:#cbd5e1;">
            ${esc(a.discountPercent)}% off / ${esc(a.commissionPercent)}% comm.
          </td>
          <td style="padding: 0.7rem 0.5rem; font-weight:700; color:#34d399;">${esc(a.redemptionCount || 0)}</td>
          <td style="padding: 0.7rem 0.5rem; color:#e2e8f0;">${fmtMoney(a.netRevenue)}</td>
          <td style="padding: 0.7rem 0.5rem;">
            <span style="color:#fbbf24;font-weight:700;">${fmtMoney(a.unpaidCommission)}</span>
            <span style="color:#64748b;"> / </span>
            <span style="color:#6ee7b7;">${fmtMoney(a.paidCommission)}</span>
          </td>
          <td style="padding: 0.7rem 0.5rem;">${statusHtml}</td>
          <td style="padding: 0.7rem 0.5rem; text-align:right; white-space:nowrap;">
            <button type="button" class="btn btn-secondary" data-action="edit" data-id="${esc(a.id)}" style="padding:0.25rem 0.5rem;font-size:0.74rem;">Edit</button>
            <button type="button" class="btn btn-secondary" data-action="toggle" data-id="${esc(a.id)}" data-status="${esc(a.status)}" style="padding:0.25rem 0.5rem;font-size:0.74rem;">${toggleLabel}</button>
            ${Number(a.unpaidCommission) > 0
              ? `<button type="button" class="btn btn-primary" data-action="pay" data-id="${esc(a.id)}" style="padding:0.25rem 0.55rem;font-size:0.74rem;">Mark Paid</button>`
              : ''}
            <button type="button" class="btn btn-danger" data-action="delete" data-id="${esc(a.id)}" style="padding:0.25rem 0.45rem;font-size:0.74rem;background:rgba(239,68,68,0.16);border:1px solid rgba(239,68,68,0.4);color:#fca5a5;">🗑</button>
          </td>
        </tr>
      `;
    }).join('');
  }

  function renderRedemptionsTable(rows) {
    if (!redemptionsBody) return;
    if (!rows.length) {
      redemptionsBody.innerHTML = '<tr><td colspan="8" style="padding:1.5rem;text-align:center;color:#94a3b8;">No matching coupon redemptions yet.</td></tr>';
      return;
    }
    redemptionsBody.innerHTML = rows.map((r) => {
      const payoutBadge = r.payoutStatus === 'paid'
        ? '<span class="badge-status active">PAID</span>'
        : '<span class="badge-status paused">UNPAID</span>';
      const deletedNote = r.affiliateDeleted ? ' <span style="color:#f87171;font-size:0.72rem;">(removed)</span>' : '';
      return `
        <tr style="border-bottom: 1px solid rgba(148,163,184,0.12);">
          <td style="padding:0.6rem 0.5rem;color:#94a3b8;font-size:0.78rem;">${esc(fmtDate(r.createdAt))}</td>
          <td style="padding:0.6rem 0.5rem;font-family:monospace;font-weight:700;color:#fde68a;">${esc(r.couponCode)}</td>
          <td style="padding:0.6rem 0.5rem;color:#f8fafc;">${esc(r.affiliateName)}${deletedNote}</td>
          <td style="padding:0.6rem 0.5rem;font-family:monospace;font-size:0.76rem;color:#cbd5e1;">${esc(r.deviceId)}</td>
          <td style="padding:0.6rem 0.5rem;text-transform:capitalize;color:#e2e8f0;">${esc(r.plan)}</td>
          <td style="padding:0.6rem 0.5rem;color:#cbd5e1;">
            <span style="text-decoration:line-through;color:#64748b;">${fmtMoney(r.originalPrice)}</span>
            → <strong style="color:#6ee7b7;">${fmtMoney(r.finalPrice)}</strong>
            <span style="font-size:0.72rem;color:#94a3b8;">(-${esc(r.discountPercent)}%)</span>
          </td>
          <td style="padding:0.6rem 0.5rem;color:#fbbf24;font-weight:700;">${fmtMoney(r.commissionAmount)}</td>
          <td style="padding:0.6rem 0.5rem;">${payoutBadge}</td>
        </tr>
      `;
    }).join('');
  }

  function openModal(affiliate = null) {
    if (!modal) return;
    if (formErrorEl) formErrorEl.style.display = 'none';
    if (affiliate) {
      modalTitle.textContent = `Edit Affiliate — ${affiliate.name}`;
      editIdEl.value = affiliate.id;
      nameEl.value = affiliate.name || '';
      emailEl.value = affiliate.email || '';
      channelEl.value = affiliate.channel || '';
      codeEl.value = affiliate.code || '';
      discountEl.value = affiliate.discountPercent ?? 10;
      commissionEl.value = affiliate.commissionPercent ?? 20;
      statusEl.value = affiliate.status || 'active';
      passwordEl.value = '';
      notesEl.value = affiliate.notes || '';
    } else {
      modalTitle.textContent = 'Create Affiliate & Coupon Code';
      editIdEl.value = '';
      nameEl.value = '';
      emailEl.value = '';
      channelEl.value = '';
      codeEl.value = '';
      discountEl.value = 10;
      commissionEl.value = 20;
      statusEl.value = 'active';
      passwordEl.value = '';
      notesEl.value = '';
    }
    modal.style.display = 'flex';
  }

  function closeModal() {
    if (modal) modal.style.display = 'none';
  }

  if (btnNavAffiliates) {
    btnNavAffiliates.addEventListener('click', () => {
      if (window.NoorPathAdmin && window.NoorPathAdmin.showAffiliatesView()) {
        loadDashboard();
      }
    });
  }

  if (btnRefresh) btnRefresh.addEventListener('click', loadDashboard);
  if (btnOpenCreate) btnOpenCreate.addEventListener('click', () => openModal(null));
  if (btnModalClose) btnModalClose.addEventListener('click', closeModal);
  if (btnCancel) btnCancel.addEventListener('click', closeModal);

  if (btnCopySignup) {
    btnCopySignup.addEventListener('click', () => {
      copyText(`${window.location.origin}/affiliate.html`, 'Partner self-signup link copied!');
    });
  }

  if (btnExportCsv) {
    btnExportCsv.addEventListener('click', async () => {
      const params = new URLSearchParams();
      if (filterPartner && filterPartner.value) params.set('affiliateId', filterPartner.value);
      try {
        const res = await fetch(`/api/admin/affiliates/export.csv?${params.toString()}`, {
          headers: getAuthHeaders()
        });
        if (!res.ok) {
          showFeedback('Could not export CSV.', true);
          return;
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'noorpath-affiliate-redemptions.csv';
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        showFeedback('CSV exported successfully.');
      } catch (err) {
        showFeedback('Export failed: ' + err.message, true);
      }
    });
  }

  if (btnGenCode) {
    btnGenCode.addEventListener('click', () => {
      const raw = (nameEl.value || 'NOOR').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10) || 'NOOR';
      const rand = Math.floor(10 + Math.random() * 89);
      codeEl.value = `${raw}${rand}`;
    });
  }

  if (filterPartner) filterPartner.addEventListener('change', loadDashboard);
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(loadDashboard, 250);
    });
  }

  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (formErrorEl) formErrorEl.style.display = 'none';
      const id = editIdEl.value.trim();
      const payload = {
        name: nameEl.value.trim(),
        email: emailEl.value.trim(),
        channel: channelEl.value.trim(),
        code: codeEl.value.trim().toUpperCase(),
        discountPercent: Number(discountEl.value) || 10,
        commissionPercent: Number(commissionEl.value),
        status: statusEl.value,
        notes: notesEl.value.trim()
      };
      if (passwordEl.value.trim()) {
        payload.password = passwordEl.value.trim();
      }
      if (!Number.isFinite(payload.commissionPercent)) payload.commissionPercent = 20;

      const url = id ? `/api/admin/affiliates/${encodeURIComponent(id)}` : '/api/admin/affiliates';
      const method = id ? 'PATCH' : 'POST';

      try {
        const res = await fetch(url, {
          method,
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          formErrorEl.textContent = data.error || 'Could not save affiliate.';
          formErrorEl.style.display = 'block';
          return;
        }
        closeModal();
        showFeedback(id ? `Updated affiliate ${data.affiliate.name} (${data.affiliate.code}).` : `Created affiliate ${data.affiliate.name} with code ${data.affiliate.code}!`);
        loadDashboard();
      } catch (err) {
        formErrorEl.textContent = 'Connection error: ' + err.message;
        formErrorEl.style.display = 'block';
      }
    });
  }

  if (tableBody) {
    tableBody.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const id = btn.dataset.id;

      if (action === 'copy-code') {
        const code = btn.dataset.code || '';
        copyText(code, `Copied coupon code: ${code}`);
        return;
      }

      if (action === 'edit') {
        const aff = cachedAffiliates.find((a) => a.id === id);
        if (aff) openModal(aff);
        return;
      }

      if (action === 'toggle') {
        const nextStatus = btn.dataset.status === 'active' ? 'paused' : 'active';
        const res = await fetch(`/api/admin/affiliates/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ status: nextStatus })
        });
        const data = await res.json();
        if (res.ok && data.success) {
          showFeedback(`Affiliate ${data.affiliate.code} is now ${nextStatus}.`);
          loadDashboard();
        } else {
          showFeedback(data.error || 'Could not update status.', true);
        }
        return;
      }

      if (action === 'pay') {
        if (!window.confirm('Mark all unpaid commissions for this affiliate as PAID?')) return;
        const note = window.prompt('Optional payout note (e.g. Wise / PayPal ref):', '') || '';
        const res = await fetch(`/api/admin/affiliates/${encodeURIComponent(id)}/mark-paid`, {
          method: 'POST',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ note })
        });
        const data = await res.json();
        if (res.ok && data.success) {
          showFeedback(data.message || 'Marked as paid.');
          loadDashboard();
        } else {
          showFeedback(data.error || 'Could not mark paid.', true);
        }
        return;
      }

      if (action === 'delete') {
        const aff = cachedAffiliates.find((a) => a.id === id);
        if (!window.confirm(`Remove affiliate "${aff ? aff.name : id}"? Historical redemption records will be kept for accounting.`)) return;
        const res = await fetch(`/api/admin/affiliates/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: getAuthHeaders()
        });
        const data = await res.json();
        if (res.ok && data.success) {
          showFeedback('Affiliate removed (historical redemptions preserved).');
          loadDashboard();
        } else {
          showFeedback(data.error || 'Could not delete affiliate.', true);
        }
      }
    });
  }
})();
