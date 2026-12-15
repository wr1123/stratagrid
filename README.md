# StrataGrid v2.0.0

Editor visual de diagramas de arquitectura, infraestructura, redes neuronales y fórmulas matemáticas (**LaTeX / KaTeX**), impulsado por un backend nativo en **Rust (Axum + SQLx + Lettre)** y un lienzo interactivo **SVG / ES6** sin runtime en Python.

## Características principales

- **Backend nativo en Rust (`v2.0.0`):** binario ligero (~10 MB en imagen Debian slim de ~151 MB) con consumo en reposo < 35 MB de RAM y arranque en frío < 500 ms.
- **Redes Neuronales y KaTeX:** generador nativo de arquitecturas neuronales y renderizado matemático con KaTeX.
- **Importadores desde código:** conversión directa desde `docker-compose.yml`, `Mermaid`, `Kubernetes YAML` y `SQL DDL`.
- **Explorador *Mis Archivos* y `.sgrid`:** carpetas por usuario, autoguardado aislado por cuenta (`localStorage` + servidor), exportación responsiva en **SVG**, **HTML** y **PNG (1x–3x)**, y modo embebido de solo lectura (`/?embed=1`).
- **Seguridad y RBAC:** hashing `scrypt`, cookies `HttpOnly` + `SameSite=Lax`, roles (`admin`, `editor`, `viewer` y personalizados), *rate limiting* en login y aislamiento estricto por usuario en disco y SQLite (WAL).

## Despliegue rápido con Docker

```bash
docker run -d --name stratagrid \
  -p 8000:8000 \
  -e AUTH_REQUIRED=1 \
  -v $(pwd)/data:/app/data \
  ghcr.io/wr1123/stratagrid:latest
```

## Variables de entorno

| Variable | Por defecto | Descripción |
| :--- | :--- | :--- |
| `PORT` | `8000` | Puerto HTTP interno del servidor Axum. |
| `DATA_DIR` | `/app/data` | Directorio persistente para SQLite, diagramas, sesiones, avatares y *Mis Archivos*. |
| `DATABASE_URL` | `sqlite:///app/data/stratagrid.db` | Cadena de conexión SQLx (SQLite en modo WAL). |
| `AUTH_REQUIRED` | `1` | Exige sesión autenticada (`/?embed=1` sigue accesible). |
| `COOKIE_SECURE` | `0` | Activar en `1` detrás de HTTPS / Cloudflare Tunnel. |
| `SESSION_IDLE_SECONDS` | `300` | Cierre automático por inactividad en frontend. |
| `READ_ONLY` | `0` | Bloquea escrituras (`1` para modo demo). |
| `SMTP_HOST` / `SMTP_PORT` | — | Servidor SMTP STARTTLS (ej. `smtp-relay.brevo.com:587`). |
| `SMTP_USER` / `SMTP_PASSWORD` | — | Credenciales SMTP transaccionales. |
| `SMTP_FROM` / `FEEDBACK_TO_EMAIL` | — | Remitente y destinatario del buzón **💡 Mejoras**. |
| `PUBLIC_BASE_URL` | — | URL pública usada en enlaces de verificación por correo. |
