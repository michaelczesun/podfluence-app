// CRM-Testseite deep-test: Start-Skript, am 23.12.2026 unveraendert aus hq-4b320813c307/deep-test.html ausgelagert,
// weil die Schutzregel (Content-Security-Policy) keine eingebetteten Skripte erlaubt.
import { sb, currentUserContext } from '/lib/supabase.js?v=20260608k';

// Alle Panel-IDs die wir testen (aus permissions.json struktur, plus admin-home + audit-log)
const PANELS = [
  // Pulse
  'admin-home','kpi-live-totals','dau-trend','new-signups-7d','crash-rate',
  // People
  'users-list','user-type-split','verified-premium-flags','onboarding-funnel','client-build-versions','top-listeners','leads-pipeline','team-management',
  // Growth
  'posts-per-day','episodes-per-day','trending-hashtags','podcaster-engagement-7d','listens-per-day','top-listened-podcasts','vibe-distribution','users-by-country','referral-leaderboard','referral-overview','invite-codes-usage','trending-podcasters','achievements-unlocks',
  // Content
  'recent-updates-feed','active-polls','open-bug-reports','bug-reports-triage','podcast-verification-queue','insta-approval-queue','insta-post-type-scores','newsletter-audience-sync','push-broadcast',
  // System
  'settings','app-settings','audit-log','tasks-inbox','storage-ops',
];

const results = [];
const networkErrors = [];

// Monkey-patch fetch + console.error
const origFetch = window.fetch;
window.fetch = async function(...args) {
  const url = typeof args[0] === 'string' ? args[0] : args[0].url;
  try {
    const r = await origFetch.apply(this, args);
    if (!r.ok) {
      const body = await r.clone().text().catch(() => '');
      networkErrors.push({ url: url.slice(-80), status: r.status, body: body.slice(0, 200) });
    }
    return r;
  } catch (e) {
    networkErrors.push({ url: url.slice(-80), status: 'ERR', body: String(e.message || e) });
    throw e;
  }
};

const errorsByPanel = new Map();
const origConsoleError = console.error;
console.error = function(...args) {
  const cur = window.__currentPanel;
  if (cur) {
    if (!errorsByPanel.has(cur)) errorsByPanel.set(cur, []);
    errorsByPanel.get(cur).push(args.map(a => (a && a.message) || String(a)).join(' ').slice(0, 200));
  }
  origConsoleError.apply(console, args);
};

document.getElementById('run').addEventListener('click', async () => {
  const ctx = await currentUserContext();
  if (!ctx) { alert('Bitte erst im CRM einloggen'); window.location.href = '/login/'; return; }

  const btn = document.getElementById('run');
  btn.disabled = true; btn.textContent = '⏳ Läuft …';
  const progress = document.getElementById('progress');
  const resultsEl = document.getElementById('results');
  const hidden = document.getElementById('hidden');

  let i = 0;
  for (const id of PANELS) {
    i++;
    progress.textContent = `${i}/${PANELS.length}: ${id}`;
    window.__currentPanel = id;
    networkErrors.length = 0;
    const before = errorsByPanel.has(id) ? errorsByPanel.get(id).length : 0;

    let status = 'ok', errText = '';
    const cont = document.createElement('div');
    hidden.innerHTML = '';
    hidden.appendChild(cont);
    try {
      const mod = await import(`/hq-4b320813c307/panels/${id}.js?v=20260608k&t=${Date.now()}`);
      const panel = mod.default || mod;
      if (panel && typeof panel.mount === 'function') {
        await panel.mount(cont);
        await new Promise(r => setTimeout(r, 3000));
      } else {
        status = 'warn'; errText = 'kein default.mount export';
      }
    } catch (e) {
      status = 'err'; errText = String(e.message || e).slice(0, 300);
    }

    const consErrs = errorsByPanel.get(id) || [];
    const consDelta = consErrs.slice(before);
    const net4xx = networkErrors.filter(n => typeof n.status === 'number' && n.status >= 400);
    if (status === 'ok' && (consDelta.length > 0 || net4xx.length > 0)) status = 'warn';
    if (net4xx.some(n => n.status >= 500)) status = 'err';

    const networkSummary = net4xx.slice(0, 3).map(n => `${n.status} ${n.url}`).join('\n');
    const errsSummary = errText || consDelta.slice(0, 3).join('\n');

    results.push({ panel: id, status, errors: errsSummary, network: networkSummary });
    const row = document.createElement('div');
    row.className = `row ${status}`;
    row.innerHTML = `
      <div><strong>${id}</strong></div>
      <div><span class="badge ${status}">${status.toUpperCase()}</span></div>
      <div class="errs">${errsSummary || '—'}${networkSummary ? '\n' + networkSummary : ''}</div>
    `;
    resultsEl.appendChild(row);
  }

  const okCount = results.filter(r => r.status === 'ok').length;
  const warnCount = results.filter(r => r.status === 'warn').length;
  const errCount = results.filter(r => r.status === 'err').length;
  progress.innerHTML = `<strong style="color:#34D399">${okCount} OK</strong> · <strong style="color:#FCD34D">${warnCount} WARN</strong> · <strong style="color:#F87171">${errCount} ERR</strong>`;

  // Build copy-ready report
  const report = results.map(r => `[${r.status.toUpperCase()}] ${r.panel}\n${r.errors}${r.network ? '\nNET: ' + r.network : ''}`).join('\n---\n');
  const reportEl = document.getElementById('report');
  reportEl.textContent = report;
  reportEl.style.display = 'block';
  document.getElementById('copy').style.display = 'inline-block';
  btn.disabled = false; btn.textContent = '▶ Nochmal';
});

document.getElementById('copy').addEventListener('click', async () => {
  const report = document.getElementById('report').textContent;
  await navigator.clipboard.writeText(report);
  const btn = document.getElementById('copy');
  btn.textContent = '✓ Kopiert'; setTimeout(() => btn.textContent = '📋 Report kopieren', 2000);
});
