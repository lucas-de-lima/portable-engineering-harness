# Provider Live Setup & Verification Runbook (Native Windows)

This runbook records reproducible installation, configuration, failure modes, and live smoke-test steps for external Harness providers on **Native Windows + Docker Desktop**.

---

## 1. OmniRoute (`model_gateway`)

### Requirements & Non-Obvious Caveat
- **Two-layer authentication:** Even when upstream provider keys (e.g., NVIDIA NIM) are configured inside the OmniRoute dashboard, **OmniRoute itself requires its own local gateway API key** (`Authorization: Bearer <OMNIROUTE_API_KEY>`) on `/v1/models` and `/v1/chat/completions`.
- **Failure observed without local key:** `GET http://localhost:20128/v1/models` returns `401 Unauthorized` while `GET /api/health` returns `200 OK`.
- **Where to get the key:** Generate/copy it in the OmniRoute dashboard (`http://localhost:20128/home` -> API Keys / Settings) and supply it via `OMNIROUTE_API_KEY` (never commit the key).

### Reproducible Smoke Test (PowerShell)
```powershell
# 1. Health check (no auth required)
Invoke-WebRequest -Uri "http://localhost:20128/api/health" -UseBasicParsing

# 2. List models (requires OMNIROUTE_API_KEY)
$headers = @{ Authorization = "Bearer $env:OMNIROUTE_API_KEY" }
(Invoke-RestMethod -Uri "http://localhost:20128/v1/models" -Headers $headers).data | Select-Object -First 10 -ExpandProperty id

# 3. Smoke completion call
$body = @{
  model = "openrouter/nvidia/nemotron-3.5-lightning:free"
  messages = @(@{ role = "user"; content = "Reply with exactly: OMNIROUTE_SMOKE_OK" })
  max_tokens = 32
} | ConvertTo-Json -Depth 4
Invoke-RestMethod -Uri "http://localhost:20128/v1/chat/completions" -Method Post -Headers ($headers + @{"Content-Type"="application/json"}) -Body $body
```

### Observed Result (2026-12-17)
- `/api/health`: HTTP 200 `{"status":"ok"}`
- `/v1/models`: HTTP 200 (listed `NVIDIA-Coding`, `openrouter/nvidia/nemotron-3.5-lightning:free`, etc.)
- `/v1/chat/completions`: HTTP 200 (`model: nvidia/nemotron-3.5-lightning:free`)

---

## 2. ai-memory (`akitaonrails/ai-memory`, `memory`)

### Architecture Mode Used
- **Mode:** Scenario B (**Native Windows wrapper + Docker Desktop server**) from `akitaonrails/ai-memory` `docs/windows.md`.
- **Dashboard Web UI:** `http://127.0.0.1:49374/web` (note: `/` returns 404; `--enable-web` mounts the UI at `/web`).
- **LLM:** `openai-compat` routed through **OmniRoute** (`http://host.docker.internal:20128/v1`), default model alias `auto/coding:free`.
- **Embeddings:** `local` (`all-MiniLM-L6-v2`, 384d on CPU — private, zero-cost, no external embedding API needed).
- **Loopback & Auth:** Bound to `127.0.0.1:49374:49374`. Currently `auth: none` on loopback; set `AI_MEMORY_AUTH_TOKEN` on the container if authentication is desired.

### Reproducible Installation (PowerShell)
```powershell
# 1. Install Windows wrapper into $HOME\bin with SHA-256 verification
$UserBin = "$HOME\bin"
New-Item -ItemType Directory -Force $UserBin | Out-Null
$ReleaseBase = "https://github.com/akitaonrails/ai-memory/releases/latest/download"
$WrapperAssets = @{ "ai-memory.ps1" = "ai-memory-wrapper.ps1"; "ai-memory.cmd" = "ai-memory-wrapper.cmd" }
foreach ($Entry in $WrapperAssets.GetEnumerator()) {
    Invoke-WebRequest -Uri "$ReleaseBase/$($Entry.Value)" -OutFile "$UserBin\$($Entry.Key)"
    Invoke-WebRequest -Uri "$ReleaseBase/$($Entry.Value).sha256" -OutFile "$UserBin\$($Entry.Key).sha256"
    $Expected = ((Get-Content "$UserBin\$($Entry.Key).sha256" -Raw) -split '\s+')[0]
    $Actual = (Get-FileHash "$UserBin\$($Entry.Key)" -Algorithm SHA256).Hash.ToLower()
    if ($Actual -ne $Expected.ToLower()) { throw "Checksum mismatch for $($Entry.Value)" }
    Remove-Item "$UserBin\$($Entry.Key).sha256"
}
Get-ChildItem "$UserBin\ai-memory.*" | Unblock-File

# 2. Start server container (LLM via OmniRoute + local CPU embeddings)
# Prerequisite: $env:OMNIROUTE_API_KEY must be set to your local OmniRoute API key.
docker run -d --name ai-memory --restart unless-stopped `
  -p 127.0.0.1:49374:49374 `
  -v ai-memory-data:/data `
  -e AI_MEMORY_LLM_PROVIDER=openai-compat `
  -e AI_MEMORY_LLM_BASE_URL=http://host.docker.internal:20128/v1 `
  -e AI_MEMORY_LLM_MODEL=auto/coding:free `
  -e LLM_API_KEY=$env:OMNIROUTE_API_KEY `
  -e AI_MEMORY_EMBEDDING_PROVIDER=local `
  akitaonrails/ai-memory:latest

# 3. Verify server, dashboard, and round-trip
ai-memory status
# Open http://127.0.0.1:49374/web in browser

# 4. Wire MCP to your agent (agent-agnostic; pick your client)
# Supported clients include: antigravity-cli, codex, claude-code, cursor, gemini-cli, open-code, etc.
ai-memory install-mcp --client antigravity-cli --apply

# 5. Lifecycle hooks (requires native Windows ai-memory.exe client)
irm https://github.com/akitaonrails/ai-memory/releases/latest/download/install.ps1 | iex
ai-memory.exe install-hooks --agent antigravity-cli --apply
# Note: replace `antigravity-cli` with your agent (`codex`, `claude-code`, `cursor`, `gemini-cli`, etc.).
# For agents without a conversation-end event (such as Antigravity), run:
# ai-memory.exe finalize-session --agent antigravity-cli
```

### How to Customize Later
- **Change LLM alias/model:** Replace `AI_MEMORY_LLM_MODEL=auto/coding:free` with any OmniRoute alias/combo (e.g. `auto/best-free`, `auto/chaos`, or a custom combo) and recreate the container keeping `-v ai-memory-data:/data`.
- **Change Embeddings:** Replace `AI_MEMORY_EMBEDDING_PROVIDER=local` with `openai-compat` + `AI_MEMORY_EMBEDDING_BASE_URL`, `AI_MEMORY_EMBEDDING_MODEL`, `AI_MEMORY_EMBEDDING_DIM` (note: switching embedding provider/dim requires `ai-memory embed --force`).

### Observed Result (2026-12-17)
- `ai-memory.cmd status` exited 0 (`3.7.5`, `llm: openai-compat/auto/coding:free`, `embedding: local/all-MiniLM-L6-v2 (384d)`).
- Dashboard `/web` returned `HTTP 200`.
- `install-mcp --client antigravity-cli --apply` updated `~/.gemini/config/mcp_config.json`.
- Native Windows client `ai-memory.exe` `3.7.5` installed to `C:\Users\Lucas\AppData\Local\Programs\ai-memory\ai-memory.exe`.
- `ai-memory.exe install-hooks --agent antigravity-cli --apply` staged 10 hook scripts and created `~/.gemini/config/hooks.json` and `~/.gemini/antigravity-cli/settings.json`.
- Round-trip `write-page` + `search` passed with `fts: pages 1/1` and `embeddings: 1 rows; 0 latest pages missing`.

---

## 3. Curated Skills (`matt-pocock` + `ecc`)

### Design Rule & Curation Rationale
- **Blueprint rule (`05_COMPONENT_INTEGRATION_CATALOG.md`):** Keep one canonical skill per capability (no overlapping duplicates) and do not install ECC's full catalog by default.
  - **`matt-pocock` (v1.3.2, MIT) as canonical methodology base:** Blueprint explicitly named `tdd`, `code-review`, `codebase-design`, `diagnosing-bugs`, `domain-modeling`, `grill-with-docs`, `improve-codebase-architecture`, and `retro`.
  - **Practical additions from `matt-pocock`:** Added `grill-me` (initial alignment) and `to-spec` (spec generation) to cover early discovery/specification steps.
  - **Practical selection from `ecc` (v2.2.3, MIT):** Selected 7 stack-agnostic complementary skills (`agent-security-hardening`, `api-design`, `architecture-decision-records`, `backend-patterns`, `change-impact`, `brownfield-retrospective`, `agent-eval`). Stack-specific ECC skills (e.g., `angular-developer`, `bengali-nlp`, `cisco-ios-patterns`) and ECC hooks/rules/scaffolds were intentionally excluded to keep the core portable and avoid conflicts with `ai-memory` hooks.
- Registry: `config/skills-registry.v1.json` (git-tracked).
- Local source clones: `.harness-local/skills-sources/` (git-ignored).

### Reproducible Setup (PowerShell)
```powershell
$dir = ".harness-local/skills-sources"
New-Item -ItemType Directory -Force $dir | Out-Null
git clone --depth 1 https://github.com/mattpocock/skills.git "$dir/matt-pocock"
git clone --depth 1 https://github.com/affaan-m/ECC.git "$dir/ecc"
```

---

## 4. GitHub Spec Kit (`spec-kit`)

### Design Rule
- Adopt Spec Kit's artifact structure (`constitution`, `spec`, `plan`, `tasks`, `checklist`) mapped onto Harness canonical directories (`decisions/`, `backlog/architecture/`, `engineering/`, `backlog/tasks/`, `qa/`).
- **No competing pipeline:** `duplicate_status_authority: false` (Harness remains the sole source of pipeline/stage status).
- Config: `config/spec-kit-mapping.v1.json` (pinned commit `ef49c03881f773da55019f50bc41156a6334ec43`, MIT).

### Reproducible Setup (PowerShell)
```powershell
git clone --depth 1 https://github.com/github/spec-kit.git .harness-local/spec-kit
```

---

## 5. Anthropic Publications (`anthropic-publications`)

### Design Rule
- Official published sources only, citation/metadata-driven (no bulk scraping).
- Config: `config/anthropic-publications.v1.json` (curated from `SOURCE_CATALOG.md`, `licenseScope: public-official-reference`).

---

## 6. OpenTelemetry & Arize Phoenix (`opentelemetry` + `phoenix`)

### Design Rule
- Both are optional for target projects (toggleable during onboarding); Harness always retains local trace fallback with secret redaction.
- **OpenTelemetry** emits OTLP/HTTP (`application/x-protobuf`) traces; **Arize Phoenix** receives and displays them on `http://127.0.0.1:6006/`.
- **Non-obvious caveat:** Phoenix's latest Docker image returns `401 Unauthorized` on `/v1/traces` unless `PHOENIX_ENABLE_AUTH=false` is set for local loopback (enable auth if exposed beyond `127.0.0.1`).

### Reproducible Setup (PowerShell)
```powershell
docker run -d --name phoenix --restart unless-stopped `
  -p 127.0.0.1:6006:6006 -p 127.0.0.1:4317:4317 `
  -v phoenix-data:/root/.phoenix `
  -e PHOENIX_ENABLE_AUTH=false `
  arizephoenix/phoenix:latest
```

### Observed Result (2026-12-17)
- `GET http://127.0.0.1:6006/` -> HTTP 200.
- `POST http://127.0.0.1:6006/v1/traces` (`application/x-protobuf`) -> HTTP 200.

---

## 7. Harness² (`harness2`)

### Design Rule & Platform Caveat
- **Source:** `https://github.com/google-research/harness2` (pinned commit `6868817518876de8fd170c6a8354daca273b6191`, Apache-2.0).
- **Isolation:** Must run only in an isolated Linux + Python 3.12 evaluation host/container with segregated credentials (`createHarness2EvaluationProposal` enforces `isolatedHost: true` and `dataScope: "synthetic" | "public"`).
- **Non-obvious Windows caveat:** Do not mount a Windows CRLF checkout into the Linux container (CRLF breaks fixture SHA-256 checks and `.sh` runner scripts). Clone inside the Linux container (or use `git -c core.autocrlf=false`).

### Reproducible Isolated Smoke Test (Docker)
```powershell
docker run --rm python:3.12-slim bash -c "apt-get update -qq && apt-get install -y -qq git >/dev/null && git clone --depth 1 https://github.com/google-research/harness2.git /tmp/h2 && cd /tmp/h2 && pip install --no-cache-dir -q -e . pytest && pytest -q && harness2-demo --output /tmp/h2-demo --k 2"
```

### Observed Result (2026-12-17)
- `pytest -q`: `70 passed, 73 subtests passed`.
- `harness2-demo --output /tmp/h2-demo --k 2`: `2 tasks completed; 0 failed` (`ledger-1`, `ledger-2`).

---

## 8. CodeGraph (`@colbymchenry/codegraph`)

### Design Rule
- Must be installed globally on `PATH` (do not rely on `npx` temporary cache).

### Reproducible Setup (PowerShell)
```powershell
npm install -g @colbymchenry/codegraph
codegraph --version
```

### Observed Result (2026-12-18)
- `Get-Command codegraph` resolved to `C:\Users\Lucas\AppData\Roaming\npm\codegraph.ps1`.
- `codegraph --version` returned `1.6.7`.
