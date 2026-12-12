export interface RevealOptions {
  delay?: number
  y?: number
  threshold?: number
}

export function reveal(node: HTMLElement, options: RevealOptions = {}) {
  const { delay = 0, y = 24, threshold = 0.08 } = options

  const reduced =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  if (reduced || typeof IntersectionObserver === 'undefined') {
    return {}
  }

  node.style.setProperty('--reveal-delay', `${delay}ms`)
  node.style.setProperty('--reveal-y', `${y}px`)
  node.classList.add('reveal-ready')

  const show = () => {
    node.classList.add('reveal-in')
  }

  const rect = node.getBoundingClientRect()
  if (rect.top < window.innerHeight * 0.96) {
    requestAnimationFrame(show)
    return {}
  }

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          show()
          observer.unobserve(node)
        }
      }
    },
    { threshold: 0.02, rootMargin: '0px 0px 100px 0px' },
  )

  observer.observe(node)

  return {
    destroy() {
      observer.disconnect()
    },
  }
}
