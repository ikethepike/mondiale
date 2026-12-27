const STYLES = `
  h1 { font-size: 2.8rem; line-height: 1.15; margin-bottom: 1rem; }
  p { line-height: 1.5; }
  nav { display: grid; gap: 1.2rem; margin-top: 2.4rem; }
  .button {
    display: grid; place-items: center; height: 5rem; border-radius: 0.6rem;
    border: 0.1rem solid var(--black); background: none; color: var(--black);
    font: inherit; text-decoration: none; cursor: pointer;
  }
  .filled { background: var(--black); color: #fff; }
`

// The service worker keeps a copy and answers with it when the network cannot.
export default defineEventHandler(event => {
  setHeader(event, 'content-type', 'text/html; charset=utf-8')
  return standalonePage({
    title: 'Offline',
    styles: STYLES,
    body: `  <div class="pane">
    <h1>You're off the map</h1>
    <p>A game needs a connection, and there isn't one right now. This page picks up by itself the moment you're back.</p>
    <nav>
      <button class="button filled" onclick="location.reload()">Try again</button>
      <a class="button" href="/atlas">Explore the atlas</a>
    </nav>
  </div>
  <script>addEventListener('online', () => fetch('/health').then(() => location.reload(), () => {}))</script>
`,
  })
})
