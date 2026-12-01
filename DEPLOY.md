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

```bash
git clone https://github.com/PabloAntonioCorrea/CRM_Projeto-Integrador.git
cd CRM_Projeto-Integrador
cp .env.example .env
```

Gere um segredo JWT forte e ajuste o `.env`:

```bash
openssl rand -hex 32
```

Campos principais no `.env`:

| Variável | Descrição | Exemplo |
|---|---|---|
| `POSTGRES_PASSWORD` | Senha do PostgreSQL local | `senha-forte-aqui` |
| `JWT_SECRET` | Segredo para assinar tokens JWT | saída do `openssl rand -hex 32` |
| `DOMAIN` | Domínio público do CRM | `crm.seudominio.com.br` |
| `FRONTEND_BIND` | Bind do Nginx do frontend | `127.0.0.1:8080` (atrás do Caddy/Nginx) ou `8080` |
| `VITE_API_URL` | Base da API no build do frontend | `/api` |
| `CORS_ORIGIN` | Origem permitida | `https://crm.seudominio.com.br` |
| `MAX_AVATAR_SIZE_MB` | Limite para fotos de perfil | `15` |
| `MAX_FILE_SIZE_MB` | Limite para arquivos (`.pdf`, `.txt`, `.docx`) | `25` |

---

## 3. Subir em produção com HTTPS automático (Caddy)

```bash
docker compose --profile https up -d --build
```

O container `api` executa automaticamente `npx prisma migrate deploy` e `node prisma/ensureSeed.js` na inicialização.

- **Aplicação:** `https://crm.seudominio.com.br`
- **Healthcheck via proxy:** `https://crm.seudominio.com.br/api/health`

> Caso já utilize **Nginx no host** (em vez do container Caddy), suba sem o profile (`docker compose up -d --build`) e configure o vhost do host fazendo `proxy_pass http://127.0.0.1:8080;` com `client_max_body_size 30M;` e repasse de `X-Forwarded-Proto $scheme`.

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
