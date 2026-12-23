// Start-Skript von index.html, seit 23.12.2026 in eigener Datei (vorher im HTML eingebettet).
// Grund: Schutzregel (CSP) der Seite verbietet eingebettete Skripte. Inhalt unveraendert.
import { sb } from '/lib/supabase.js?v=20260610q'
import { openCmdK, closeCmdK, toggleCmdK, isCmdKOpen, installCmdK } from '/hq-4b320813c307/lib/cmdk.js?v=20260614-closefab'
import '/hq-4b320813c307/lib/toast.js?v=20260610q-toast'

// ---- Auth-Guard (Admin-Only) ----
const mountEl = document.getElementById('panel-mount')
try {
  const { data: { session }, error: sessionError } = await sb.auth.getSession()
  if (sessionError) throw sessionError
  if (!session) {
    location.replace('/login/?next=/hq-4b320813c307/')
    throw new Error('no session — redirecting')
  }
  const { data: profile, error: profileError } = await sb
    .from('users')
    .select('admin_role, is_app_admin')
    .eq('id', session.user.id)
    .maybeSingle()
  if (profileError) throw profileError
  // admin_role (enum) ist die Wahrheit; is_app_admin (bool) ist Legacy-Fallback
  const resolvedRole = profile?.admin_role || (profile?.is_app_admin ? 'admin' : null)
  if (!resolvedRole) {
    location.replace('/app/')
    throw new Error('not admin — redirecting')
  }
  window.__CRM_ROLE__ = resolvedRole.toLowerCase()
} catch (authErr) {
  mountEl.innerHTML = `<div class="panel-shell"><div class="empty" style="color:#F87171">Auth-Fehler: ${authErr?.message || authErr}<br><br><a href="/login/" style="color:#A78BFA">Erneut anmelden</a></div></div>`
  throw authErr
}

document.getElementById('logout').addEventListener('click', async () => {
  await sb.auth.signOut()
  location.href = '/login/'
})

// ---- Top-Tab-Registry (5 primary entries) ----
// Sub-Module: panels/_tab-<id>.js — laden ihrerseits die existierenden 35 Panel-Dateien.
const TAB_ICONS = {
  cockpit: '🛰️',
  pulse:   '📊',
  people:  '👥',
  growth:  '📈',
  content: '📝',
  system:  '⚙️'
}

// Permissions-Layer: aus lib/permissions.json
let PERMISSIONS = null
try {
  const permRes = await fetch('/hq-4b320813c307/lib/permissions.json?v=20260610q', { cache: 'no-store' })
  PERMISSIONS = await permRes.json()
} catch (e) {
  console.error('[crm] permissions.json load error', e)
  PERMISSIONS = { tabs: {}, nullRoleAccess: false }
}

const role = window.__CRM_ROLE__ || 'admin'
// owner + admin sehen IMMER ALLES — höchste Rollen umgehen Permission-Mapping
const IS_SUPERROLE = role === 'owner' || role === 'admin'

// Top-Tabs gefiltert nach Rolle (deny → ausgeblendet)
// Hash-Format: #<tab>/<subtab> (z.B. #people/users, #growth/funnels)
// id === tabKey === erstes Hash-Segment
const PANELS = Object.entries(PERMISSIONS.tabs || {}).map(([key, def]) => ({
  id: key,
  tabKey: key,
  title: def.label || key,
  icon: TAB_ICONS[key] || '•',
  access: IS_SUPERROLE ? 'rw' : (def.access?.[role] || (PERMISSIONS.nullRoleAccess ? 'rw' : 'deny')),
  subtabs: def.subtabs || null
}))

const VISIBLE_PANELS = PANELS.filter(p => p.access && p.access !== 'deny')
const VISIBLE_IDS = new Set(VISIBLE_PANELS.map(p => p.id))

// Subtab-Key → Eltern-Tab-Key. Viele KPI-Tiles/Links routen historisch auf
// einen BAREN Hash wie '#dau-trend' statt '#pulse/dau-trend'. Ohne diese Map
// landet so ein Hash im Role-Guard (kein Top-Tab) und wird "Kein Zugriff" —
// sogar für owner. Damit lösen wir bare Subtab-Hashes zentral auf.
const SUBTAB_TO_TAB = new Map()
for (const p of PANELS) {
  if (p.subtabs) {
    for (const subKey of Object.keys(p.subtabs)) {
      if (!SUBTAB_TO_TAB.has(subKey)) SUBTAB_TO_TAB.set(subKey, p.id)
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────
// SUBTAB_KEY_ALIAS — die EINE Wahrheit für Subtab-Deep-Links.
//
// Problem: permissions.json definiert FEINGRANULARE Subtab-Keys pro Tab
// (z.B. pulse → admin-home / kpi-live-totals / dau-trend …), aber die
// _tab-*.js-Module rendern INTERNE, gröbere Sub-Segmente mit ANDEREN Keys
// (pulse → now / today / alerts / stream). Ohne Übersetzung landet jeder
// Deep-Link auf dem Default-Subtab des Moduls (ctx.sub passt auf keinen
// internen Key → Fallback).
//
// Diese Map übersetzt permissions-Key → internen Modul-Subtab-Key. Der
// Router (loadPanel) reicht den GEMAPPTEN Key als ctx.sub an tab.mount().
// Keys die hier fehlen werden 1:1 durchgereicht (für Tabs deren permissions-
// Keys bereits = interne Keys sind gibt es keinen Eintrag nötig).
//
// Internes Vokabular je Modul (Quelle: SUB_TABS/SUBTABS-Registry im jeweiligen _tab-*.js):
//   pulse   : live-ops / now / today / alerts / stream
//   people  : users / leads / team / segments
//   growth  : funnel / cohorts / retention / forecast / dau
//   content : posts / podcasts / comments / reports / bot
//   system  : settings / tasks / audit / api-health / backups
const SUBTAB_KEY_ALIAS = {
  pulse: {
    'live-ops':          'live-ops',
    'admin-home':        'now',
    'kpi-live-totals':   'today',
    'dau-trend':         'today',
    'new-signups-7d':    'today',
    'crash-rate':        'alerts'
  },
  people: {
    'users-list':             'users',
    'user-type-split':        'users',
    'verified-premium-flags': 'users',
    'onboarding-funnel':      'users',
    'client-build-versions':  'users',
    'top-listeners':          'users',
    'leads-pipeline':         'leads',
    'team-management':        'team'
  },
  growth: {
    'posts-per-day':           'funnel',
    'episodes-per-day':        'funnel',
    'trending-hashtags':       'funnel',
    'podcaster-engagement-7d': 'funnel',
    'listens-per-day':         'dau',
    'top-listened-podcasts':   'funnel',
    'vibe-distribution':       'funnel',
    'users-by-country':        'funnel',
    'referral-leaderboard':    'funnel',
    'referral-overview':       'funnel',
    'invite-codes-usage':      'funnel',
    'trending-podcasters':     'funnel',
    'achievements-unlocks':    'funnel'
  },
  content: {
    'recent-updates-feed':        'posts',
    'active-polls':               'comments',
    'open-bug-reports':           'reports',
    'bug-reports-triage':         'reports',
    'podcast-verification-queue': 'podcasts',
    'insta-approval-queue':       'bot',
    'insta-post-type-scores':     'bot',
    'newsletter-audience-sync':   'bot',
    'push-broadcast':             'bot',
    'discover-control':           'discover'
  },
  system: {
    'settings':     'settings',
    'app-settings': 'settings',
    'audit-log':    'audit',
    'tasks-inbox':  'tasks',
    'storage-ops':  'settings'
  }
}

// Übersetzt einen permissions-Subtab-Key in den internen Modul-Subtab-Key.
// Fällt auf den Original-Key zurück (manche Module nutzen bereits identische
// Keys, oder der Aufrufer hat schon einen internen Key übergeben).
function mapSubKey(tabKey, subKey) {
  if (!subKey) return subKey
  const tabMap = SUBTAB_KEY_ALIAS[tabKey]
  if (tabMap && Object.prototype.hasOwnProperty.call(tabMap, subKey)) {
    return tabMap[subKey]
  }
  return subKey
}

// Default-Subtab pro Tab: erster Subtab auf den die Rolle Zugriff hat
function defaultSubFor(tabKey) {
  const meta = PANELS.find(p => p.id === tabKey)
  if (!meta?.subtabs) return ''
  const entries = Object.entries(meta.subtabs)
  const first = entries.find(([, acc]) => {
    if (IS_SUPERROLE) return true
    const a = (acc && typeof acc === 'object') ? acc[role] : acc
    return a && a !== 'deny'
  })
  return first ? first[0] : ''
}

// Vollständigen Hash-Pfad bauen (für Sidebar-Links: #tab/defaultsub)
function buildHashFor(tabKey) {
  const sub = defaultSubFor(tabKey)
  return sub ? `${tabKey}/${sub}` : tabKey
}

// ---- Sidebar rendern (flach, 5 Top-Tabs) ----
const sidebar = document.getElementById('sidebar')
sidebar.innerHTML = `
  <div class="cat" data-cat="top">
    <div class="cat-items" style="gap:2px">
      ${VISIBLE_PANELS.map(p => `
        <a href="#${buildHashFor(p.id)}" data-pid="${p.id}" class="top-tab-link">
          <span class="ic" style="font-size:15px;margin-right:10px">${p.icon}</span>
          <span class="lbl">${p.title}</span>
        </a>
      `).join('')}
    </div>
  </div>
`

// Top-Tab-Links: etwas mehr Padding, kein left-indent
const topTabStyle = document.createElement('style')
topTabStyle.textContent = `
  .top-tab-link {
    padding: 11px 14px !important;
    display: flex !important; align-items: center;
    font-size: 14px !important;
    font-weight: 500;
  }
  .top-tab-link.active {
    background: linear-gradient(90deg, rgba(139,92,246,0.28), rgba(139,92,246,0.08));
  }
`
document.head.appendChild(topTabStyle)

// ---- Mobile Bottom-Tab-Bar (<768px) ----
// SVG-Icons pro Top-Tab (stroke-based, fill nur wenn active)
const BOTTOM_TAB_SVGS = {
  cockpit: '<svg viewBox="0 0 24 24"><path d="M12 14l3-3"/><path d="M3.5 18a9 9 0 1 1 17 0"/><circle cx="12" cy="14" r="1.3"/></svg>',
  pulse:   '<svg viewBox="0 0 24 24"><path d="M3 12h4l2-6 4 12 2-6h6"/></svg>',
  people:  '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.2"/><path d="M2.5 20c.6-3.4 3.3-5.3 6.5-5.3s5.9 1.9 6.5 5.3"/><circle cx="17" cy="9" r="2.6"/><path d="M16 14.8c2.7.2 4.7 1.9 5.5 5.2"/></svg>',
  growth:  '<svg viewBox="0 0 24 24"><path d="M3 17l6-6 4 4 8-9"/><path d="M14 6h7v7"/></svg>',
  content: '<svg viewBox="0 0 24 24"><path d="M5 3h10l4 4v14H5z"/><path d="M14 3v5h5"/><path d="M8 13h8M8 17h5"/></svg>',
  system:  '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1A1.7 1.7 0 0 0 15 4.6a1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9c.1.7.5 1.3 1.5 1.4H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1.6z"/></svg>'
}
const BOTTOM_TAB_ORDER = ['cockpit', 'pulse', 'people', 'growth', 'content', 'system']
const bottomBar = document.getElementById('mobile-bottom-bar')
const bottomTabs = BOTTOM_TAB_ORDER
  .map(key => VISIBLE_PANELS.find(p => p.id === key))
  .filter(Boolean)
if (bottomTabs.length) {
  bottomBar.innerHTML = bottomTabs.map(p => `
    <a href="#${buildHashFor(p.id)}" data-pid="${p.id}" class="mobile-tab-item">
      <span class="mtab-ic">${BOTTOM_TAB_SVGS[p.id] || ''}</span>
      <span class="mtab-lbl">${p.title}</span>
    </a>
  `).join('')
  document.body.classList.add('has-bottom-bar')
}

// ---- Toast ---- (Lib lädt window.toast via /hq-4b320813c307/lib/toast.js)

// ---- Sidebar Toggle (mobile + Cmd+/) ----
const shellEl = document.getElementById('shell')
const sidebarToggle = document.getElementById('sidebar-toggle')

// Default-State: auf Mobile (<768px) sidebar GESCHLOSSEN, auf Desktop offen
function initSidebarState() {
  if (window.innerWidth < 768) {
    shellEl.classList.remove('sidebar-open')
  } else {
    shellEl.classList.add('sidebar-open')
    shellEl.classList.remove('sidebar-collapsed')
  }
}
initSidebarState()

// Resize: bei Übergang Desktop↔Mobile Sidebar-State korrigieren
// (sonst bleibt Sidebar nach Resize fälschlicherweise offen/zu)
let _wasMobile = window.innerWidth < 768
window.addEventListener('resize', () => {
  const isMobile = window.innerWidth < 768
  if (isMobile !== _wasMobile) {
    _wasMobile = isMobile
    initSidebarState()
  }
})

sidebarToggle?.addEventListener('click', (e) => {
  e.stopPropagation()
  shellEl.classList.toggle('sidebar-open')
  // Desktop-Collapse-Modus nur >=1024px
  if (window.innerWidth >= 1024) {
    shellEl.classList.toggle('sidebar-collapsed')
  }
})

// Mobile: Klick auf Backdrop (außerhalb der Sidebar) schließt sie
shellEl.addEventListener('click', (e) => {
  if (e.target.closest('aside')) return
  if (e.target.closest('#sidebar-toggle')) return
  if (window.innerWidth < 768) {
    shellEl.classList.remove('sidebar-open')
  }
})

// Mobile: Klick auf einen Sidebar-Link schließt die Sidebar danach
sidebar.addEventListener('click', (e) => {
  // closest statt matches — fängt auch Klicks auf Icon/Span innerhalb des <a>
  if (e.target.closest('a[data-pid]') && window.innerWidth < 768) {
    shellEl.classList.remove('sidebar-open')
  }
})

// ---- Settings button ----
// settings ist ein SUB-TAB von 'system', nicht ein eigener Top-Tab.
// Direkter Hash '#settings' würde im Role-Guard (VISIBLE_IDS.has('settings') === false)
// als "Kein Zugriff" abgelehnt — auch für owner. Daher korrekt auf #system/settings routen.
document.getElementById('settings-btn')?.addEventListener('click', () => {
  location.hash = '#system/settings'
})

// ---- Cmd-K Universal Bar (lib/cmdk.js) ----
installCmdK({
  sb,
  panels: VISIBLE_PANELS.map(p => ({ id: p.id, title: p.title, icon: p.icon })),
  buildHashFor,
  role: window.__CRM_ROLE__ || 'admin',
  bindKeyboard: true,
  installMicFab: true
})

// Global-search input in top-bar opens Cmd+K modal
document.getElementById('global-search-input')?.addEventListener('focus', e => {
  e.target.blur()
  openCmdK()
})

// ---- Keyboard Shortcuts (Cmd+K wird vom cmdk-Modul gehandhabt) ----
window.addEventListener('keydown', e => {
  const meta = e.metaKey || e.ctrlKey
  // Cmd+/ — Desktop: toggle collapse; Mobile: toggle drawer
  if (meta && e.key === '/') {
    e.preventDefault()
    if (window.innerWidth >= 1024) {
      shellEl.classList.toggle('sidebar-collapsed')
      shellEl.classList.toggle('sidebar-open')
    } else {
      shellEl.classList.toggle('sidebar-open')
    }
    return
  }
  // ESC
  if (e.key === 'Escape') {
    if (isCmdKOpen()) return  // Modul handhabt sein eigenes Esc
    // close any open drawer/modal
    document.querySelectorAll('.drawer.open, .modal.open, [data-dismiss-on-esc].open').forEach(el => {
      el.classList.remove('open')
    })
    document.querySelectorAll('.drawer-backdrop, .modal-backdrop').forEach(el => el.remove())
  }
})

// ---- Routing / Lazy-Load ----
const cache = new Map()
const mount = document.getElementById('panel-mount')

async function loadPanel() {
  const hashRaw = location.hash.replace(/^#/, '').trim()
  // Hash-Format: <tab>/<subtab>?<params>  — beides optional
  const [hashPath, queryStr = ''] = hashRaw.split('?')
  const segments = hashPath.split('/').filter(Boolean)
  // Legacy-Migration: alte '#tab-<key>'-Hashes auf neues Format umbiegen
  let rawTab = segments[0] || ''
  if (rawTab.startsWith('tab-')) rawTab = rawTab.slice(4)
  let subFromHash = segments[1] || ''
  // Back-Compat: alte Sub-Tab-Module schreiben '?sub=<key>' in den Hash.
  // Wenn der Pfad keinen zweiten Segment hat, akzeptiere ?sub=.
  if (!subFromHash && queryStr) {
    try {
      const sp = new URLSearchParams(queryStr)
      if (sp.get('sub')) subFromHash = sp.get('sub')
    } catch {}
  }

  // Default-Load: 'cockpit' (Founder-Hauptdashboard) falls verfügbar, sonst 'pulse', sonst erster sichtbarer Tab
  const fallback = (VISIBLE_PANELS.find(p => p.id === 'cockpit') || VISIBLE_PANELS.find(p => p.id === 'pulse') || VISIBLE_PANELS[0])?.id
  let id = rawTab || fallback

  // Bare-Subtab-Hash auflösen: ist 'id' kein Top-Tab aber ein bekannter Subtab
  // (z.B. '#dau-trend', '#settings', '#users-list'), auf '#<elternTab>/<subtab>'
  // umbiegen statt fälschlich "Kein Zugriff" zu zeigen.
  if (id && !VISIBLE_IDS.has(id) && SUBTAB_TO_TAB.has(id)) {
    subFromHash = id
    id = SUBTAB_TO_TAB.get(id)
    rawTab = id
    const target = '#' + id + '/' + subFromHash + (queryStr ? '?' + queryStr : '')
    if (location.hash !== target) history.replaceState(null, '', target)
  }

  // Role-Guard: nicht erlaubte Top-Tabs auf Fallback zurückbiegen
  if (id && !VISIBLE_IDS.has(id)) {
    mount.innerHTML = `<div class="panel-shell"><div class="empty" style="color:#F87171">Kein Zugriff auf „${id}" (Rolle: ${role}).</div></div>`
    return
  }

  // Falls noch kein Subtab im Hash, aber Tab hat welche → in Hash setzen (ohne Reload-Loop)
  if (!subFromHash) {
    const def = defaultSubFor(id)
    if (def) {
      const target = '#' + id + '/' + def + (queryStr ? '?' + queryStr : '')
      if (location.hash !== target) {
        // replaceState verhindert History-Pollution + zweiten hashchange-Fire
        history.replaceState(null, '', target)
      }
      subFromHash = def
    }
  }

  // Set active state
  sidebar.querySelectorAll('a[data-pid]').forEach(a => {
    a.classList.toggle('active', a.dataset.pid === id)
  })
  bottomBar.querySelectorAll('a[data-pid]').forEach(a => {
    a.classList.toggle('mobile-tab-active', a.dataset.pid === id)
  })

  // Color-Language pro Top-Tab: setzt CSS-Custom-Props via [data-active-tab="…"]-Selektor
  // (siehe /hq-4b320813c307/lib/theme.css). --tab-accent / --tab-glow steuern Sidebar-Glow,
  // Section-Title-Border und Hero-Tile-Hover-Border.
  if (id) document.body.setAttribute('data-active-tab', id)

  const meta = PANELS.find(p => p.id === id)
  if (!meta) {
    mount.innerHTML = `<div class="panel-shell"><div class="empty">Panel „${id}" nicht gefunden.</div></div>`
    return
  }

  // Re-trigger fade animation
  mount.style.animation = 'none'
  void mount.offsetWidth
  mount.style.animation = ''

  mount.innerHTML = `<div class="panel-shell"><div class="panel-head"><h2>${meta.title}</h2></div><div class="loading">Lädt…</div></div>`

  // modulePath außerhalb des try, damit der catch-Block ihn im Fehlerfall kennt.
  let modulePath = '(noch nicht ermittelt)'
  try {
    let mod
    if (cache.has(id)) {
      mod = cache.get(id)
      modulePath = '(aus Cache)'
    } else {
      // Cache-Bust pro Stunde — sonst hängen User in alter JS-Version fest nach Push.
      const v = new Date().toISOString().slice(0, 13)  // YYYY-MM-DDTHH
      // Top-Tabs werden als _tab-<key>.js geladen (Unterstrich-Prefix = Sub-Module-Loader).
      // Diese Loader importieren ihrerseits die existierenden Panel-Dateien.
      // VISIBLE_IDS sind Top-Tab-Keys → immer _tab-<key>.js
      modulePath = VISIBLE_IDS.has(id)
        ? `./panels/_tab-${id}.js?v=${v}`
        : `./panels/${id}.js?v=${v}`
      mod = await import(modulePath)
      cache.set(id, mod)
    }
    const panel = mod.default || mod
    if (!panel || typeof panel.mount !== 'function') {
      throw new Error('Panel-Modul exportiert kein mount()')
    }
    // Subtab (zweites Hash-Segment) + zusätzliche Query-Params an mount() weitergeben.
    // WICHTIG: subFromHash ist ein permissions.json-Key (z.B. 'admin-home',
    // 'users-list'). Das _tab-Modul versteht aber nur seine INTERNEN Keys
    // (z.B. 'now', 'users'). mapSubKey() übersetzt zentral, damit Deep-Links
    // wirklich auf dem gewünschten Subtab landen statt auf dem Default.
    // subRaw bleibt als Original erhalten (für Cmd-K/?u=-Params etc.).
    const mappedSub = mapSubKey(id, subFromHash)
    await panel.mount(mount, {
      role,
      access: meta.access,
      sub: mappedSub,
      subRaw: subFromHash,
      params: queryStr,
      permissions: PERMISSIONS
    })
  } catch (e) {
    // Voller Stack-Trace in die Console — User können das per Screenshot teilen.
    console.error('[crm] panel load error', { panelId: id, modulePath, error: e, stack: e?.stack })
    const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]))
    const errMsg = escapeHtml(e?.message || e)
    const errStack = escapeHtml(e?.stack || '')
    const safePath = escapeHtml(modulePath)
    const safeId = escapeHtml(id)
    mount.innerHTML = `
      <div class="panel-shell">
        <div class="panel-head"><h2>${escapeHtml(meta.title)}</h2></div>
        <div class="empty" style="color:#F87171; text-align:left; max-width:720px; margin:24px auto; padding:20px; border:1px solid #F87171; border-radius:8px; background:rgba(248,113,113,0.05)">
          <div style="font-weight:600; font-size:16px; margin-bottom:12px">Panel "${safeId}" konnte nicht geladen werden</div>
          <div style="margin-bottom:8px"><span style="color:#9CA3AF">Datei:</span> <code style="background:#1F2937; padding:2px 6px; border-radius:4px; color:#E5E7EB">${safePath}</code></div>
          <div style="margin-bottom:12px"><span style="color:#9CA3AF">Fehler:</span> <code style="background:#1F2937; padding:2px 6px; border-radius:4px; color:#E5E7EB">${errMsg}</code></div>
          ${errStack ? `<details style="margin-bottom:12px"><summary style="cursor:pointer; color:#9CA3AF; font-size:12px">Stack-Trace anzeigen</summary><pre style="background:#1F2937; color:#E5E7EB; padding:12px; border-radius:4px; font-size:11px; overflow-x:auto; white-space:pre-wrap; margin-top:8px">${errStack}</pre></details>` : ''}
          <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:16px">
            <button id="crm-err-retry" style="background:#F87171; color:#111827; border:none; padding:8px 16px; border-radius:6px; cursor:pointer; font-weight:600">Erneut versuchen</button>
            <button id="crm-err-console" style="background:transparent; color:#9CA3AF; border:1px solid #374151; padding:8px 16px; border-radius:6px; cursor:pointer">Für Devs: Console öffnen (F12 / Cmd+Opt+I)</button>
          </div>
          <div style="font-size:11px; color:#6B7280; margin-top:12px">Vollständiger Stack-Trace + Details liegen in der Browser-Console (<code>[crm] panel load error</code>) für Screenshots.</div>
        </div>
      </div>`
    const retryBtn = document.getElementById('crm-err-retry')
    if (retryBtn) retryBtn.addEventListener('click', () => {
      cache.delete(id)  // Cache leeren — sonst lädt Retry denselben kaputten Modul-Stand.
      loadPanel()
    })
    const consoleBtn = document.getElementById('crm-err-console')
    if (consoleBtn) consoleBtn.addEventListener('click', () => {
      console.error('[crm] DEV-INFO — Panel:', id, '| Datei:', modulePath, '| Fehler:', e)
      window.toast?.({
        type: 'info',
        title: 'Console öffnen',
        message: 'F12 (Windows/Linux) oder Cmd+Option+I (Mac). Suche dort nach "[crm] panel load error".',
        duration: 7000
      })
    })
  }
}

window.addEventListener('hashchange', loadPanel)
loadPanel()
