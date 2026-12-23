// Start-Skript von user-detail.html, seit 23.12.2026 in eigener Datei (vorher im HTML eingebettet).
// Grund: Schutzregel (CSP) der Seite verbietet eingebettete Skripte. Inhalt unveraendert.
import { sb } from '/lib/supabase.js?v=20260608k'
import { toast, confirmDialog, fmtDateTime, fmtRelativeTime, htmlEscape } from '/lib/ui.js?v=20260608k'
import {
  verifyUser, unverifyUser, banUser, unbanUser,
  grantPremium, revokePremium, setUserRole,
  sendTestPush, assignInviteCodes
} from '/lib/panel-actions.js?v=20260608k'

// ---- Auth-Guard (Admin-Only) ----
const root = document.getElementById('ud-root')
try {
  const { data: { session } } = await sb.auth.getSession()
  if (!session) {
    location.replace('/login/?next=/hq-4b320813c307/user-detail.html' + location.hash)
    throw new Error('no session')
  }
  const { data: profile } = await sb.from('users').select('is_app_admin').eq('id', session.user.id).maybeSingle()
  if (!profile?.is_app_admin) {
    location.replace('/app/')
    throw new Error('not admin')
  }
} catch (e) {
  root.innerHTML = `<div class="empty" style="color:#F87171">Auth-Fehler: ${htmlEscape(e?.message || String(e))}<br><br><a href="/login/">Anmelden</a></div>`
  throw e
}

document.getElementById('back-btn').addEventListener('click', () => {
  if (history.length > 1) history.back()
  else location.href = '/hq-4b320813c307/#people/users'
})
document.getElementById('open-crm').addEventListener('click', () => { location.href = '/hq-4b320813c307/' })

// ---- Hash-Routing: #user/<uuid>[/<tab>] ----
function parseHash() {
  // URL-Format: #user/<uuid>/<tab>   (tab optional)
  const raw = (location.hash || '').replace(/^#/, '').trim()
  const seg = raw.split('/').filter(Boolean)
  // Wenn erstes Segment 'user' ist, war es das (legacy), sonst uuid direkt
  let uuid = '', tab = ''
  if (seg[0] === 'user') {
    uuid = seg[1] || ''
    tab = seg[2] || ''
  } else {
    uuid = seg[0] || ''
    tab = seg[1] || ''
  }
  return { uuid, tab: tab || 'profile' }
}

const TABS = [
  { id: 'profile',   label: 'Profil',     icon: '👤' },
  { id: 'timeline',  label: 'Timeline',   icon: '🕒' },
  { id: 'posts',     label: 'Posts',      icon: '📝' },
  { id: 'listening', label: 'Hören',      icon: '🎧' },
  { id: 'notes',     label: 'Notizen',    icon: '📌' },
  { id: 'lifecycle', label: 'Lifecycle',  icon: '📈' },
  { id: 'actions',   label: 'Aktionen',   icon: '⚙️' }
]

let _state = { user: null, uuid: null, tab: 'profile' }

async function loadUser(uuid) {
  // Versuche zuerst die neue zusammengefasste RPC, sonst Fallback auf admin_get_user_full.
  let data = null
  try {
    const res = await sb.rpc('admin_user_full', { p_user_id: uuid })
    if (!res.error && res.data) data = Array.isArray(res.data) ? res.data[0] : res.data
  } catch (_) {}
  if (!data) {
    const res = await sb.rpc('admin_get_user_full', { p_user_id: uuid })
    if (res.error) throw res.error
    data = Array.isArray(res.data) ? res.data[0] : res.data
  }
  if (!data) {
    // Letzter Versuch: über admin_users_list_filtered suchen
    const r = await sb.rpc('admin_users_list_filtered', { p_limit: 1, p_offset: 0, p_search: uuid })
    if (!r.error) data = (r.data || [])[0] || null
  }
  return data
}

function renderShell() {
  const u = _state.user
  if (!u) { root.innerHTML = `<div class="empty"><div class="ico">😕</div>Nutzer nicht gefunden.</div>`; return }
  const name = u.full_name || u.display_name || u.username || 'Unbenannt'
  const initial = (name[0] || '?').toUpperCase()
  const avatar = u.avatar_url
    ? `<img src="${htmlEscape(u.avatar_url)}" class="ud-avatar" alt="" />`
    : `<div class="ud-avatar">${htmlEscape(initial)}</div>`

  const badges = []
  if (u.is_verified) badges.push(`<span class="ud-badge badge-verified">✓ Verifiziert</span>`)
  if (u.is_app_admin) badges.push(`<span class="ud-badge badge-admin">Admin</span>`)
  if (u.type === 'podcaster' || u.type === 'both') badges.push(`<span class="ud-badge badge-podcaster">Podcaster</span>`)
  if (u.is_premium) badges.push(`<span class="ud-badge badge-premium">★ Premium</span>`)
  if (u.is_banned) badges.push(`<span class="ud-badge badge-banned">Gebannt</span>`)
  if (!badges.length) badges.push(`<span class="ud-badge badge-muted">Standard</span>`)

  root.innerHTML = `
    <div class="ud-header">
      ${avatar}
      <div class="ud-meta">
        <h1 class="ud-name">${htmlEscape(name)}</h1>
        <div class="ud-handle">@${htmlEscape(u.username || '—')}</div>
        <div class="ud-email">${htmlEscape(u.email || '—')}</div>
        <div class="ud-badges">${badges.join('')}</div>
        <div class="ud-uid">${htmlEscape(u.id)}</div>
      </div>
    </div>

    <div class="ud-tabs" role="tablist">
      ${TABS.map(t => `<button class="ud-tab ${t.id === _state.tab ? 'active' : ''}" data-tab="${t.id}" role="tab"><span style="margin-right:6px">${t.icon}</span>${t.label}</button>`).join('')}
    </div>

    <div class="ud-pane" id="ud-pane">
      <div class="loading">Lädt…</div>
    </div>
  `

  root.querySelectorAll('.ud-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      const t = btn.dataset.tab
      const target = `#${_state.uuid}/${t}`
      if (location.hash !== target) {
        history.pushState(null, '', target)
      }
      _state.tab = t
      root.querySelectorAll('.ud-tab').forEach(x => x.classList.toggle('active', x.dataset.tab === t))
      renderTab()
    })
  })

  renderTab()
}

function _kv(k, v, mono = false) {
  return `<div class="kv"><div class="k">${htmlEscape(k)}</div><div class="v ${mono ? 'mono' : ''}">${v == null || v === '' ? '<span style="color:var(--text-dim)">—</span>' : htmlEscape(String(v))}</div></div>`
}

function _fmtDate(d) { return d ? fmtDateTime(d) : '' }

async function renderTab() {
  const pane = document.getElementById('ud-pane')
  if (!pane) return
  const u = _state.user
  pane.innerHTML = `<div class="loading">Lädt…</div>`
  try {
    switch (_state.tab) {
      case 'profile':   return paneProfile(pane, u)
      case 'timeline':  return paneTimeline(pane, u)
      case 'posts':     return panePosts(pane, u)
      case 'listening': return paneListening(pane, u)
      case 'notes':     return paneNotes(pane, u)
      case 'lifecycle': return paneLifecycle(pane, u)
      case 'actions':   return paneActions(pane, u)
      default: pane.innerHTML = `<div class="empty">Unbekannter Tab.</div>`
    }
  } catch (e) {
    console.error('[user-detail] tab render failed', _state.tab, e)
    pane.innerHTML = `<div class="empty" style="color:#F87171">Fehler: ${htmlEscape(e?.message || String(e))}</div>`
  }
}

function paneProfile(pane, u) {
  pane.innerHTML = `
    <h3>Identität</h3>
    <div class="kv-grid">
      ${_kv('User-ID', u.id, true)}
      ${_kv('Username', u.username)}
      ${_kv('Voller Name', u.full_name || u.display_name)}
      ${_kv('E-Mail', u.email)}
      ${_kv('Typ', u.type)}
      ${_kv('Rolle', u.role || (u.is_app_admin ? 'admin' : 'user'))}
      ${_kv('Land', u.country)}
      ${_kv('Sprache', u.language)}
    </div>
    <h3>Status</h3>
    <div class="kv-grid">
      ${_kv('Verifiziert', u.is_verified ? 'Ja' : 'Nein')}
      ${_kv('Premium', u.is_premium ? (u.premium_until ? `bis ${_fmtDate(u.premium_until)}` : 'Ja') : 'Nein')}
      ${_kv('Gebannt', u.is_banned ? (u.ban_reason || 'Ja') : 'Nein')}
      ${_kv('App-Admin', u.is_app_admin ? 'Ja' : 'Nein')}
    </div>
    <h3>Datum</h3>
    <div class="kv-grid">
      ${_kv('Registriert', _fmtDate(u.created_at))}
      ${_kv('Zuletzt aktiv', _fmtDate(u.last_seen_at))}
      ${_kv('Letztes App-Open', _fmtDate(u.last_app_open_at))}
      ${_kv('Client-Build', u.client_build_version)}
    </div>
    <h3>Zahlen</h3>
    <div class="kv-grid">
      ${_kv('Follower', u.follower_count ?? 0)}
      ${_kv('Folgt', u.following_count ?? 0)}
      ${_kv('Posts', u.post_count ?? 0)}
      ${_kv('Episoden gehört', u.episodes_listened ?? 0)}
      ${_kv('Invite-Codes übrig', u.invite_codes_left ?? 0)}
    </div>
  `
}

async function paneTimeline(pane, u) {
  // Versuche RPC; sonst aus updates / app_opens / notifications zusammenbauen
  let items = []
  try {
    const r = await sb.rpc('admin_user_timeline', { p_user_id: u.id, p_limit: 100 })
    if (!r.error && Array.isArray(r.data)) items = r.data
  } catch (_) {}
  if (!items.length) {
    // Fallback: events aus updates + app_opens
    try {
      const [{ data: posts }, { data: opens }] = await Promise.all([
        sb.from('updates').select('id, created_at, content').eq('user_id', u.id).order('created_at', { ascending: false }).limit(30),
        sb.from('app_opens').select('opened_at').eq('user_id', u.id).order('opened_at', { ascending: false }).limit(30)
      ])
      ;(posts || []).forEach(p => items.push({ ts: p.created_at, type: 'post', title: (p.content || '').slice(0, 100) }))
      ;(opens || []).forEach(o => items.push({ ts: o.opened_at, type: 'open', title: 'App geöffnet' }))
      items.sort((a, b) => new Date(b.ts) - new Date(a.ts))
    } catch (_) {}
  }
  if (!items.length) {
    pane.innerHTML = `<div class="empty"><div class="ico">📭</div>Keine Aktivität gefunden.</div>`
    return
  }
  pane.innerHTML = `
    <h3>Aktivität · letzte ${items.length}</h3>
    <div class="ud-list">
      ${items.map(i => `
        <div class="ud-item">
          <div>${htmlEscape(i.title || i.type || '—')}</div>
          <div class="meta">${htmlEscape(i.type || '')} · ${htmlEscape(_fmtDate(i.ts || i.created_at))}</div>
        </div>
      `).join('')}
    </div>
  `
}

async function panePosts(pane, u) {
  let posts = []
  try {
    const r = await sb.from('updates').select('id, created_at, content, like_count, comment_count').eq('user_id', u.id).order('created_at', { ascending: false }).limit(50)
    if (!r.error) posts = r.data || []
  } catch (_) {}
  if (!posts.length) {
    pane.innerHTML = `<div class="empty"><div class="ico">📝</div>Keine Posts.</div>`
    return
  }
  pane.innerHTML = `
    <h3>Letzte ${posts.length} Posts</h3>
    <div class="ud-list">
      ${posts.map(p => `
        <div class="ud-item">
          <div>${htmlEscape((p.content || '').slice(0, 220) || '(leer)')}</div>
          <div class="meta">${htmlEscape(_fmtDate(p.created_at))} · ♥ ${p.like_count ?? 0} · 💬 ${p.comment_count ?? 0}</div>
        </div>
      `).join('')}
    </div>
  `
}

async function paneListening(pane, u) {
  let rows = []
  try {
    const r = await sb.from('listening_activity').select('podcast_title, episode_title, listened_ms, last_listened_at').eq('user_id', u.id).order('last_listened_at', { ascending: false }).limit(50)
    if (!r.error) rows = r.data || []
  } catch (_) {}
  if (!rows.length) {
    pane.innerHTML = `<div class="empty"><div class="ico">🎧</div>Keine Hör-Aktivität.</div>`
    return
  }
  const totalMin = Math.round(rows.reduce((s, r) => s + (r.listened_ms || 0), 0) / 60000)
  pane.innerHTML = `
    <h3>Hör-Aktivität · ${rows.length} Einträge · ~${totalMin} min</h3>
    <div class="ud-list">
      ${rows.map(r => `
        <div class="ud-item">
          <div><strong>${htmlEscape(r.podcast_title || '—')}</strong>${r.episode_title ? ' · ' + htmlEscape(r.episode_title) : ''}</div>
          <div class="meta">${htmlEscape(_fmtDate(r.last_listened_at))} · ${Math.round((r.listened_ms || 0) / 60000)} min</div>
        </div>
      `).join('')}
    </div>
  `
}

async function paneNotes(pane, u) {
  pane.innerHTML = `
    <div class="note-add">
      <textarea id="note-text" placeholder="Interne Notiz hinzufügen…" maxlength="500"></textarea>
      <div class="row">
        <label><input type="checkbox" id="note-pinned" /> 📌 Anpinnen</label>
        <button class="btn btn-primary" id="note-save">Speichern</button>
      </div>
    </div>
    <h3>Notizen</h3>
    <div id="notes-list"><div class="loading">Lädt…</div></div>
  `
  async function reload() {
    const list = pane.querySelector('#notes-list')
    try {
      const r = await sb.rpc('admin_user_notes_list', { p_user_id: u.id })
      if (r.error) throw r.error
      const notes = (r.data || []).slice().sort((a, b) => {
        if (!!b.is_pinned !== !!a.is_pinned) return b.is_pinned ? 1 : -1
        return new Date(b.created_at) - new Date(a.created_at)
      })
      if (!notes.length) { list.innerHTML = `<div class="empty">Noch keine Notizen.</div>`; return }
      list.innerHTML = `<div class="ud-list">${notes.map(n => `
        <div class="ud-item note-item ${n.is_pinned ? 'pinned' : ''}">
          <div style="white-space:pre-wrap">${n.is_pinned ? '📌 ' : ''}${htmlEscape(n.body || '')}</div>
          <div class="meta">${htmlEscape(n.admin_full_name || n.admin_username || 'Admin')} · ${htmlEscape(fmtRelativeTime(n.created_at))}</div>
        </div>
      `).join('')}</div>`
    } catch (e) {
      list.innerHTML = `<div class="empty" style="color:#F87171">Konnte Notizen nicht laden: ${htmlEscape(e?.message || '')}</div>`
    }
  }
  reload()
  pane.querySelector('#note-save')?.addEventListener('click', async () => {
    const text = pane.querySelector('#note-text').value.trim()
    const pinned = pane.querySelector('#note-pinned').checked
    if (!text) { toast('Bitte Text eingeben.', 'error'); return }
    try {
      const r = await sb.rpc('admin_user_note_add', { p_user_id: u.id, p_body: text, p_is_pinned: pinned })
      if (r.error) throw r.error
      pane.querySelector('#note-text').value = ''
      pane.querySelector('#note-pinned').checked = false
      toast('Notiz gespeichert.', 'success')
      reload()
    } catch (e) {
      toast(e?.message || 'Speichern fehlgeschlagen', 'error')
    }
  })
}

async function paneLifecycle(pane, u) {
  // Heuristisches Lifecycle-Bild: Registrierung, erstes Login, erste Aktion, last_seen, premium-Phase, bans.
  const events = []
  if (u.created_at) events.push({ k: 'Registriert', v: _fmtDate(u.created_at) })
  if (u.last_seen_at) events.push({ k: 'Zuletzt aktiv', v: _fmtDate(u.last_seen_at) })
  if (u.is_premium) events.push({ k: 'Premium', v: u.premium_until ? `aktiv bis ${_fmtDate(u.premium_until)}` : 'aktiv' })
  if (u.is_banned) events.push({ k: 'Gebannt', v: u.ban_reason || 'Ja' })
  if (u.is_verified) events.push({ k: 'Verifiziert', v: 'Ja' })

  // Tage seit Registrierung
  let daysActive = null
  if (u.created_at) {
    daysActive = Math.floor((Date.now() - new Date(u.created_at).getTime()) / 86400000)
  }
  pane.innerHTML = `
    <h3>Lifecycle</h3>
    <div class="kv-grid">
      ${events.map(e => _kv(e.k, e.v)).join('')}
      ${daysActive != null ? _kv('Tage seit Registrierung', daysActive) : ''}
    </div>
    <h3>Engagement-Hinweise</h3>
    <div class="kv-grid">
      ${_kv('Posts', u.post_count ?? 0)}
      ${_kv('Episoden gehört', u.episodes_listened ?? 0)}
      ${_kv('Follower', u.follower_count ?? 0)}
      ${_kv('Folgt', u.following_count ?? 0)}
    </div>
  `
}

function paneActions(pane, u) {
  const uid = u.id
  pane.innerHTML = `
    <h3>Status</h3>
    <div class="actions-row">
      <button class="btn btn-success" data-a="verify">✓ Verifizieren</button>
      <button class="btn btn-warn" data-a="unverify">Verifizierung entziehen</button>
      <button class="btn btn-primary" data-a="grant-premium">★ Premium gewähren</button>
      <button class="btn" data-a="revoke-premium">Premium entziehen</button>
    </div>
    <h3>Moderation</h3>
    <div class="actions-row">
      <button class="btn btn-danger" data-a="ban">🚫 Bannen</button>
      <button class="btn" data-a="unban">Entbannen</button>
      <button class="btn" data-a="set-role">Rolle setzen</button>
    </div>
    <h3>Kommunikation</h3>
    <div class="actions-row">
      <button class="btn" data-a="test-push">🔔 Test-Push</button>
      <button class="btn" data-a="invite-codes">Invite-Codes vergeben</button>
      <button class="btn" data-a="impersonate">👁 Als User ansehen</button>
    </div>
  `
  pane.querySelectorAll('button[data-a]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const a = btn.dataset.a
      btn.disabled = true
      try {
        switch (a) {
          case 'verify':         await verifyUser(uid); break
          case 'unverify':       await unverifyUser(uid); break
          case 'grant-premium':  await grantPremium(uid); break
          case 'revoke-premium': await revokePremium(uid); break
          case 'ban':            await banUser(uid); break
          case 'unban':          await unbanUser(uid); break
          case 'set-role':       await setUserRole(uid); break
          case 'test-push':      await sendTestPush(uid); break
          case 'invite-codes':   await assignInviteCodes(uid); break
          case 'impersonate': {
            const pa = await import('/lib/panel-actions.js?v=20260608k')
            await pa.impersonateUser(uid)
            return
          }
        }
        // User-Daten neu laden (Status könnte sich geändert haben)
        _state.user = await loadUser(uid)
        renderShell()
      } catch (e) {
        // Toast wird in panel-actions geworfen
      } finally {
        btn.disabled = false
      }
    })
  })
}

async function bootstrap() {
  const { uuid, tab } = parseHash()
  if (!uuid || !/^[0-9a-f-]{16,}$/i.test(uuid)) {
    root.innerHTML = `<div class="empty"><div class="ico">❓</div>Keine User-ID im URL-Hash.<br><br><a href="/hq-4b320813c307/#people/users">Zur Nutzer-Liste</a></div>`
    return
  }
  _state.uuid = uuid
  _state.tab = tab
  try {
    _state.user = await loadUser(uuid)
  } catch (e) {
    root.innerHTML = `<div class="empty" style="color:#F87171">Fehler beim Laden: ${htmlEscape(e?.message || '')}</div>`
    return
  }
  if (!_state.user) {
    root.innerHTML = `<div class="empty"><div class="ico">😕</div>Nutzer nicht gefunden.<br><br><a href="/hq-4b320813c307/#people/users">Zur Nutzer-Liste</a></div>`
    return
  }
  renderShell()
}

window.addEventListener('hashchange', () => {
  const { uuid, tab } = parseHash()
  if (uuid !== _state.uuid) {
    bootstrap()
  } else if (tab !== _state.tab) {
    _state.tab = tab
    document.querySelectorAll('.ud-tab').forEach(x => x.classList.toggle('active', x.dataset.tab === tab))
    renderTab()
  }
})

bootstrap()
