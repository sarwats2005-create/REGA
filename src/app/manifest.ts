import type { MetadataRoute } from 'next';

// Makes Rêga Bus installable: full screen, own icon, opens on the right home screen.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Rêga Bus',
    short_name: 'Rêga Bus',
    description: 'Live school bus tracking for parents, drivers and schools.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#0250b0',
    theme_color: '#0250b0',
    lang: 'ckb',
    dir: 'auto',
    categories: ['education', 'navigation', 'travel'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
