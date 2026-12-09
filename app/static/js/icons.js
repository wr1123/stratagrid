// Glifos vectoriales limpios (coordenadas 0..24) para mosaicos redondeados
export const GLYPHS = {
  stage: '<rect x="3" y="4" width="18" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="4 2"/>',
  network: '<rect x="3" y="4" width="18" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 9h18" stroke="currentColor" stroke-width="1.8"/>',
  note: '<path d="M5 4h10l4 4v12H5V4z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 12h8M8 16h5" stroke="currentColor" stroke-width="1.8"/>',
  cloud: '<path d="M6.5 18h11a4 4 0 0 0 .4-7.98A5.5 5.5 0 0 0 7.2 8.7 4.5 4.5 0 0 0 6.5 18z" fill="none" stroke="currentColor" stroke-width="2"/>',
  server: '<rect x="4" y="4" width="16" height="6" rx="1.5" fill="none" stroke="currentColor" stroke-width="2"/><rect x="4" y="14" width="16" height="6" rx="1.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="8" cy="7" r="1" fill="currentColor"/><circle cx="8" cy="17" r="1" fill="currentColor"/>',
  container: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" stroke="currentColor" stroke-width="1.6"/>',
  k8s: '<polygon points="12,3 20,7.5 20,16.5 12,21 4,16.5 4,7.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  proxy: '<path d="M4 12h7M15 7l5 5-5 5M15 12H11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="11" cy="12" r="2" fill="currentColor"/>',
  shield: '<path d="M12 3l7 3v6c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6l7-3z" fill="none" stroke="currentColor" stroke-width="2"/>',
  tunnel: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 12h16M12 4a12 12 0 0 1 0 16M12 4a12 12 0 0 0 0 16" fill="none" stroke="currentColor" stroke-width="1.5"/>',
  bucket: '<path d="M5 7c0-1.7 3.1-3 7-3s7 1.3 7 3v10c0 1.7-3.1 3-7 3s-7-1.3-7-3V7z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5 7c0 1.7 3.1 3 7 3s7-1.3 7-3" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  table: '<rect x="4" y="5" width="16" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 10h16M10 10v9" stroke="currentColor" stroke-width="1.8"/>',
  query: '<circle cx="11" cy="11" r="6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 16l4 4" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  dag: '<circle cx="6" cy="6" r="2.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="18" cy="6" r="2.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="18" r="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 7.5l3 8.5M16 7.5l-3 8.5" stroke="currentColor" stroke-width="1.8"/>',
  stream: '<path d="M4 8c4-3 8 3 12 0s4 0 4 0M4 16c4-3 8 3 12 0s4 0 4 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  db: '<ellipse cx="12" cy="6" rx="7" ry="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6" fill="none" stroke="currentColor" stroke-width="2"/>',
  bolt: '<path d="M13 3L5 14h6l-1 7 8-11h-6l1-7z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  api: '<path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13 6l-2 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  chart: '<rect x="4" y="4" width="16" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 16v-5M12 16V8M16 16v-3" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  brain: '<circle cx="8" cy="8" r="2" fill="currentColor"/><circle cx="16" cy="8" r="2" fill="currentColor"/><circle cx="8" cy="16" r="2" fill="currentColor"/><circle cx="16" cy="16" r="2" fill="currentColor"/><path d="M10 8h4M10 16h4M8 10v4M16 10v4M9.5 9.5l5 5M14.5 9.5l-5 5" stroke="currentColor" stroke-width="1.6"/>',
  sparkle: '<path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  file: '<path d="M6 3h8l4 4v14H6V3z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M14 3v4h4" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  git: '<circle cx="7" cy="6" r="2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="7" cy="18" r="2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17" cy="12" r="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7 8v8M7 10c4 0 5 2 8 2" fill="none" stroke="currentColor" stroke-width="2"/>',
  user: '<circle cx="12" cy="8" r="3.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5 20c0-3.5 3.1-6 7-6s7 2.5 7 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
};

export const NODE_CATALOG = [
  // 1. Contenedores y Etapas
  { category: "Contenedores & Etapas", kind: "group", icon: "stage", title: "ETAPA / CAPA", subtitle: "Agrupador lógico", accent: "#64748b", width: 240, height: 220 },
  { category: "Contenedores & Etapas", kind: "group", icon: "network", title: "VM / Red / VPC", subtitle: "192.168.100.x", accent: "#3b82f6", width: 280, height: 220 },
  { category: "Contenedores & Etapas", kind: "note", icon: "note", title: "Nota técnica", subtitle: "Detalle o anotación", accent: "#eab308", width: 170, height: 74 },

  // 2. Data Engineering & Medallion
  { category: "Data & Medallion", kind: "node", icon: "table", title: "bronze", subtitle: "Datos crudos", accent: "#b45309", glyphColor: "#ffffff" },
  { category: "Data & Medallion", kind: "node", icon: "table", title: "silver", subtitle: "Limpieza y tipado", accent: "#94a3b8", glyphColor: "#0f172a" },
  { category: "Data & Medallion", kind: "node", icon: "table", title: "gold", subtitle: "Listo para análisis", accent: "#eab308", glyphColor: "#422006" },
  { category: "Data & Medallion", kind: "node", icon: "bucket", title: "S3 / Garage", subtitle: "Object Storage · Parquet", accent: "#f97316" },
  { category: "Data & Medallion", kind: "node", icon: "query", title: "DuckDB", subtitle: "Motor OLAP embebido", accent: "#facc15", glyphColor: "#1e293b" },
  { category: "Data & Medallion", kind: "node", icon: "bolt", title: "Apache Spark", subtitle: "Procesamiento distribuido", accent: "#ea580c" },
  { category: "Data & Medallion", kind: "node", icon: "table", title: "dbt", subtitle: "Modelos SQL + Tests", accent: "#ff694b" },
  { category: "Data & Medallion", kind: "node", icon: "dag", title: "Dagster", subtitle: "Orquestación · Assets", accent: "#6366f1" },
  { category: "Data & Medallion", kind: "node", icon: "dag", title: "Airflow", subtitle: "DAGs programados", accent: "#0ea5e9" },
  { category: "Data & Medallion", kind: "node", icon: "stream", title: "Apache Kafka", subtitle: "Streaming de eventos", accent: "#14b8a6" },

  // 3. Cloud & Infraestructura
  { category: "Cloud & Infra", kind: "node", icon: "cloud", title: "AWS", subtitle: "EC2 / S3 / RDS", accent: "#f59e0b" },
  { category: "Cloud & Infra", kind: "node", icon: "cloud", title: "GCP", subtitle: "Cloud Run / BigQuery", accent: "#3b82f6" },
  { category: "Cloud & Infra", kind: "node", icon: "cloud", title: "Azure", subtitle: "AKS / Blob / SQL", accent: "#0284c7" },
  { category: "Cloud & Infra", kind: "node", icon: "server", title: "Proxmox VE", subtitle: "Hipervisor · VMs", accent: "#e11d48" },
  { category: "Cloud & Infra", kind: "node", icon: "container", title: "Docker", subtitle: "Contenedor / Compose", accent: "#0ea5e9" },
  { category: "Cloud & Infra", kind: "node", icon: "k8s", title: "Kubernetes", subtitle: "Clúster k8s / k3s", accent: "#2563eb" },
  { category: "Cloud & Infra", kind: "node", icon: "proxy", title: "Reverse Proxy", subtitle: "Traefik / Nginx", accent: "#10b981" },
  { category: "Cloud & Infra", kind: "node", icon: "tunnel", title: "Túnel / VPN", subtitle: "Cloudflare / Tailscale", accent: "#f97316" },
  { category: "Cloud & Infra", kind: "node", icon: "shield", title: "Firewall / WAF", subtitle: "Seguridad perimetral", accent: "#ef4444" },

  // 4. Bases de Datos & Caché
  { category: "Bases de Datos", kind: "node", icon: "db", title: "PostgreSQL", subtitle: "SQL relacional", accent: "#3b82f6" },
  { category: "Bases de Datos", kind: "node", icon: "db", title: "MySQL", subtitle: "Base relacional", accent: "#0284c7" },
  { category: "Bases de Datos", kind: "node", icon: "db", title: "MongoDB", subtitle: "Documentos JSON", accent: "#22c55e" },
  { category: "Bases de Datos", kind: "node", icon: "db", title: "Chroma / Vector", subtitle: "Embeddings · RAG", accent: "#a855f7" },
  { category: "Bases de Datos", kind: "node", icon: "bolt", title: "Redis", subtitle: "Caché en memoria", accent: "#dc2626" },

  // 5. Backend, Frontend & APIs
  { category: "Apps & APIs", kind: "node", icon: "api", title: "FastAPI", subtitle: "API REST · Python", accent: "#0d9488" },
  { category: "Apps & APIs", kind: "node", icon: "server", title: "Django", subtitle: "Web + ORM + Views", accent: "#15803d" },
  { category: "Apps & APIs", kind: "node", icon: "server", title: "Spring Boot", subtitle: "Microservicio Java", accent: "#65a30d" },
  { category: "Apps & APIs", kind: "node", icon: "server", title: "Laravel", subtitle: "Backend PHP", accent: "#ef4444" },
  { category: "Apps & APIs", kind: "node", icon: "api", title: "Node.js / Go", subtitle: "Servicio / Worker", accent: "#06b6d4" },
  { category: "Apps & APIs", kind: "node", icon: "chart", title: "Frontend / UI", subtitle: "HTML · ECharts · React", accent: "#38bdf8" },
  { category: "Apps & APIs", kind: "node", icon: "cloud", title: "API Externa", subtitle: "REST / GraphQL / Webhook", accent: "#8b5cf6" },

  // 6. IA, ML & LLMs
  { category: "IA & Machine Learning", kind: "node", icon: "sparkle", title: "Ollama / LLM", subtitle: "Inferencia local", accent: "#ec4899" },
  { category: "IA & Machine Learning", kind: "node", icon: "brain", title: "PyTorch / DL", subtitle: "Red neuronal · GPU", accent: "#f97316" },
  { category: "IA & Machine Learning", kind: "node", icon: "brain", title: "Scikit / GBDT", subtitle: "Modelo tabular ML", accent: "#3b82f6" },
  { category: "IA & Machine Learning", kind: "node", icon: "file", title: "Artefacto ML", subtitle: ".pt / .onnx / .joblib", accent: "#a78bfa" },
  { category: "IA & Machine Learning", kind: "node", icon: "sparkle", title: "Agente IA / RAG", subtitle: "Orquestador + Contexto", accent: "#10b981" },

  // 7. DevOps, Seguridad & Actores
  { category: "DevOps & Actores", kind: "node", icon: "git", title: "Git / Gitea", subtitle: "Repositorios + CI/CD", accent: "#f97316" },
  { category: "DevOps & Actores", kind: "node", icon: "chart", title: "Grafana", subtitle: "Métricas + Prometheus", accent: "#eab308" },
  { category: "DevOps & Actores", kind: "node", icon: "shield", title: "Authentik SSO", subtitle: "OIDC / OAuth2 / MFA", accent: "#e11d48" },
  { category: "DevOps & Actores", kind: "node", icon: "user", title: "Usuario / Analista", subtitle: "Navegador · HTTPS", accent: "#6366f1" },
];

export const ACCENT_PRESETS = [
  "#38bdf8", "#3b82f6", "#6366f1", "#a855f7", "#ec4899",
  "#ef4444", "#f97316", "#eab308", "#10b981", "#14b8a6", "#94a3b8"
];
