// CRM-Testseite console-check: Start-Skript, am 23.12.2026 unveraendert aus hq-4b320813c307/console-check.html ausgelagert,
// weil die Schutzregel (Content-Security-Policy) keine eingebetteten Skripte erlaubt.
    // Alle Panels aus dem Verzeichnis (Stand 08.06.26):
    const PANELS = [
      // Top-Tabs (mounten Sub-Panels)
      '_tab-pulse','_tab-people','_tab-growth','_tab-content','_tab-system',
      // Sub-Panels einzeln (isolierter Test, eindeutige Fehlerzuordnung)
      'achievements-unlocks','active-polls','admin-home','app-settings',
      'audit-log','bug-reports-triage','client-build-versions','crash-rate',
      'dau-trend','episodes-per-day','insta-approval-queue','insta-post-type-scores',
      'invite-codes-usage','kpi-live-totals','leads-pipeline','listens-per-day',
      'new-signups-7d','newsletter-audience-sync','onboarding-funnel','open-bug-reports',
      'podcast-verification-queue','podcaster-engagement-7d','posts-per-day',
      'push-broadcast','recent-updates-feed','referral-leaderboard','referral-overview',
      'settings','storage-ops','tasks-inbox','team-management',
      'top-listened-podcasts','top-listeners','trending-hashtags','trending-podcasters',
      'user-type-split','users-by-country','users-list','verified-premium-flags',
      'vibe-distribution'
    ]

    const tbody     = document.querySelector('#results tbody')
    const hidden    = document.getElementById('hidden-area')
    const summary   = document.getElementById('summary')
    const runBtn    = document.getElementById('run')
    const copyBtn   = document.getElementById('copy')
    const eTotalEl  = document.getElementById('e-total')
    const wTotalEl  = document.getElementById('w-total')

    let lastReport = ''

    function fmtMsg(args) {
      return args.map(a => {
        if (a == null) return String(a)
        if (a instanceof Error) return a.stack || a.message
        if (typeof a === 'object') {
          try { return JSON.stringify(a) } catch { return String(a) }
        }
        return String(a)
      }).join(' ')
    }

    async function testPanel(id) {
      const errors   = []
      const warnings = []

      // console.error / console.warn abfangen
      const origErr  = console.error
      const origWarn = console.warn
      console.error = (...args) => { errors.push(fmtMsg(args));   origErr.apply(console, args) }
      console.warn  = (...args) => { warnings.push(fmtMsg(args)); origWarn.apply(console, args) }

      // uncaught + unhandledrejection sammeln
      const onErr = (e) => errors.push('[uncaught] ' + (e.message || String(e)))
      const onRej = (e) => errors.push('[unhandledrejection] ' + (e.reason && e.reason.message || String(e.reason)))
      window.addEventListener('error', onErr)
      window.addEventListener('unhandledrejection', onRej)

      let status  = 'ok'
      let loadErr = ''
      const container = document.createElement('div')
      hidden.innerHTML = ''
      hidden.appendChild(container)

      try {
        const mod = await import(`/hq-4b320813c307/panels/${id}.js?t=${Date.now()}`)
        if (mod.default && typeof mod.default.mount === 'function') {
          await mod.default.mount(container)
          // 1.5s warten, damit async fetches/render durchlaufen
          await new Promise(r => setTimeout(r, 1500))
        } else {
          status  = 'warn'
          loadErr = 'kein .default.mount Export'
        }
      } catch (e) {
        status  = 'err'
        loadErr = String(e.message || e).slice(0, 400)
        errors.push('[import/mount] ' + loadErr)
      }

      // restore
      console.error = origErr
      console.warn  = origWarn
      window.removeEventListener('error', onErr)
      window.removeEventListener('unhandledrejection', onRej)

      if (status === 'ok' && errors.length)   status = 'err'
      if (status === 'ok' && warnings.length) status = 'warn'

      return { id, status, errors, warnings, loadErr }
    }

    runBtn.addEventListener('click', async () => {
      runBtn.disabled = true
      copyBtn.disabled = true
      tbody.innerHTML = ''
      eTotalEl.textContent = '0'
      wTotalEl.textContent = '0'
      summary.textContent = 'Sweep läuft …'

      let okCount = 0, warnCount = 0, errCount = 0
      let totalErrors = 0, totalWarnings = 0
      const reportLines = ['# CRM Console-Check Report', '']

      for (let i = 0; i < PANELS.length; i++) {
        const id = PANELS[i]
        summary.textContent = `Sweep läuft … (${i + 1}/${PANELS.length}) ${id}`
        const res = await testPanel(id)

        totalErrors   += res.errors.length
        totalWarnings += res.warnings.length
        eTotalEl.textContent = String(totalErrors)
        wTotalEl.textContent = String(totalWarnings)

        if (res.status === 'ok')   okCount++
        if (res.status === 'warn') warnCount++
        if (res.status === 'err')  errCount++

        const errStr  = res.errors.slice(0, 5).join('\n').slice(0, 600)   || '—'
        const warnStr = res.warnings.slice(0, 5).join('\n').slice(0, 600) || '—'

        const tr = document.createElement('tr')
        tr.innerHTML = `
          <td><strong>${res.id}</strong></td>
          <td class="${res.status === 'ok' ? 'ok' : res.status === 'warn' ? 'warn' : 'err'}">${res.status.toUpperCase()}</td>
          <td><pre>${escapeHtml(errStr)}</pre></td>
          <td><pre>${escapeHtml(warnStr)}</pre></td>`
        tbody.appendChild(tr)

        reportLines.push(`## ${res.id}  [${res.status.toUpperCase()}]`)
        if (res.errors.length)   reportLines.push('Errors:',   ...res.errors.map(e => '  - ' + e))
        if (res.warnings.length) reportLines.push('Warnings:', ...res.warnings.map(w => '  - ' + w))
        if (!res.errors.length && !res.warnings.length) reportLines.push('(clean)')
        reportLines.push('')
      }

      hidden.innerHTML = ''
      summary.innerHTML = `<strong>${okCount} clean</strong> · <span class="warn">${warnCount} mit Warnings</span> · <span class="err">${errCount} mit Errors</span> &nbsp;|&nbsp; gesamt: ${totalErrors} Errors / ${totalWarnings} Warnings`

      reportLines.unshift(`Summary: ${okCount} ok / ${warnCount} warn / ${errCount} err — ${totalErrors} errors, ${totalWarnings} warnings`, '')
      lastReport = reportLines.join('\n')
      copyBtn.disabled = false
      runBtn.disabled  = false
    })

    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(lastReport)
        copyBtn.textContent = 'Kopiert'
        setTimeout(() => { copyBtn.textContent = 'Report kopieren' }, 1500)
      } catch (e) {
        alert('Clipboard blockiert: ' + e.message)
      }
    })

    function escapeHtml(s) {
      return String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]))
    }
  