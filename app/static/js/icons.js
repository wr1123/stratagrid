// Logos vectoriales oficiales (viewBox 0..24) por tecnología
export const GLYPHS = {
  // Contenedores y genéricos
  stage: '<rect x="3" y="4" width="18" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="4 2"/>',
  network: '<rect x="3" y="4" width="18" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 9h18" stroke="currentColor" stroke-width="1.8"/>',
  note: '<path d="M5 4h10l4 4v12H5V4z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 12h8M8 16h5" stroke="currentColor" stroke-width="1.8"/>',

  // Medallion & Data Engineering
  bronze: '<polygon points="12,2.5 20.5,7.5 20.5,16.5 12,21.5 3.5,16.5 3.5,7.5" fill="none" stroke="currentColor" stroke-width="2"/><text x="12" y="15.5" text-anchor="middle" font-size="9" font-weight="800" fill="currentColor">B</text>',
  silver: '<polygon points="12,2.5 20.5,7.5 20.5,16.5 12,21.5 3.5,16.5 3.5,7.5" fill="none" stroke="currentColor" stroke-width="2"/><text x="12" y="15.5" text-anchor="middle" font-size="9" font-weight="800" fill="currentColor">S</text>',
  gold: '<polygon points="12,2.5 20.5,7.5 20.5,16.5 12,21.5 3.5,16.5 3.5,7.5" fill="none" stroke="currentColor" stroke-width="2"/><text x="12" y="15.5" text-anchor="middle" font-size="9" font-weight="800" fill="currentColor">G</text>',
  s3: '<path d="M12 2.5L4 6.5v11l8 4 8-4v-11l-8-4zm0 2.2l5.6 2.8L12 10.3 6.4 7.5 12 4.7zM6 9.6l5 2.5v6.7l-5-2.5V9.6zm12 6.7l-5 2.5v-6.7l5-2.5v6.7z" fill="currentColor"/>',
  duckdb: '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1.6 5.4a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6zm6.4 4.8c0 1.2-1 2.1-2.2 2.1H12v-3.5h2.6c1.2 0 2.2.6 2.2 1.4z" fill="currentColor"/>',
  pyspark: '<path d="M4 6h4.2c2.2 0 3.6 1.3 3.6 3.3 0 2-1.4 3.3-3.6 3.3H6.4v4.9H4V6zm2.4 2v2.7h1.6c1 0 1.6-.5 1.6-1.35C9.6 8.5 9 8 8 8H6.4zm6.4 3.3h2.3l1.4 4.1 1.4-4.1h2.2l-2.6 6.8c-.6 1.6-1.4 2.2-3 2.2h-1v-1.8h.7c.7 0 1.1-.3 1.3-.9l.2-.5-2.9-5.7zM19.2 2l.7 2.1 2.1.7-2.1.7-.7 2.1-.7-2.1-2.1-.7 2.1-.7.7-2.1z" fill="currentColor"/>',
  spark: '<path d="M9.4 4.5L3.5 19.5h3.1l1.3-3.4h5.6l1.3 3.4H18L12.1 4.5H9.4zm1.3 3.6l1.9 5.2H8.8l1.9-5.2zM18.8 2.2l.8 2.4 2.4.8-2.4.8-.8 2.4-.8-2.4-2.4-.8 2.4-.8.8-2.4z" fill="currentColor"/>',
  dbt: '<path d="M16.6 3.5l3.9 3.9-3.9 3.9-2.1-2.1 1.8-1.8-1.8-1.8 2.1-2.1zM7.4 20.5l-3.9-3.9 3.9-3.9 2.1 2.1-1.8 1.8 1.8 1.8-2.1 2.1zm1.8-9.2L12.7 7.8l3.5 3.5-3.5 3.5-3.5-3.5z" fill="currentColor"/>',
  dagster: '<path d="M5.5 4.5A2.5 2.5 0 1 0 5.5 9.5 2.5 2.5 0 0 0 5.5 4.5zm13 0A2.5 2.5 0 1 0 18.5 9.5 2.5 2.5 0 0 0 18.5 4.5zM12 15a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM7.8 7h8.4M6.6 9.2l4.3 6.3M17.4 9.2l-4.3 6.3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  airflow: '<path d="M12 12c0-4.4 3.1-8 7.5-8.5-.5 4.4-4.1 8.5-7.5 8.5zm0 0c4.4 0 8 3.1 8.5 7.5-4.4-.5-8.5-4.1-8.5-7.5zm0 0c0 4.4-3.1 8-7.5 8.5.5-4.4 4.1-8.5 7.5-8.5zm0 0c-4.4 0-8-3.1-8.5-7.5 4.4.5 8.5 4.1 8.5 7.5z" fill="currentColor"/>',
  kafka: '<path d="M12 3a2.2 2.2 0 1 0 0 4.4A2.2 2.2 0 0 0 12 3zm0 6.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zm0 7.1a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4zM18.2 6.3a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4zm0 7a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4zM12 7.4v2.1m0 5v2.1m2.2-6l2.3-1.4m-2.3 4.2l2.3 1.4" fill="none" stroke="currentColor" stroke-width="1.8"/>',

  // Cloud & Infraestructura (logos oficiales)
  aws: '<path d="M7.5 11.4c0 .4.1.8.2 1.1.1.3.3.6.4.8.1.1.1.2.1.3 0 .1-.1.2-.2.3l-.7.5c-.1.1-.2.1-.3.1-.1 0-.2-.1-.3-.2-.2-.2-.3-.4-.4-.6-.1-.2-.2-.5-.4-.8-.9 1.1-2 1.6-3.4 1.6-1 0-1.8-.3-2.3-.8-.6-.6-.9-1.3-.9-2.2 0-1 .4-1.8 1.1-2.4.7-.6 1.7-.9 2.9-.9.4 0 .8 0 1.3.1.4.1.9.2 1.4.3v-.9c0-.9-.2-1.5-.6-1.9-.4-.4-1-.6-1.9-.6-.4 0-.9.1-1.3.2-.5.1-.9.3-1.3.5-.2.1-.3.1-.4.1-.1 0-.2-.1-.2-.3v-.5c0-.2 0-.3.1-.4.1-.1.2-.2.4-.3.4-.2.9-.4 1.5-.5.6-.1 1.2-.2 1.9-.2 1.4 0 2.5.3 3.2 1 .7.7 1 1.7 1 3v3.9zm-3.6 1.5c.4 0 .8-.1 1.2-.2.4-.2.8-.4 1.1-.8.2-.2.3-.5.4-.8.1-.3.1-.7.1-1.1v-.5c-.4-.1-.7-.2-1.1-.2-.4-.1-.8-.1-1.1-.1-.8 0-1.4.2-1.8.5-.4.3-.6.8-.6 1.4 0 .6.1 1 .4 1.3.3.4.8.5 1.4.5zm14.3 4.4c-2.6 1.9-6.3 2.9-9.5 2.9-4.5 0-8.6-1.7-11.7-4.4-.2-.2 0-.5.3-.3 3.3 1.9 7.4 3.1 11.7 3.1 2.9 0 6.1-.6 9-1.8.4-.2.8.3.2.5zm1.1-1.2c-.3-.4-2.2-.2-3-.1-.3 0-.3-.2-.1-.4 1.5-1 3.9-.7 4.2-.4.3.4-.1 2.8-1.5 4-.2.2-.4.1-.3-.1.3-.8 1-2.6.7-3z" fill="currentColor" transform="translate(1.5 1) scale(0.92)"/>',
  gcp: '<path d="M15.2 9.4l2.7-2.7.2-.9A8.5 8.5 0 0 0 4.3 9.7c.3-.1.9 0 .9 0l4.3-.7s.2-.4.4-.3a4.3 4.3 0 0 1 5.3.7zm4.6 1.3a8.5 8.5 0 0 0-1.7-4.9l-3 3a4.3 4.3 0 0 1 .5 5.6h.5a3 3 0 0 1 0 6H12v3.8h4.1a6.8 6.8 0 0 0 3.7-13.5zM7.9 20.4H12v-3.8H7.9a3 3 0 0 1-1.2-5.7L3.7 8a6.8 6.8 0 0 0 4.2 12.4z" fill="currentColor"/>',
  azure: '<path d="M13.2 3L6.6 15.2l-4.1.6L13.2 3zm1.1 1.6l-3.4 9.5 6.4 4.1-11.3 2.8h15.5L14.3 4.6z" fill="currentColor"/>',
  proxmox: '<path d="M4.2 5.2L10.4 12l-6.2 6.8 2.2 2 6.2-6.8 6.2 6.8 2.2-2L14.8 12l6.2-6.8-2.2-2-6.2 6.8-6.2-6.8-2.2 2z" fill="currentColor"/>',
  docker: '<path d="M13.9 10.2h2.3V8h-2.3v2.2zm-2.8 0h2.3V8h-2.3v2.2zm-2.8 0h2.3V8H8.3v2.2zm-2.8 0h2.3V8H5.5v2.2zm2.8-2.8h2.3V5.2H8.3v2.2zm2.8 0h2.3V5.2h-2.3v2.2zm0-2.8h2.3V2.4h-2.3v2.2zm10.4 6.2c-.5-.3-1.6-.4-2.5-.2-.1-.9-.6-1.7-1.5-2.3l-.5-.3-.3.5c-.4.6-.5 1.6-.2 2.4-.3.2-.9.4-1.7.4H2.3c-.2 1.2-.2 6.2 4.7 8.4 2.1.9 4.7 1.1 7.2.5 3.3-.8 5.9-3.1 7.1-6.5.8 0 2.5.1 3.4-1.5.1-.1.2-.4.3-.5l-.5-.3z" fill="currentColor" transform="scale(0.92) translate(0.5 1.5)"/>',
  k8s: '<path d="M12 2l8.5 4.1 2.1 9.2-5.9 7.4H7.3L1.4 15.3 3.5 6.1 12 2zm0 3.3l-1 .4v2.6a3.8 3.8 0 0 0-1.6.9L7.1 7.9l-.6.9 2.3 1.3c-.2.5-.3 1-.3 1.6H5.8v1.1h2.7c.1.6.3 1.1.6 1.5l-2.1 1.6.7.8 2.1-1.6c.4.3 1 .6 1.6.7v2.6h1.2v-2.6c.6-.1 1.1-.4 1.6-.7l2.1 1.6.7-.8-2.1-1.6c.3-.4.5-1 .6-1.5h2.7v-1.1h-2.7c0-.6-.1-1.1-.3-1.6l2.3-1.3-.6-.9-2.3 1.3a3.8 3.8 0 0 0-1.6-.9V5.7l-1-.4zm0 4.6a2.1 2.1 0 1 1 0 4.2 2.1 2.1 0 0 1 0-4.2z" fill="currentColor"/>',
  traefik: '<path d="M12 2.5L3.5 7.2v9.6L12 21.5l8.5-4.7V7.2L12 2.5zm0 2.4l6.2 3.4-6.2 3.5-6.2-3.5L12 4.9zM5.6 10.3l5.3 3v5.7l-5.3-3v-5.7zm12.8 5.7l-5.3 3v-5.7l5.3-3v5.7z" fill="currentColor"/>',
  vpn: '<circle cx="6" cy="6" r="1.9" fill="currentColor"/><circle cx="12" cy="6" r="1.9" fill="currentColor"/><circle cx="18" cy="6" r="1.9" fill="currentColor"/><circle cx="6" cy="12" r="1.9" fill="currentColor"/><circle cx="12" cy="12" r="1.9" fill="currentColor"/><circle cx="18" cy="12" r="1.9" fill="currentColor"/><circle cx="6" cy="18" r="1.9" fill="currentColor" opacity="0.35"/><circle cx="12" cy="18" r="1.9" fill="currentColor"/><circle cx="18" cy="18" r="1.9" fill="currentColor" opacity="0.35"/>',
  firewall: '<path d="M12 2L4 5.5v6.2c0 5.1 3.4 9.8 8 11.3 4.6-1.5 8-6.2 8-11.3V5.5L12 2zm-1.1 13.8L7.2 12l1.4-1.4 2.3 2.3 4.8-4.8 1.4 1.4-6.2 6.3z" fill="currentColor"/>',
  // Bases de Datos (logos oficiales)
  postgres: '<path d="M17.2 4.2c-1.5-.8-3.4-1-5.2-.8-1.8-.2-3.7 0-5.2.8C4.8 5.3 4 7.6 4.4 10.3c.4 2.7 1.8 4.8 3.4 5.6.5.2.9.2 1.2 0v3.3c0 1.4 1 2.4 2.3 2.4 1.3 0 2.2-1 2.2-2.4v-2.1c.6.1 1.2.1 1.8-.1 1.8-.6 3.5-2.6 4-5.7.5-3.1-.3-5.9-2.1-7.1zm-6.7 5.3a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4zm4.2 0a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4zm1.4 6.6c-.4 1.4-1.1 2.3-1.9 2.3-.5 0-.8-.4-.8-1v-3.2c1-.2 1.9-.6 2.7-1.2v3.1z" fill="currentColor"/>',
  mysql: '<path d="M4.5 16.5c2.2-4.6 5.5-8.2 9.8-9.8 1.7-.6 3.3-.4 4.4.5.8.7 1.1 1.8.8 3-.3 1.1-1.1 2-2.2 2.4l1.9 3.6h-2.3l-1.6-3.2c-.8.1-1.6 0-2.4-.2l-2.3 3.7H8.3l2.6-4.3c-1.8-.8-3.5-2-4.7-3.6-.6 2.5-.9 5.2-.7 7.9H4.5z" fill="currentColor"/>',
  mongo: '<path d="M12.4 2.2c-.2-.3-.6-.3-.8 0-3.4 4.1-4.8 7.6-4.5 11.1.3 3.1 2.1 5.5 4.4 6.9v2.3h1v-2.3c2.3-1.4 4.1-3.8 4.4-6.9.3-3.5-1.1-7-4.5-11.1zm-.4 16.2V7.2c.9 2.3 1.4 4.7 1.3 7.1-.1 1.6-.6 3-1.3 4.1z" fill="currentColor"/>',
  vector: '<path d="M12 2.5L3.8 7.2v9.6L12 21.5l8.2-4.7V7.2L12 2.5zm0 2.3l5.9 3.4L12 11.6 6.1 8.2 12 4.8zM5.8 10.3l5.2 3v5.8l-5.2-3v-5.8zm12.4 5.8l-5.2 3v-5.8l5.2-3v5.8z" fill="currentColor"/>',
  redis: '<path d="M19.8 14.8L12 18.6l-7.8-3.8-2.2 1.1L12 20.8l10-4.9-2.2-1.1zm0-3.7L12 14.9l-7.8-3.8-2.2 1.1L12 17.1l10-4.9-2.2-1.1zM12 3.2L2 8.1 12 13l10-4.9L12 3.2zm0 2.3l2.1 1-2.1 1-2.1-1 2.1-1z" fill="currentColor"/>',

  // Backend, Frontend & APIs (logos oficiales)
  fastapi: '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-.8 16.2v-5.1H7.6l5.2-7.3v5.1h3.6l-5.2 7.3z" fill="currentColor"/>',
  django: '<path d="M11.3 3.5h2.8v13.2c-1.4.3-2.5.4-3.7.4-3.5 0-5.3-1.6-5.3-4.6 0-2.9 1.9-4.8 4.9-4.8.5 0 .8 0 1.3.2V3.5zm0 6.5c-.4-.1-.7-.2-1.1-.2-1.6 0-2.5 1-2.5 2.7 0 1.7.9 2.6 2.5 2.6.3 0 .6 0 1.1-.1V10zm7.4-6.5v2.4h-2.8V3.5h2.8zm0 4.4v8.9c0 3.1-.2 4.5-.9 5.8-.6 1.2-1.5 2-3.2 2.8l-2.6-1.2c1.7-.8 2.5-1.5 3-2.5.5-1 .7-2.2.7-5.5V7.9h3z" fill="currentColor"/>',
  spring: '<path d="M20.2 4.3c-.5 1.2-1.2 2.1-2.1 2.8A9.5 9.5 0 0 0 4.4 17.6l-.6.6C7.4 21.8 13.7 22 17.8 18c3.3-3.2 4.1-8.5 2.4-13.7zM8.2 16.5c-.6 0-1-.4-1-1s.4-1 1-1 1 .4 1 1-.4 1-1 1zm9.3-3.2c-2.3 3-6.4 3.3-9.3 2.5 2.7-1.1 5.1-2.8 6.8-5.3-2.2 2-4.8 3.4-7.6 4.2.5-2.9 3.1-5.2 6.5-5.3 1.8-.1 3.4-.6 4.7-1.5.4 1.9-.1 3.9-1.1 5.4z" fill="currentColor"/>',
  laravel: '<path d="M21.2 7.4l-4.1-2.4c-.3-.2-.7-.2-1 0L12 7.4c-.3.2-.5.5-.5.9v4.5l-3.1 1.8V6.1c0-.4-.2-.7-.5-.9L3.8 2.8c-.3-.2-.7-.2-1 0L.8 4v9.6c0 .4.2.7.5.9l7.2 4.2c.3.2.7.2 1 0l4.1-2.4 4.1 2.4c.3.2.7.2 1 0l4.1-2.4c.3-.2.5-.5.5-.9V8.3c0-.4-.2-.7-.5-.9zM7.4 16.6l-5.2-3V5.4l5.2 3v8.2zm12.8-1.6l-3.1 1.8v-4.5l3.1-1.8v4.5z" fill="currentColor" transform="scale(0.88) translate(1.5 1.5)"/>',
  code: '<path d="M8.7 16.6L4.1 12l4.6-4.6L7.3 6l-6 6 6 6 1.4-1.4zm6.6 0l4.6-4.6-4.6-4.6L16.7 6l6 6-6 6-1.4-1.4z" fill="currentColor"/>',
  echarts: '<path d="M4 4h16v2.6H7.2v4.1h11v2.6h-11v4.1H20V20H4V4z" fill="currentColor"/>',
  api: '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1 17.9A8 8 0 0 1 4.1 13H7c.2 2.5 1.1 4.8 2.5 6.5l1.5.4zm0-8.9H4.1A8 8 0 0 1 11 4.1V11zm2 8.9l1.5-.4C15.9 17.8 16.8 15.5 17 13h2.9A8 8 0 0 1 13 19.9zm0-8.9V4.1A8 8 0 0 1 19.9 11H13z" fill="currentColor"/>',

  // IA, ML & LLMs (logos oficiales)
  ollama: '<path d="M9.2 3.2c-1 0-1.8.9-1.8 2v3.3C5.8 9.6 5 11.5 5 13.8 5 17.8 8 21 12 21s7-3.2 7-7.2c0-2.3-.8-4.2-2.4-5.3V5.2c0-1.1-.8-2-1.8-2s-1.8.9-1.8 2v2.1c-.6-.1-1.4-.1-2 0V5.2c0-1.1-.8-2-1.8-2zm.3 9.3a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4zm5 0a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4zm-2.5 2.7c.8 0 1.4.5 1.4 1.1 0 .6-.6 1.1-1.4 1.1s-1.4-.5-1.4-1.1c0-.6.6-1.1 1.4-1.1z" fill="currentColor"/>',
  pytorch: '<path d="M16.9 6.6l-1.6 1.6a5.4 5.4 0 1 1-7.6 0L12 3.9V1.2L6.1 7.1a7.6 7.6 0 1 0 10.8-.5zm-2.2-1.9a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8z" fill="currentColor"/>',
  ml: '<path d="M12 2L3 7v10l9 5 9-5V7l-9-5zm0 2.4l6.5 3.6-2.4 1.3-4.1-2.3-4.1 2.3L5.5 8 12 4.4zm-7 5.5l6 3.4v6.2l-6-3.4V9.9zm14 6.2l-6 3.4v-6.2l6-3.4v6.2z" fill="currentColor"/>',
  model: '<path d="M6 2h9l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm8 1.5V8h4.5L14 3.5zM9.5 15.8l-2.3-2.3-1.4 1.4 3.7 3.7 7.2-7.2-1.4-1.4-5.8 5.8z" fill="currentColor"/>',
  rag: '<path d="M12 2l2.4 6.8L21 11.2l-6.6 2.4L12 20.5l-2.4-6.9L3 11.2l6.6-2.4L12 2zm6.5 13.5l1 2.7 2.7 1-2.7 1-1 2.7-1-2.7-2.7-1 2.7-1 1-2.7z" fill="currentColor"/>',

  // DevOps, Seguridad & Actores (logos oficiales)
  git: '<path d="M21.6 11.2l-8.8-8.8a1.2 1.2 0 0 0-1.7 0L9.3 4.2l2.3 2.3a1.5 1.5 0 0 1 1.9 1.9l2.2 2.2a1.5 1.5 0 1 1-.9.9l-2.1-2.1v5.4a1.5 1.5 0 1 1-1.2 0V9.3a1.5 1.5 0 0 1-.8-2L8.4 5 2.4 11a1.2 1.2 0 0 0 0 1.7l8.8 8.8a1.2 1.2 0 0 0 1.7 0l8.7-8.6a1.2 1.2 0 0 0 0-1.7z" fill="currentColor"/>',
  grafana: '<path d="M12 3.5a8.5 8.5 0 1 0 8.2 10.7l-2.3-.6A6.1 6.1 0 1 1 12 5.9c1.9 0 3.6.9 4.7 2.3L14.5 10h6V4l-2.1 2.1A8.5 8.5 0 0 0 12 3.5zm0 5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z" fill="currentColor"/>',
  sso: '<path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5zm-3 5a3 3 0 1 1 6 0v3H9V7zm3 7a1.8 1.8 0 0 1 .9 3.3V19h-1.8v-1.7A1.8 1.8 0 0 1 12 14z" fill="currentColor"/>',
  user: '<path d="M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zm0 2.2c-3.8 0-8 1.9-8 4.8V21h16v-2c0-2.9-4.2-4.8-8-4.8z" fill="currentColor"/>',
};

export const ICON_CHOICES = [
  { id: "docker", label: "Docker" },
  { id: "k8s", label: "Kubernetes" },
  { id: "proxmox", label: "Proxmox VE" },
  { id: "aws", label: "AWS" },
  { id: "gcp", label: "GCP" },
  { id: "azure", label: "Azure" },
  { id: "traefik", label: "Traefik / Nginx" },
  { id: "vpn", label: "Tailscale / VPN" },
  { id: "firewall", label: "Firewall / WAF" },
  { id: "bronze", label: "Medallion Bronze" },
  { id: "silver", label: "Medallion Silver" },
  { id: "gold", label: "Medallion Gold" },
  { id: "s3", label: "S3 / Garage / MinIO" },
  { id: "duckdb", label: "DuckDB" },
  { id: "spark", label: "Apache Spark" },
  { id: "pyspark", label: "PySpark" },
  { id: "dbt", label: "dbt" },
  { id: "dagster", label: "Dagster" },
  { id: "airflow", label: "Airflow" },
  { id: "kafka", label: "Apache Kafka" },
  { id: "postgres", label: "PostgreSQL" },
  { id: "mysql", label: "MySQL" },
  { id: "mongo", label: "MongoDB" },
  { id: "vector", label: "Vector DB / Chroma" },
  { id: "redis", label: "Redis" },
  { id: "fastapi", label: "FastAPI" },
  { id: "django", label: "Django" },
  { id: "spring", label: "Spring Boot" },
  { id: "laravel", label: "Laravel" },
  { id: "code", label: "Node / Go / Python" },
  { id: "echarts", label: "Frontend / ECharts" },
  { id: "api", label: "API REST / GraphQL" },
  { id: "ollama", label: "Ollama / LLM" },
  { id: "pytorch", label: "PyTorch" },
  { id: "ml", label: "Scikit / LightGBM" },
  { id: "model", label: "Artefacto Modelo" },
  { id: "rag", label: "Agente IA / RAG" },
  { id: "git", label: "Git / Gitea / GitHub" },
  { id: "grafana", label: "Grafana / Métricas" },
  { id: "sso", label: "Authentik / SSO" },
  { id: "user", label: "Usuario / Analista" },
  { id: "stage", label: "Contenedor Etapa" },
  { id: "network", label: "Contenedor VM / Red" },
  { id: "note", label: "Nota técnica" },
];

export const NODE_CATALOG = [
  // 1. Contenedores y Etapas
  { category: "Contenedores & Etapas", kind: "group", icon: "stage", title: "ETAPA / CAPA", subtitle: "Agrupador lógico", accent: "#64748b", width: 240, height: 220 },
  { category: "Contenedores & Etapas", kind: "group", icon: "network", title: "VM / Red / VPC", subtitle: "192.168.100.x", accent: "#3b82f6", width: 280, height: 220 },
  { category: "Contenedores & Etapas", kind: "note", icon: "note", title: "Nota técnica", subtitle: "Detalle o anotación", accent: "#eab308", width: 170, height: 74 },

  // 2. Data Engineering & Medallion
  { category: "Data & Medallion", kind: "node", icon: "bronze", title: "bronze", subtitle: "Datos crudos", accent: "#b45309", glyphColor: "#ffffff" },
  { category: "Data & Medallion", kind: "node", icon: "silver", title: "silver", subtitle: "Limpieza y tipado", accent: "#94a3b8", glyphColor: "#0f172a" },
  { category: "Data & Medallion", kind: "node", icon: "gold", title: "gold", subtitle: "Listo para análisis", accent: "#eab308", glyphColor: "#422006" },
  { category: "Data & Medallion", kind: "node", icon: "s3", title: "S3 / Garage", subtitle: "Object Storage · Parquet", accent: "#f97316" },
  { category: "Data & Medallion", kind: "node", icon: "duckdb", title: "DuckDB", subtitle: "Motor OLAP embebido", accent: "#facc15", glyphColor: "#1e293b" },
  { category: "Data & Medallion", kind: "node", icon: "spark", title: "Apache Spark", subtitle: "Procesamiento distribuido", accent: "#ea580c" },
  { category: "Data & Medallion", kind: "node", icon: "pyspark", title: "PySpark", subtitle: "Spark API · Python", accent: "#f97316" },
  { category: "Data & Medallion", kind: "node", icon: "dbt", title: "dbt", subtitle: "Modelos SQL + Tests", accent: "#ff694b" },
  { category: "Data & Medallion", kind: "node", icon: "dagster", title: "Dagster", subtitle: "Orquestación · Assets", accent: "#6366f1" },
  { category: "Data & Medallion", kind: "node", icon: "airflow", title: "Airflow", subtitle: "DAGs programados", accent: "#0ea5e9" },
  { category: "Data & Medallion", kind: "node", icon: "kafka", title: "Apache Kafka", subtitle: "Streaming de eventos", accent: "#14b8a6" },

  // 3. Cloud & Infraestructura
  { category: "Cloud & Infra", kind: "node", icon: "aws", title: "AWS", subtitle: "EC2 / S3 / RDS", accent: "#f59e0b", glyphColor: "#0f172a" },
  { category: "Cloud & Infra", kind: "node", icon: "gcp", title: "GCP", subtitle: "Cloud Run / BigQuery", accent: "#3b82f6" },
  { category: "Cloud & Infra", kind: "node", icon: "azure", title: "Azure", subtitle: "AKS / Blob / SQL", accent: "#0284c7" },
  { category: "Cloud & Infra", kind: "node", icon: "proxmox", title: "Proxmox VE", subtitle: "Hipervisor · VMs", accent: "#e57000" },
  { category: "Cloud & Infra", kind: "node", icon: "docker", title: "Docker", subtitle: "Contenedor / Compose", accent: "#2496ed" },
  { category: "Cloud & Infra", kind: "node", icon: "k8s", title: "Kubernetes", subtitle: "Clúster k8s / k3s", accent: "#326ce5" },
  { category: "Cloud & Infra", kind: "node", icon: "traefik", title: "Traefik / Nginx", subtitle: "Reverse Proxy", accent: "#10b981" },
  { category: "Cloud & Infra", kind: "node", icon: "vpn", title: "Tailscale / VPN", subtitle: "Red privada Mesh", accent: "#6d28d9" },
  { category: "Cloud & Infra", kind: "node", icon: "firewall", title: "Firewall / WAF", subtitle: "Seguridad perimetral", accent: "#ef4444" },

  // 4. Bases de Datos & Caché
  { category: "Bases de Datos", kind: "node", icon: "postgres", title: "PostgreSQL", subtitle: "SQL relacional", accent: "#336791" },
  { category: "Bases de Datos", kind: "node", icon: "mysql", title: "MySQL", subtitle: "Base relacional", accent: "#00758f" },
  { category: "Bases de Datos", kind: "node", icon: "mongo", title: "MongoDB", subtitle: "Documentos JSON", accent: "#47a248" },
  { category: "Bases de Datos", kind: "node", icon: "vector", title: "Chroma / Vector", subtitle: "Embeddings · RAG", accent: "#a855f7" },
  { category: "Bases de Datos", kind: "node", icon: "redis", title: "Redis", subtitle: "Caché en memoria", accent: "#dc382d" },

  // 5. Backend, Frontend & APIs
  { category: "Apps & APIs", kind: "node", icon: "fastapi", title: "FastAPI", subtitle: "API REST · Python", accent: "#009688" },
  { category: "Apps & APIs", kind: "node", icon: "django", title: "Django", subtitle: "Web + ORM + Views", accent: "#092e20" },
  { category: "Apps & APIs", kind: "node", icon: "spring", title: "Spring Boot", subtitle: "Microservicio Java", accent: "#6db33f" },
  { category: "Apps & APIs", kind: "node", icon: "laravel", title: "Laravel", subtitle: "Backend PHP", accent: "#ff2d20" },
  { category: "Apps & APIs", kind: "node", icon: "code", title: "Node.js / Go", subtitle: "Servicio / Worker", accent: "#06b6d4" },
  { category: "Apps & APIs", kind: "node", icon: "echarts", title: "Frontend / UI", subtitle: "HTML · ECharts · React", accent: "#38bdf8" },
  { category: "Apps & APIs", kind: "node", icon: "api", title: "API Externa", subtitle: "REST / GraphQL / Webhook", accent: "#8b5cf6" },

  // 6. IA, ML & LLMs
  { category: "IA & Machine Learning", kind: "node", icon: "ollama", title: "Ollama / LLM", subtitle: "Inferencia local", accent: "#ec4899" },
  { category: "IA & Machine Learning", kind: "node", icon: "pytorch", title: "PyTorch / DL", subtitle: "Red neuronal · GPU", accent: "#ee4c2c" },
  { category: "IA & Machine Learning", kind: "node", icon: "ml", title: "Scikit / GBDT", subtitle: "Modelo tabular ML", accent: "#f7931e" },
  { category: "IA & Machine Learning", kind: "node", icon: "model", title: "Artefacto ML", subtitle: ".pt / .onnx / .joblib", accent: "#a78bfa" },
  { category: "IA & Machine Learning", kind: "node", icon: "rag", title: "Agente IA / RAG", subtitle: "Orquestador + Contexto", accent: "#10b981" },

  // 7. DevOps, Seguridad & Actores
  { category: "DevOps & Actores", kind: "node", icon: "git", title: "Git / Gitea", subtitle: "Repositorios + CI/CD", accent: "#f05032" },
  { category: "DevOps & Actores", kind: "node", icon: "grafana", title: "Grafana", subtitle: "Métricas + Prometheus", accent: "#f46800" },
  { category: "DevOps & Actores", kind: "node", icon: "sso", title: "Authentik SSO", subtitle: "OIDC / OAuth2 / MFA", accent: "#fd4b2d" },
  { category: "DevOps & Actores", kind: "node", icon: "user", title: "Usuario / Analista", subtitle: "Navegador · HTTPS", accent: "#6366f1" },
];

export const ACCENT_PRESETS = [
  "#38bdf8", "#3b82f6", "#6366f1", "#a855f7", "#ec4899",
  "#ef4444", "#f97316", "#eab308", "#10b981", "#14b8a6", "#94a3b8"
];
