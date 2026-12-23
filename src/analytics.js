import { inject } from '@vercel/analytics'

/** Counts visits with Vercel Web Analytics: no cookies, and only on the published site. */
export function countVisit() {
  if (!import.meta.env.PROD) return
  const { VITE_VERCEL_OBSERVABILITY_BASEPATH: basePath, VITE_VERCEL_OBSERVABILITY_CLIENT_CONFIG: config } = import.meta.env
  inject(
    {
      basePath,
      // every challenge has its own address; count them together as one page
      beforeSend: (event) => ({ ...event, url: event.url.replace(/\?beat=\d+/, 'challenge') }),
    },
    config,
  )
}
