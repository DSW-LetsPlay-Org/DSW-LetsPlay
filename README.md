# Let's Play

![React](https://img.shields.io/badge/React-19.3-61DAFB?logo=react&logoColor=white)
![Express](https://img.shields.io/badge/Express-5.3-000000?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-6.19-2D3748?logo=prisma&logoColor=white)
![i18n](https://img.shields.io/badge/i18n-ES%20%7C%20EN-8F4F4F)
![Tests](https://img.shields.io/badge/Backend%20Tests-552%20passing-2EA44F)

**Let's Play** is a full-stack social network built for gamers to share posts, organize public and private communities, match with compatible teammates (LFG), chat in real time, and keep spaces safe through automated moderation and role-based administration.

---

## Why Let's Play?

- **Gamer Profiles & Personal Library:** Customizable display name, bio, avatar upload (magic-byte validated), and a curated library of 1–5 catalog videogames persisted in PostgreSQL (`UserVideogames`), plus user reviews and basic stats.
- **Communities & Rules:** Create and manage `PUBLIC` or `PRIVATE` communities linked to 1–5 videogames, publish community posts, and handle private join requests (submit, cancel, accept, reject).
- **Rich Social Feed & Content:** Posts tied to catalog videogames, comments, reactions, polls, spoiler tags, global omnibox search with filters, and user/videogame recommendations.
- **LFG & Real-Time Messaging:** Welcome preference survey feeding compatible-player matching, LFG squad posts tied to the authenticated user, one-click direct contact via WebSocket/HTTP private messaging, and unified real-time notifications.
- **Automated & Human Moderation:** Deterministic spam/flood and toxicity/evasion filter, user reports, 24h grace-period content removal with appeals, persisted `USER` / `MODERATOR` / `ADMIN` database roles managed from `/admin`, and temporary account suspensions.
- **Accessible & Bilingual:** Full Spanish/English (`es` / `en`) internationalization and dark/light themes meeting WCAG AA contrast.

---

## Project Structure

```text
DSW-LetsPlay/
├── apps/
│   ├── backend/          # Express 5 REST API, WebSocket hub, Prisma ORM, and node:test suite
│   └── frontend/         # React 19 + Vite SPA (ES/EN i18n, Dark/Light themes)
├── database/             # Canonical PostgreSQL DDL, incremental migrations, seeds, and backup scripts
├── deploy/               # Dockerfiles, Nginx reverse-proxy config, and deployment notes
├── docs/                 # Architecture, UML/WAE, requirements, QA reports, and user/admin manuals
├── AGENTS.md             # Code style and repository conventions
└── docker-compose.yml    # Full-stack containerized setup (PostgreSQL + Backend + Nginx + optional tunnel)
```

---

## Getting Started

### Option 1: Local Development (PostgreSQL in Docker + Vite/Node)

**Prerequisites:** Node.js 22+, Docker Desktop, and Bash (Git Bash on Windows).

1. **Clone the repository and start the database:**
   ```bash
   git clone https://github.com/DSW-LetsPlay-Org/DSW-LetsPlay.git
   cd DSW-LetsPlay
   ./database/init-db.sh
   ./database/migrate-db.sh
   ./database/seed-db.sh
   ```

2. **Configure and start the backend (`http://localhost:3001`):**
   ```bash
   cd apps/backend
   npm install
   npx prisma generate
   node --env-file=.env src/server.js
   ```

3. **Configure and start the frontend (`http://localhost:5173`):**
   ```bash
   cd apps/frontend
   npm install
   npm run dev
   ```

4. **Grant initial administrator access (optional, after registering an account):**
   ```bash
   cd apps/backend
   npm run grant-role -- <username> ADMIN
   ```
   Once signed in as an `ADMIN`, open `/admin` → **Team & sanctions** (`Equipo y sanciones`) to promote/demote moderators or manage temporary suspensions directly from the UI.

### Option 2: Production / Staging with Docker Compose

1. Copy `.env.example` to `.env` at the repository root and set strong database passwords plus `CORS_ORIGIN`:
   ```bash
   cp .env.example .env
   ```
2. Build and start the stack:
   ```bash
   docker compose up -d --build
   ```
   See [deploy/README.md](deploy/README.md) for reverse-proxy and Cloudflare Tunnel options.

---

## Verification & Quality Checks

- **Backend unit & integration tests (`node:test`):**
  ```bash
  cd apps/backend
  npm test
  ```
- **Frontend lint & production build:**
  ```bash
  cd apps/frontend
  npm run lint && npm run build
  ```

---

## Documentation & Support

| Resource | Description |
|---|---|
| [Installation & Execution Manual](docs/1.6.1.ManualInstalacionYEjecucion.md) | Step-by-step environment, database, and runtime setup |
| [User & Administration Manual](docs/1.6.2.ManualDeUsuarioYAdministracion.md) | End-user guide and `/admin` moderation workflows |
| [Architecture & Integration](docs/1.3.1.Arquitectura.md) | System architecture, module boundaries, and data flow |
| [UML/WAE & Data Structure](docs/1.5.9.EspecificacionUMLWAEEstructuraDatos.md) | Class/sequence models and 29-table PostgreSQL schema |
| [Backups & Error Logging](docs/1.5.8.CopiasSeguridadYRegistroErrores.md) | `backup-db.sh`, `restore-db.sh`, and rotating JSON error logs |
| [Database Scripts Reference](database/README.md) | Helper scripts for migrations, `psql`, seeding, and backups |

For bug reports or feature questions, open an issue in the repository tracker.

---

## Maintainers & Contributing

Maintained by the **DSW-LetsPlay** engineering team (**Gabriel Antonio González López**, **Leonardo Daniel Ortega Teoba**, and **Seth**).

Contributions are welcome via feature/fix branches (`feat/*`, `fix/*`, `docs/*`) opened against `main`:
1. Follow the repository conventions and coding style in [AGENTS.md](AGENTS.md) and [docs/EstandarDeCodigo.md](docs/EstandarDeCodigo.md).
2. Keep Spanish and English (`apps/frontend/src/i18n/es.js` and `en.js`) in 100% key parity.
3. Ensure `npm test` (backend) and `npm run lint && npm run build` (frontend) pass before opening a pull request.
