# CRM Compact.Jr — Guia de Deploy em Servidor Único

Documento de implantação completa do **CRM Compact.Jr** em servidor próprio (Frontend, API, PostgreSQL, fotos e arquivos em um único host).

## Arquitetura

| Componente | Tecnologia | Observação |
|---|---|---|
| Proxy / TLS | Caddy 2 (ou Nginx no host) | Termina HTTPS (`80`/`443`) no domínio |
| Frontend | React + Vite + Nginx | Proxy `/api` → `api:3333` e serve `/uploads/avatars` |
| API | Node.js + Express + Prisma | Auth JWT (`HttpOnly` cookie), Playwright (Termômetro), uploads |
| Banco | PostgreSQL 17 (`postgres_data`) | Rede interna Docker, sem porta pública |
| Arquivos | Volume `uploads_data` | `avatars/` públicos (15 MB) e `arquivos/` privados (25 MB) |

---

## 1. Pré-requisitos no servidor

- Linux (Ubuntu/Debian/Fedora) com Docker Engine + Docker Compose v2
- DNS do domínio (ex.: `crm.seudominio.com.br`) apontando para o IP do servidor
- Firewall liberando apenas portas `22` (SSH), `80` (HTTP) e `443` (HTTPS)
- Recomendado: **mínimo 2 GB RAM (ideal 4 GB)** + **2 GB de swap**, devido ao Chromium usado pelo job do Termômetro MEJ

---

## 2. Configuração inicial

A branch utilizada em produção no servidor é a **`production`** (um `git clone` sem `-b` cai na branch `main`):

```bash
git clone -b production https://github.com/CompActJr/CRM.git
cd CRM
cp .env.example .env
```

*(Caso o repositório já tenha sido clonado em outra branch, altere com `git fetch origin && git checkout production && git pull origin production`.)*

Gere um segredo JWT forte e ajuste o `.env`:

```bash
openssl rand -hex 32
```

Campos principais no `.env` (consulte o `.env.example` para todos os defaults):

| Variável | Descrição | Exemplo |
|---|---|---|
| `POSTGRES_PASSWORD` | Senha do PostgreSQL local | `senha-forte-aqui` |
| `JWT_SECRET` | Segredo para assinar tokens JWT | saída do `openssl rand -hex 32` |
| `COOKIE_SECURE` | Flag `Secure` do cookie de sessão (`auto`, `true`, `false`) | `auto` |
| `TRUST_PROXY` | Confia nos headers de proxy (`X-Forwarded-Proto`) | `1` |
| `DOMAIN` | Domínio público do CRM (obrigatório no `.env` ao validar `docker-compose.yml`) | `crm.seudominio.com.br` |
| `FRONTEND_BIND` | Bind do Nginx do frontend | `127.0.0.1:8080` (atrás do Caddy/Nginx) ou `8080` |
| `VITE_API_URL` | Base da API embutida no build do frontend | `/api` |
| `CORS_ORIGIN` | Origem permitida na API | `https://crm.seudominio.com.br` |
| `MAX_AVATAR_SIZE_MB` | Limite para fotos de perfil | `15` |
| `MAX_FILE_SIZE_MB` | Limite para arquivos (propostas e contratos) | `25` |
| `PRISMA_CONNECTION_LIMIT` | Limite de conexões do pool do Prisma | `30` |
| `PORTAL_BJ_EMAIL` / `PORTAL_BJ_SENHA` | Credenciais do Portal Brasil Júnior (se vazios, desativa o job do Termômetro) | *(opcional)* |
| `PORTAL_BJ_URL` / `PORTAL_BJ_ANO` | URL e ano-alvo do Termômetro MEJ (**atualizar na virada de ano**) | `...&year=2026` / `2026` |
| `PORTAL_BJ_CRON` | Expressão cron do Termômetro (horário de Brasília) | `0 7,19 * * *` |
| `TELEGRAM_BOT_TOKEN` | Token do bot para envio do resumo diário | *(opcional)* |
| `RESUMO_DIARIO_CRON` | Expressão cron do resumo diário (horário de Brasília) | `0 8 * * *` |

> **Atenção:** Se estiver acessando por HTTP sem ser `localhost` (por ex., IP direto em rede interna), defina `COOKIE_SECURE=false` para o navegador aceitar o cookie de sessão; em produção com HTTPS (`Caddy` ou Nginx com TLS), mantenha `COOKIE_SECURE=auto` ou `true` com `TRUST_PROXY=1`.

---

## 3. Subir em produção com HTTPS automático (Caddy)

```bash
docker compose --profile https up -d --build
```

O container `api` executa automaticamente `npx prisma migrate deploy` e `node prisma/ensureSeed.js` na inicialização.

- **Aplicação:** `https://crm.seudominio.com.br`
- **Healthcheck via proxy:** `https://crm.seudominio.com.br/api/health`

> Caso já utilize **Nginx no host** (em vez do container Caddy), suba sem o profile (`docker compose up -d --build`) e configure o vhost do host fazendo `proxy_pass http://127.0.0.1:8080;` com `client_max_body_size 30M;` e repasse de `X-Forwarded-Proto $scheme`.

### Atualizando o servidor após novas alterações

1. Gere um backup preventivo (`./scripts/backup-crm.sh`), principalmente quando houver novas migrations em `CRM-Backend/prisma/migrations/`.
2. Atualize a branch `production` e reconstrua **recriando** os containers (rodar apenas `docker compose build` não substitui os containers em execução):
   ```bash
   git fetch origin
   git checkout production
   git pull origin production
   docker compose --profile https up -d --build
   ```
   *(Sem Caddy, remova `--profile https`. Se suspeitar de cache antigo de build, use `docker compose --profile https build --no-cache api frontend && docker compose --profile https up -d --force-recreate`.)*
3. Confira o status (`STATUS` recém-criado), os logs e o healthcheck:
   ```bash
   docker compose ps
   docker compose logs --tail=60 api frontend
   curl -fsS https://crm.seudominio.com.br/api/health
   ```
4. No navegador, execute um hard refresh (`Ctrl+Shift+R`) após atualizar o frontend, pois o `nginx.conf` do container não envia `Cache-Control: no-cache` para `/index.html`.

### Usuário administrador padrão (instalação limpa)

- **E-mail:** `admin@empresa.com`
- **Senha:** `123456` *(altere imediatamente após o primeiro acesso)*

---

## 4. Migrar banco e fotos existentes do Supabase

Se você já possui dados e fotos de perfil no Supabase:

```bash
chmod +x scripts/migrate-from-supabase.sh scripts/backup-crm.sh
SUPABASE_DIRECT_URL="postgresql://postgres.<ref>:<senha>@aws-0-sa-east-1.pooler.supabase.com:5432/postgres" \
  ./scripts/migrate-from-supabase.sh
docker compose --profile https up -d --build
```

O script exporta o schema `public` do Supabase, restaura no Postgres local, alinha o histórico de migrations do Prisma e baixa as fotos do Supabase Storage para `/app/uploads/avatars/`, atualizando `usuario.avatar_url`.

---

## 5. Backups automáticos (banco + uploads para Google Drive)

O script `scripts/backup-crm.sh` gera o dump do PostgreSQL (`crm_db_*.dump`), compacta o volume `uploads_data` (`crm_uploads_*.tar.gz`), aplica retenção local (`RETENTION_DAYS`, padrão 14 dias) e sincroniza com o Google Drive se `RCLONE_REMOTE` estiver definido no `.env`.

### Configurar o Google Drive no servidor (`rclone`)

1. Instale o `rclone` no servidor (`curl https://rclone.org/install.sh | sudo bash`) e no seu computador pessoal.
2. No servidor, rode `rclone config`, crie um remote chamado `gdrive`, escolha **Google Drive** (`drive`) e selecione **`n`** na pergunta sobre abrir navegador automático.
3. No seu computador pessoal (com navegador), rode `rclone authorize "drive"`, faça login na conta Google e cole o token JSON gerado de volta no terminal do servidor.
4. Teste a conexão no servidor:
   ```bash
   rclone lsd gdrive:
   ```
5. Adicione no `.env` do servidor (informe `RCLONE_CONFIG` caso o `cron` rode com outro usuário):
   ```env
   RCLONE_REMOTE=gdrive:backups/crm
   RCLONE_CONFIG=/home/seu-usuario/.config/rclone/rclone.conf
   ```

### Agendar execução diária (`cron`)

Agende no `crontab -e` do servidor para rodar diariamente às 03:00:

```cron
0 3 * * * /caminho/para/CRM/scripts/backup-crm.sh >> /var/log/crm-backup.log 2>&1
```

### Como restaurar um backup (banco + uploads)

Caso precise restaurar um backup gerado pelo `backup-crm.sh` em `backups/`:

1. Pare a API para evitar gravações concorrentes durante a restauração:
   ```bash
   docker compose stop api
   ```
2. Restaure o dump do PostgreSQL (`crm_db_YYYY-MM-DD_HHMMSS.dump`):
   ```bash
   set -a && source .env && set +a
   docker compose exec -T postgres pg_restore \
     -U "${POSTGRES_USER:-postgres}" \
     -d "${POSTGRES_DB:-crm}" \
     --clean \
     --if-exists \
     --no-owner \
     --no-acl < backups/crm_db_YYYY-MM-DD_HHMMSS.dump
   ```
3. Restaure os arquivos de `/app/uploads` (`crm_uploads_YYYY-MM-DD_HHMMSS.tar.gz`):
   ```bash
   docker compose run --rm --no-deps -T \
     -v "$(pwd)/backups:/backup" \
     --entrypoint sh api \
     -c "rm -rf /app/uploads/* && tar -xzf /backup/crm_uploads_YYYY-MM-DD_HHMMSS.tar.gz -C /app/uploads"
   ```
4. Suba novamente a stack (aplicando eventuais migrations pendentes):
   ```bash
   docker compose --profile https up -d
   ```

---

## 6. Troubleshooting e manutenção

- **Conferir containers e logs de boot/migrations:**
  ```bash
  docker compose ps
  docker compose logs --tail=80 api frontend
  ```
- **Erro de collation no `template1` em `postgres:17-alpine` ao rodar `prisma migrate deploy`:**
  Se aparecer `ERROR: template database "template1" has a collation version, but no actual collation version could be determined` (comum após troca de versão da imagem Alpine/glibc ou restauração de volume), atualize a versão de collation no PostgreSQL e reinicie a `api`:
  ```bash
  set -a && source .env && set +a
  docker compose exec -T postgres psql -U "${POSTGRES_USER:-postgres}" -d postgres -c "ALTER DATABASE template1 REFRESH COLLATION VERSION;"
  docker compose exec -T postgres psql -U "${POSTGRES_USER:-postgres}" -d postgres -c "ALTER DATABASE \"${POSTGRES_DB:-crm}\" REFRESH COLLATION VERSION;"
  docker compose restart api
  ```
- **Limpeza de imagens antigas no VPS:** builds frequentes (especialmente da imagem `api`, que inclui Chromium) acumulam camadas sem uso. Limpe periodicamente imagens órfãs:
  ```bash
  docker image prune -f
  ```
