import { DAY_CHROME } from './chrome-tint'
import { WORDMARK_PATH, WORDMARK_VIEWBOX } from './wordmark'

const WORDMARK_SHARE = 0.5

const paint = (width: number, height: number): string => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return ''
  context.fillStyle = DAY_CHROME
  context.fillRect(0, 0, width, height)

  const [, , markWidth, markHeight] = WORDMARK_VIEWBOX.split(' ').map(Number)
  const scale = (Math.min(width, height) * WORDMARK_SHARE) / markWidth
  context.translate((width - markWidth * scale) / 2, (height - markHeight * scale) / 2)
  context.scale(scale, scale)
  context.fillStyle = 'hsl(0, 0%, 7.5%)'
  context.fill(new Path2D(WORDMARK_PATH))
  return canvas.toDataURL('image/png')
}

/**
 * iOS ignores the manifest's splash colours and opens on white unless the page
 * it was installed from linked an image of the exact screen size.
 */
export const launchScreenLinks = () => {
  const { width, height } = window.screen
  const ratio = window.devicePixelRatio
  const [short, long] = [Math.min(width, height), Math.max(width, height)]
  return (['portrait', 'landscape'] as const).map(orientation => {
    const [across, down] = orientation === 'portrait' ? [short, long] : [long, short]
    return {
      rel: 'apple-touch-startup-image',
      media: `(orientation: ${orientation})`,
      href: paint(across * ratio, down * ratio),
    }
  })
}
