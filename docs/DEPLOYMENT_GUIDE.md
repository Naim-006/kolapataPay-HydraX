# Deployment & Local Operations Guide — CHA-BAGAN OPS AI

---

## 1. Machine Constraints (8 GB RAM)

Target workstation: Windows 11, Intel Core i5-13420H, NVIDIA RTX 3050, **8 GB RAM**.
To avoid Docker memory exhaustion during normal development:
- **Dev Mode:** Run **only `postgres`** in Docker (`mem_limit: 256m`). Run FastAPI, Worker, and Next.js natively.
- **Full Demo / HA / OTel Mode:** Enable `core` and/or `observability` Docker Compose profiles on demand.

---

## 2. Local Development Startup (Windows PowerShell)

```powershell
# 1. Activate Python 3.12 virtual environment
.\.venv\Scripts\Activate.ps1

# 2. Ensure .env exists (copy from .env.example and set LLM_API_KEY if testing live LLM)
Copy-Item .env.example .env

# 3. Start PostgreSQL 16 only
docker compose up -d postgres

# 4. Run database migrations (use python -m alembic on Windows if App Control blocks alembic.exe)
.\.venv\Scripts\python.exe -m alembic upgrade head

# 5. Terminal 1: Start FastAPI backend
.\.venv\Scripts\python.exe -m uvicorn backend.entrypoints.api:app --reload --port 8000

# 6. Terminal 2: Start Transactional Outbox worker
py -3.12 -m backend.entrypoints.worker

# 7. Terminal 3: Start Next.js frontend
cd frontend; npm run dev
```

---

## 3. Docker Compose Profiles

### `core` Profile (R17 High Availability)
Starts: `postgres` (256m), `api-1` (256m), `api-2` (256m), `worker` (256m), `nginx` (64m, port `8080`).
```powershell
docker compose --profile core up -d --build
```
Access load-balanced API at `http://localhost:8080/healthz` and `http://localhost:8080/readyz`.

### `observability` Profile (R7 & R13)
Starts: `otel-collector` (384m, ports `4317`, `4318`, `8889`), `prometheus` (384m, `9090`), `loki` (384m, `3100`), `tempo` (384m, `3200`).
```powershell
docker compose --profile core --profile observability up -d
```

### Shutdown & Cleanup
```powershell
docker compose --profile core --profile observability down
```
