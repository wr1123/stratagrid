# Arch Diagram Studio

Editor visual web de diagramas de arquitectura de software, infraestructura y pipelines de datos, empaquetado como un contenedor Docker independiente con backend en **FastAPI** y lienzo **SVG** interactivo sin dependencias externas en tiempo de ejecución.

![Arquitectura de Arch Diagram Studio](docs/architecture.svg)

---

## Características principales

* **Lienzo SVG interactivo:** Zoom fluido, desplazamiento (*pan*), ajuste magnético a cuadrícula (*snap-to-grid*), redimensionamiento mediante tiradores visuales y temas **Oscuro** y **Claro**.
* **Catálogo universal con logotipos oficiales:** Iconos vectoriales integrados (sin depender de CDNs externos) para contenedores, infraestructura y datos:
  * **Cloud & Infra:** Docker, Kubernetes, Proxmox VE, AWS, GCP, Azure, Traefik/Nginx, Tailscale/VPN, Firewall/WAF.
  * **Data & Medallion:** Capas Bronze/Silver/Gold, S3/Garage/MinIO, DuckDB, Apache Spark, PySpark, dbt, Dagster, Apache Airflow, Apache Kafka.
  * **Bases de datos & Caché:** PostgreSQL, MySQL, MongoDB, Chroma/Vector DB, Redis.
  * **Apps, APIs & IA:** FastAPI, Django, Spring Boot, Laravel, Node.js/Go, Frontend/ECharts, Ollama/LLM, PyTorch, Scikit-Learn, RAG, Git/Gitea, Grafana y Authentik SSO.
* **Conectores y enrutamiento avanzado:** Curvas Bézier, líneas ortogonales a 90° y rectas; trazos sólidos, punteados y discontinuos; puntas de flecha independientes en origen y destino; etiquetas editables y flujo animado.
* **Productividad y edición:**
  * Historial completo **Deshacer / Rehacer** (`Ctrl+Z` / `Ctrl+Y`).
  * Duplicado rápido de componentes (`Ctrl+D` o botón `⧉ Duplicar`).
  * Alineación automática en fila, en columna y distribución horizontal equitativa.
  * Soporte táctil directo en dispositivos móviles (arrastre de nodos con un dedo y *pinch-to-zoom* con dos dedos).
* **Auto-diagramado desde `docker-compose.yml`:** Importa o pega cualquier archivo `docker-compose.yml` mediante el botón **📄 Compose** para detectar automáticamente los servicios, tecnologías, puertos y relaciones `depends_on`.
* **Exportación múltiple:**
  * **HTML + SVG** autocontenido listo para incrustar en documentación o portafolios.
  * **SVG** vectorial puro.
  * **PNG de alta resolución** (`1x`, `2x`, `3x`) con opción de fondo transparente.
  * Guardado e intercambio de proyectos en formato `.json`.

---

## Despliegue rápido con Docker

```bash
git clone https://github.com/wr1123/arch-diagram-studio.git
cd arch-diagram-studio
docker compose up -d --build
```

La aplicación quedará disponible en `http://localhost:8195` (o el puerto configurado en `docker-compose.yml`).

### Ejemplo rápido para probar **📄 Compose**

```yaml
services:
  postgres:
    image: postgres:16
  redis:
    image: redis:7-alpine
  fastapi-backend:
    build: .
    ports:
      - "8000:8000"
    depends_on:
      - postgres
      - redis
  traefik:
    image: traefik:v3.0
    ports:
      - "80:80"
    depends_on:
      - fastapi-backend
```

---

## Estructura del proyecto

```text
arch-diagram-studio/
├── app/
│   ├── main.py              # API FastAPI, persistencia JSON y endpoint /api/import/compose
│   ├── compose_parser.py    # Analizador topológico de docker-compose.yml
│   ├── schemas.py           # Modelos Pydantic del diagrama
│   └── static/
│       ├── index.html       # Interfaz principal de 3 paneles y modales
│       ├── css/studio.css   # Estilos responsivos (Oscuro / Claro / Móvil)
│       └── js/
│           ├── state.js     # Estado global, cuadrícula e historial Undo/Redo
│           ├── icons.js     # Catálogo de tecnologías y glifos SVG oficiales
│           ├── connectors.js# Cálculo de puertos, rutas y marcadores de flecha
│           ├── canvas.js    # Renderizado SVG, interacción ratón/táctil e inspector
│           └── exporter.js  # Generación de HTML, SVG y rasterizado PNG 1x-3x
├── docs/
│   └── architecture.svg     # Diagrama vectorial de arquitectura
├── data/                    # Diagramas guardados en JSON (persistencia local)
├── Dockerfile
├── docker-compose.yml
└── requirements.txt
```

---

## Atajos de teclado y gestos

| Acción | Escritorio | Móvil / Táctil |
| :--- | :--- | :--- |
| Mover nodo / contenedor | Arrastrar con clic izquierdo | Arrastrar nodo con 1 dedo |
| Redimensionar nodo | Arrastrar tirador inferior derecho | Arrastrar tirador con 1 dedo |
| Conectar nodos | Arrastrar entre puertos verdes o desde **⚙ Props** | Seleccionar nodo → **Conectar rápido** en **⚙ Props** |
| Mover lienzo (*Pan*) | Arrastrar fondo vacío o botón central | Arrastrar fondo vacío con 1 dedo |
| Zoom | Rueda del ratón | Pellizcar con 2 dedos (*Pinch*) |
| Duplicar seleccionado | `Ctrl + D` / `Cmd + D` | Botón `⧉ Duplicar` en **⚙ Props** |
| Deshacer / Rehacer | `Ctrl + Z` / `Ctrl + Y` | Botones `↶` / `↷` en barra superior |
| Eliminar seleccionado | `Supr` / `Backspace` | Botón `Eliminar` en **⚙ Props** |

---

## Licencia

MIT License.

---

## Ejemplos listos para importar (Mermaid y Docker Compose)

Puedes copiar cualquiera de estos bloques y pegarlos en **🧜 Mermaid** o **📄 Compose** en la barra superior para generar el diagrama automáticamente con detección de iconos y contenedores (`subgraph`).

### 1. Pipeline Medallion + Dagster + FastAPI (`flowchart LR`)

```mermaid
flowchart LR
  API[Open-Meteo API<br/>Datos horarios] -->|JSON| BR[Bronze<br/>Garage S3 Crudo]
  subgraph Lakehouse Medallion
    BR --> SI[Silver<br/>Parquet Limpio]
    SI --> GO[Gold<br/>dbt + 10 pruebas]
  end
  DAG[Dagster<br/>Orquestador horario] -.->|Ejecuta| BR
  DAG -.->|Transforma| SI
  DAG -.->|Valida| GO
  GO --> FAST[FastAPI<br/>lake-api REST]
  FAST -->|HTTP + Cache| DJ[Django + ECharts<br/>Observatorio Clima]
```

### 2. Topología Homelab Multi-VM en Proxmox (`subgraph`)

```mermaid
flowchart LR
  U[Usuario<br/>Internet HTTPS] -->|Tunnel| CF[Traefik + Cloudflared<br/>Reverse Proxy]

  subgraph VM core - Produccion
    CF --> DJ[Django Portfolio<br/>:8095]
    CF --> GIT[Gitea<br/>Git Server]
    CF --> GRAF[Grafana + Prometheus<br/>Monitoreo]
    CF -.->|OIDC| SSO[Authentik SSO<br/>Identidad]
  end

  subgraph VM data-ml - Datos e IA
    HUB[Nginx Projects Hub<br/>:8100] --> OLL[Ollama LLM<br/>Inferencia GPU]
    HUB --> CHR[(ChromaDB<br/>Vectores)]
    HUB --> S3[(Garage S3<br/>Data Lake)]
    HUB --> SQL[(MySQL + MongoDB<br/>Bases de datos)]
  end

  subgraph VM sandbox - Dev y Staging
    DEV[Django Dev<br/>Rama dev] -.->|Git Push| GIT
  end

  CF --> HUB
```

### 3. Pipeline de Detección de Anomalías (PyTorch + Lakehouse)

```mermaid
flowchart LR
  WEB[Sitio Web Ecobici<br/>Viajes historicos] --> BR[Bronze<br/>Datos crudos]
  BR --> SI[Silver<br/>Limpieza y tipado]
  SI --> GO[Gold<br/>DuckDB listo ML]
  GO --> PT[PyTorch Autoencoder<br/>Entrenamiento]
  PT ==>|MSE + P99| DET[Detector Anomalias<br/>Inferencia]
  GO -.->|Evalua| DET
  DET --> DASH[Dashboard ECharts<br/>Visualizacion]

  GBFS[Feed GBFS<br/>Tiempo real] --> MY[(MySQL<br/>Estaciones)]
  MY --> DASH
```

### 4. Streaming Vertical con Kafka y PySpark (`flowchart TD`)

```mermaid
flowchart TD
  CLI[Usuario Web<br/>App Movil] -->|HTTPS| GW[Traefik Gateway<br/>Rate Limit]
  GW --> API[FastAPI<br/>Productor Eventos]
  API ==>|JSON| KAF[Apache Kafka<br/>Topico ordenes]

  subgraph Procesamiento Streaming
    KAF --> SPK[PySpark<br/>Structured Streaming]
    SPK --> S3[(S3 / MinIO<br/>Parquet)]
  end

  API -.->|Cache TTL| RED[(Redis<br/>Sesiones)]
  API --> PG[(PostgreSQL<br/>Transaccional)]
  S3 --> DUCK[DuckDB<br/>Consultas OLAP]
```

### 5. Ejemplo de `docker-compose.yml` para importar en **📄 Compose**

```yaml
services:
  traefik:
    image: traefik:v3.0
    ports:
      - "80:80"
      - "443:443"
  api:
    build: ./api
    image: fastapi-app:latest
    depends_on:
      - postgres
      - redis
  postgres:
    image: postgres:16
  redis:
    image: redis:7-alpine
```
