// CSP-sichere Ersatz-Handler fuer das CRM (23.12.2026, Security-Audit: Schutzregel fuers CRM).
//
// Die CRM-Seiten (index.html, user-detail.html) laufen mit einer Content-Security-Policy, die
// eingebettete Skripte verbietet. Ereignis-Attribute im HTML (onclick="...", onerror="...")
// fuehrt der Browser deshalb NICHT mehr aus, auch nicht in Vorlagen, die per innerHTML gesetzt
// werden. Stattdessen data-Attribute verwenden, die hier zentral bedient werden:
//
//   <img data-img-fallback="hide">                Bild ausblenden, wenn es nicht laedt
//   <img data-img-fallback="hide-next:flex">      Bild ausblenden, naechstes Element zeigen (display: flex)
//   <img data-img-fallback="hide-show:ID:grid">   Bild ausblenden, Element mit dieser ID zeigen (display: grid)
//   <img data-img-fallback="blank">               Bild bleibt als graue Flaeche ohne Quelle stehen
//   <button data-crm-action="reload">             Seite neu laden
//
// Jedes Panel, das eines dieser Attribute benutzt, importiert diese Datei selbst. Dadurch geht
// es auf jeder Seite, die das Panel laedt. Mehrfaches Laden ist unschaedlich (Merker am window).
if (!window.__crmCspEvents) {
  window.__crmCspEvents = true

  // Fehler beim Laden von Bildern steigen nicht auf, lassen sich aber in der Capture-Phase abfangen.
  document.addEventListener('error', (e) => {
    const img = e.target
    if (!img || img.tagName !== 'IMG' || !img.dataset) return
    const spec = img.dataset.imgFallback
    if (!spec) return
    const [mode, a, b] = spec.split(':')
    if (mode === 'blank') {
      img.style.background = 'rgba(255,255,255,0.08)'
      img.removeAttribute('src')
      return
    }
    img.style.display = 'none'
    if (mode === 'hide-next' && img.nextElementSibling) {
      img.nextElementSibling.style.display = a || 'block'
    } else if (mode === 'hide-show' && a) {
      const other = document.getElementById(a)
      if (other) other.style.display = b || 'block'
    }
  }, true)

  document.addEventListener('click', (e) => {
    const el = e.target && e.target.closest ? e.target.closest('[data-crm-action]') : null
    if (!el) return
    if (el.dataset.crmAction === 'reload') location.reload()
  })
}
