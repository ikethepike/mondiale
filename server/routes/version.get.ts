import { forgeFlag } from '~~/lib/flags/forge'

const STYLES = `  .plate { border: 0.1rem solid var(--black); }
  .plate svg { display: block; width: 100%; height: auto; }
  figcaption {
    margin: 0.9rem 0 2.4rem; text-align: center; font-style: italic;
    font-size: 1.3rem; color: var(--dark-blue);
  }
  .head { display: flex; align-items: baseline; gap: 1.2rem; }
  .commit { font: bold 2.8rem/1.1 ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: 0.05em; }
  .chip {
    display: inline-flex; align-items: center; gap: 0.5rem;
    font-size: 1.3rem; border-radius: 999px; padding: 0.3rem 0.9rem;
    color: var(--dark-blue);
    background: hsla(170.5, 24.7%, 65.1%, 0.25);
    border: 0.1rem solid hsla(215.7, 76.4%, 21.6%, 0.15);
  }
  dl { margin-top: 2.2rem; }
  .row {
    display: flex; align-items: baseline; gap: 1rem; padding: 0.7rem 0;
    border-bottom: 0.1rem dotted hsla(215.7, 76.4%, 21.6%, 0.35);
  }
  .row:last-child { border-bottom: none; }
  dt { color: var(--dark-blue); font-size: 1.4rem; }
  .leader { flex: 1; }
  dd { font-size: 1.4rem; text-align: right; }
  .hint { margin-top: 2rem; font-size: 1.3rem; font-style: italic; color: var(--dark-blue); }
  .hint a { color: inherit; }
`

const humanUptime = (s: number) => {
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  return d > 0 ? `${d}d ${h}h ${m}m` : h > 0 ? `${h}h ${m}m` : `${m}m ${Math.floor(s % 60)}s`
}

export default defineEventHandler(event => {
  const info = getDeploymentInfo(event)
  const flag = forgeFlag(info.commit)
  const rows = [
    ['build', new Date(info.buildTime).toUTCString()],
    ['uptime', humanUptime(info.uptimeSeconds)],
    ['node', info.node],
    ['ensign', `${flag.family} · ${flag.colors.join(', ')}`],
  ]

  setHeader(event, 'content-type', 'text/html; charset=utf-8')
  return standalonePage({
    title: 'version',
    styles: STYLES,
    body: `  <figure>
    <div class="plate">${flag.svg}</div>
    <figcaption>Plate I — ensign of the current deployment</figcaption>
  </figure>
  <div class="pane">
    <div class="head">
      <span class="commit">${info.commit}</span><span class="chip">${info.status}</span>
    </div>
    <dl>${rows.map(([k, v]) => `<div class="row"><dt>${k}</dt><span class="leader"></span><dd>${v}</dd></div>`).join('')}</dl>
    <p class="hint">The ensign is drawn deterministically from the commit hash — every deploy flies its own colors. <a href="/health">health JSON</a></p>
  </div>
`,
  })
})
