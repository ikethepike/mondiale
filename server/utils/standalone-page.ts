import { SITE_NAME } from '~~/lib/site'
import { wordmarkSvg } from '~~/lib/wordmark'

interface StandalonePage {
  title: string
  styles?: string
  body: string
}

/**
 * A page with no app bundle behind it, so the cartographer tokens — sour-milk
 * paper, ink hairlines, Lusitana, pane treatment — are inlined from
 * assets/scss (rules/_palette, templates/_pane).
 */
export const standalonePage = ({ title, styles = '', body }: StandalonePage) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="theme-color" content="hsl(36, 100%, 98%)">
<title>${title} · ${SITE_NAME}</title>
<style>
  @font-face {
    font-family: 'Lusitana';
    src: url('/fonts/lusitana/Lusitana.woff2') format('woff2');
    font-weight: normal; font-display: swap;
  }
  @font-face {
    font-family: 'Lusitana';
    src: url('/fonts/lusitana/Lusitana-Bold.woff2') format('woff2');
    font-weight: bold; font-display: swap;
  }
  :root {
    --sour-milk: hsl(36, 100%, 98%);
    --dark-blue: hsla(215.7, 76.4%, 21.6%, 1);
    --soft-mint: hsl(170.5, 24.7%, 65.1%);
    --black: hsl(0, 0%, 7.5%);
  }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html { font-size: 62.5%; }
  body {
    min-height: 100vh; display: grid; place-items: center; padding: 3rem 2rem;
    background: var(--sour-milk); color: var(--black);
    font-family: 'Lusitana', Georgia, serif; font-size: 1.6rem;
  }
  main { width: min(46rem, 100%); }
  .wordmark {
    display: block; width: min(21rem, 58%); margin: 0 auto 2.2rem;
    opacity: 0.85; transition: opacity 150ms ease;
  }
  .wordmark svg { display: block; width: 100%; height: auto; }
  .wordmark:hover, .wordmark:focus-visible { opacity: 1; }
  .pane {
    background: var(--sour-milk);
    border: 0.1rem solid var(--black);
    border-top-right-radius: 1.9rem;
    border-bottom: 0.6rem solid var(--black);
    padding: 3rem;
  }
${styles}</style>
</head>
<body>
<main>
  <a class="wordmark" href="/" aria-label="Mondiale — back to the landing page">${wordmarkSvg('var(--black)')}</a>
${body}</main>
</body>
</html>`
