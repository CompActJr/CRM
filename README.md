# CRM CompAct.Jr

Sistema de CRM self-hosted para gestão comercial completa: leads, negócios, funil de vendas (kanban com drag-and-drop), histórico de etapas e responsáveis, tarefas, interações, propostas com múltiplos anexos, metas comerciais com integração ao Termômetro MEJ, resumo diário via Telegram e relatórios em PDF/Excel.

![Demonstração do CRM CompAct.Jr](./assets/demo.gif)

## Créditos e evolução do projeto

Este projeto tem como base o CRM acadêmico criado originalmente por **Pablo Antonio Correa** no Projeto Integrador:
- **Projeto original:** [github.com/PabloAntonioCorrea/CRM_Projeto-Integrador](https://github.com/PabloAntonioCorrea/CRM_Projeto-Integrador.git)

A partir dessa base inicial, **esta versão mantida pela CompAct Jr** evoluiu para uma arquitetura self-hosted consideravelmente mais complexa e robusta, incorporando:
- Stack containerizada completa com **Docker Compose**, **Nginx** e **Caddy** (HTTPS/TLS automático).
- Autenticação via **JWT em cookies `HttpOnly`**, controle de perfil (`Administrador` / `Usuario`) e armazenamento local persistente para avatares públicos e arquivos privados autenticados (propostas e contratos).
- Funil híbrido de **Leads e Negócios** (`Mapeamento` → `Entrada de Contato` → `Diagnóstico` → `Proposta` → `Negociação` → `Pós Venda`), com histórico auditável de etapas e responsáveis, motivos de perda/desqualificação cadastráveis, tag `Sem retorno`, alerta de cadência, gestão de nichos com sinônimos e visualização dedicada de **Contrato**.
- Importação de leads em `.xlsx` / `.csv` com planilha-modelo atualizada e validação por cidade/UF e nicho.
- **Módulo de Metas Comerciais** com sincronização automática do **Termômetro MEJ (Portal Brasil Júnior)** via **Playwright + Chromium**.
- **Jobs agendados (`node-cron`)** para sincronização periódica e envio de **resumo diário no Telegram**.
- **Relatórios gerenciais e propostas** (conversão por origem e canal de prospecção, desqualificações, gargalos por etapa, perdas e metas) com exportação em **PDF** e **Excel**, além de backup automatizado e migração a partir do Supabase.

---

## Stack tecnológica

| Camada | Tecnologias |
|---|---|
| **Frontend** | React, Vite, `@dnd-kit/core`, `lucide-react`, Nginx |
| **Backend (API)** | Node.js 20 (ESM), Express 5, Prisma ORM 6, JWT (`bcryptjs`), `multer`, `node-cron`, `pdfkit`, `exceljs`, Playwright + Chromium |
| **Banco de Dados** | PostgreSQL 17 (`postgres:17-alpine`) |
| **Proxy / TLS** | Nginx (proxy `/api` e mídia pública) e Caddy 2 (HTTPS opcional via profile `https`) |
| **Armazenamento** | Volumes Docker locais (`postgres_data`, `uploads_data`, `caddy_data`, `caddy_config`) |

---

## Organização do projeto, pipeline e containers

### Estrutura de diretórios

```text
CRM/
├── CRM-Backend/                 # API REST (Express + Prisma + Jobs + Uploads)
│   ├── prisma/
│   │   ├── schema.prisma        # Modelos PostgreSQL (Prisma)
│   │   ├── migrations/          # Histórico oficial de migrations
│   │   ├── ensureSeed.js        # Seed idempotente executado no boot do container
│   │   ├── seed.js              # Seed para desenvolvimento local
│   │   └── seedDemo.js          # Seed de demonstração
│   ├── src/
│   │   ├── config/              # Constantes, variáveis e mensagens de erro
│   │   ├── controllers/         # Camada HTTP
│   │   ├── jobs/                # Agendadores (Termômetro MEJ e Resumo Diário)
│   │   ├── lib/                 # Prisma Client, storage local e transações
│   │   ├── middleware/          # Auth JWT e tratamento global de erros
│   │   ├── providers/           # Integrações externas (Telegram, Portal BJ)
│   │   ├── routes/              # Definição das rotas da API
│   │   ├── services/            # Regras de negócio
│   │   └── utils/               # PDF, Excel, mappers e helpers
│   ├── Dockerfile               # Node 20 Alpine + Chromium (Playwright) + Prisma
│   └── docker-entrypoint.sh     # Prepara uploads, roda migrations/seed e inicia API
├── CRM-Frontend/                # SPA React + Vite servida pelo Nginx
│   ├── src/
│   │   ├── components/          # Componentes reutilizáveis (funil, modais, layout)
│   │   ├── screens/             # Telas do sistema
│   │   ├── services/            # Cliente HTTP (apiClient) e chamadas à API
│   │   └── utils/               # Navegação, formatação e helpers de drag-and-drop
│   ├── Dockerfile               # Multi-stage build (Vite -> Nginx Alpine)
│   └── nginx.conf               # Proxy /api/ -> api:3333 e entrega de /uploads/avatars/
├── CRM-Tests/                   # Testes de saúde e carga em Python
├── assets/                      # Mídias de demonstração (demo.gif)
├── scripts/
│   ├── backup-crm.sh            # Backup diário (pg_dump + tar dos uploads + rclone)
│   └── migrate-from-supabase.sh # Migração de banco e avatares do Supabase
├── Caddyfile                    # Proxy reverso com HTTPS automático para o frontend
├── docker-compose.yml           # Orquestração dos containers e volumes
├── .env.example                 # Modelo de variáveis de ambiente para Docker/produção
└── DEPLOY.md                    # Guia detalhado de implantação em servidor único
```

### Arquitetura dos containers e fluxo de requisições

```text
Cliente (Browser)
   │
   ▼ (opcional em produção: profile "https")
[caddy]  (caddy:2-alpine, portas 80/443, TLS automático via Caddyfile)
   │
   ▼
[frontend]  (nginx:alpine, porta ${FRONTEND_BIND:-8080}:80)
   ├── /*                 ──▶ SPA React (estáticos compilados pelo Vite)
   ├── /uploads/avatars/  ──▶ Volume uploads_data (somente leitura)
   └── /api/*             ──▶ Proxy reverso para http://api:3333/
                                   │
                                   ▼
[api]  (node:20-alpine + Chromium, porta interna 3333)
   ├── Boot: docker-entrypoint.sh
   │     1. Cria/ajusta pastas em /app/uploads (avatars e arquivos)
   │     2. npx prisma migrate deploy
   │     3. node prisma/ensureSeed.js (sincroniza etapas e cria admin se vazio)
   │     4. npm start (Express + schedulers node-cron)
   ├── Persiste arquivos em /app/uploads (volume uploads_data)
   └── Conecta via rede interna Docker em postgres:5432
                                   │
                                   ▼
[postgres]  (postgres:17-alpine, healthcheck pg_isready)
   └── Persiste dados no volume postgres_data
```

---

## Regras de negócio e fluxos do sistema

### Funil comercial híbrido (Leads → Negócios)
1. **Etapas de Lead (`1` a `3`):** `Mapeamento` → `Entrada de Contato` → `Diagnóstico`.
   - Ao avançar para **Entrada de Contato**, registra-se a forma de contato (`Cold Call`, `Mensagem` com canal, `Presencialmente` ou `E-mail`).
   - Em **Entrada de Contato**, é exibido o aviso de tempo parado no fluxo de cadência, é possível marcar a tag **Sem retorno** (sinalizando disponibilidade de prospecção para toda a equipe) e voltar para **Mapeamento** mediante motivo obrigatório.
   - Ao avançar para **Diagnóstico**, são vinculados os contatos participantes, forma de prospecção, contato/formato de confirmação (`WhatsApp` ou `Ligação`) e cenário da empresa.
2. **Etapas de Negócio (`4` a `6`):** `Proposta` → `Negociação` → `Pós Venda`.
   - Um **Negócio** só pode ser criado a partir de leads que já estejam em **Diagnóstico** (ou superior), entrando inicialmente na etapa de **Proposta** (com valor estimado, possível data de início e faixa de investimento).
   - Em **Pós Venda**, o modal de fechamento solicita valor acordado, modalidade (`Presencial`, `Online` ou `Híbrido`), macroárea, escopo, perfil do lead e permite **anexar o contrato** imediatamente.
3. **Desqualificação e Perda:** Leads podem ser desqualificados (status `Inativo`) e negócios podem ser marcados como perdidos em qualquer etapa anterior a `Pós Venda`, sempre selecionando um **Motivo de perda**.
4. **Visão Geral e Aba Contrato:** Os detalhes de Leads e Negócios possuem a aba padrão **Visão Geral** com todos os campos de mapeamento e funil, e nos detalhes do negócio há a aba **Contrato** com visualização embutida (PDF/imagens/TXT), histórico de versões e propostas vinculadas.

### Cadastros administrativos (perfil `Administrador`)
- **Nichos:** cadastro gerenciável com suporte a sinônimos para evitar segmentos duplicados/variantes no cadastro de leads.
- **Cargos e Motivos de perda:** gerenciáveis diretamente pela interface por administradores.
- **Localidades:** validação padronizada de cidade/UF com extração assistida via link do Google Maps.

### Importação de planilhas de Leads (`.xlsx` e `.csv`)
- Na tela **Leads → Importar planilha**, use o botão **Baixar modelo** para obter a planilha no formato oficial, escolhendo entre os modos `upsert` (criar ou atualizar), `create_only` (somente novos) ou `update_only` (somente atualizar existentes).
- **Colunas suportadas:** `empresa`, `nome` *(obrigatória)*, `telefone`, `email`, `cidade`, `estado` *(UF)*, `origem_mapeamento`, `nicho`, `google_maps_url`, `anos_mercado`, `avaliacao_google_nota`, `avaliacao_google_destaque`, `horario_funcionamento`, `site_instagram`, `status`, `data_cadastro`, `responsavel` *(nome ou e-mail do usuário)* e `observacoes`.

### Relatórios gerenciais
- Exportação em **PDF** e **Excel**, cobrindo indicadores comerciais, perdas e desqualificações por período/motivo/etapa, análise de gargalos e tempo por lead/negócio, conversão por origem do mapeamento, conversão por canal de prospecção (Entrada de Contato e Diagnóstico), metas e Termômetro MEJ.

---

## Como rodar o projeto localmente

### Opção 1: Docker Compose (recomendada)

Subir toda a stack (PostgreSQL + API + Frontend) com um comando, a partir da raiz `CRM/`:

1. Crie o arquivo `.env` a partir do modelo:
   ```bash
   cp .env.example .env
   ```
   *(No PowerShell: `Copy-Item .env.example .env`)*

2. Ajuste no `.env` pelo menos as variáveis obrigatórias para uso local:
   - `POSTGRES_PASSWORD`: senha do banco local.
   - `JWT_SECRET`: chave secreta (gere com `openssl rand -hex 32`).
   - `DOMAIN=localhost`: necessário manter definido no `.env` por causa da validação da variável no serviço `caddy` do `docker-compose.yml`.
   - `FRONTEND_BIND=8080` (para expor na máquina local) e `CORS_ORIGIN=http://localhost:8080`.

3. Construa e suba os containers:
   ```bash
   docker compose up -d --build
   ```

4. Acesse no navegador:
   - **Aplicação:** `http://localhost:8080`
   - **Healthcheck da API:** `http://localhost:8080/api/health`
   - **Login inicial (banco limpo):** `admin@empresa.com` / `123456`

> Para deploy em servidor com domínio e HTTPS automático via Caddy (`--profile https`), backups com `rclone` e migração do Supabase, consulte o [DEPLOY.md](./DEPLOY.md).

---

### Opção 2: Desenvolvimento local (hot reload fora do Docker)

Ideal para editar Frontend e Backend com recarregamento automático.

#### 1. Banco PostgreSQL
Tenha um PostgreSQL 17 rodando localmente na porta `5432` com o banco `crm` criado, **ou** suba apenas o serviço `postgres` do Docker expondo a porta `127.0.0.1:5432:5432` (descomentando `ports:` em `docker-compose.yml`):
```bash
docker compose up -d postgres
```

#### 2. Backend (`CRM-Backend`)
```bash
cd CRM-Backend
npm ci
cp .env.example .env
```
Edite `CRM-Backend/.env` conferindo `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET` e `CORS_ORIGIN=http://localhost:5173`. Em seguida, aplique as migrations, popule os dados iniciais e inicie o servidor:

```bash
npx prisma generate
npx prisma migrate deploy
npm run db:seed
npm run dev
```
A API ficará disponível em `http://localhost:3333` (com watch automático via `node --watch`).

#### 3. Frontend (`CRM-Frontend`)
Em outro terminal:
```bash
cd CRM-Frontend
npm ci
npm run dev
```
O Vite iniciará em `http://localhost:5173` apontando por padrão para `http://localhost:3333` (via `VITE_API_URL` em [api.js](./CRM-Frontend/src/config/api.js)).

---

## Como atualizar o banco com o sistema já rodando

Os dados do PostgreSQL ficam persistidos no volume `postgres_data`, portanto recriar containers **não** apaga os dados.

### 1. Em ambiente Docker (produção ou local containerizado)

Antes de qualquer alteração estrutural em produção, gere um backup preventivo:
```bash
./scripts/backup-crm.sh
```

**Se houver novas migrations em `CRM-Backend/prisma/migrations/`:**
- **Ao atualizar a imagem da API** (`docker compose up -d --build api`), o `docker-entrypoint.sh` executa automaticamente:
  1. `npx prisma migrate deploy` (aplica somente migrations pendentes, sem perda de dados).
  2. `node prisma/ensureSeed.js` (garante etapas do funil sincronizadas sem sobrescrever usuários existentes).
- **Se os containers já estiverem no ar e você quiser aplicar manualmente** dentro do container em execução:
  ```bash
  docker compose exec api npx prisma migrate deploy
  docker compose exec api node prisma/ensureSeed.js
  ```

> **Atenção:** nunca execute `npm run db:reset` (`prisma migrate reset --force`) em ambiente com dados reais, pois esse comando apaga todas as tabelas e registros.

### 2. Em desenvolvimento local (criando novas alterações no schema)

1. Altere o arquivo [CRM-Backend/prisma/schema.prisma](./CRM-Backend/prisma/schema.prisma).
2. Crie e aplique a nova migration localmente:
   ```bash
   cd CRM-Backend
   npx prisma migrate dev --name descricao_da_mudanca
   ```
   *(Isso gera a pasta SQL versionada em `CRM-Backend/prisma/migrations/` e atualiza o Prisma Client.)*
3. Para inspecionar ou editar registros visualmente:
   ```bash
   npm run db:studio
   ```

---

## Como aplicar mudanças no código

### Quando o projeto está rodando via Docker

1. Baixe ou salve as alterações no repositório (ex.: `git pull`).
2. Reconstrua e recrie apenas os containers afetados (os volumes `postgres_data` e `uploads_data` são preservados):

   - **Alterações apenas no Frontend (`CRM-Frontend/`):**
     ```bash
     docker compose up -d --build frontend
     ```
   - **Alterações no Backend (`CRM-Backend/`) ou no `schema.prisma` / migrations:**
     ```bash
     docker compose up -d --build api
     ```
   - **Alterações em ambos, `docker-compose.yml`, `.env` ou `Caddyfile`:**
     ```bash
     # Local / atrás de proxy externo
     docker compose up -d --build

     # Produção com Caddy HTTPS
     docker compose --profile https up -d --build
     ```

3. Acompanhe os logs, valide o healthcheck após o rebuild e recarregue o navegador com cache limpo (`Ctrl+Shift+R`):
   ```bash
   docker compose ps
   docker compose logs -f api frontend
   curl -fsS http://localhost:8080/api/health
   ```

> **Dicas importantes:**
> - Rodar apenas `docker compose build` gera novas imagens mas **não** substitui os containers que já estão no ar; use sempre `up -d --build` (ou `--force-recreate`).
> - O [nginx.conf](./CRM-Frontend/nginx.conf) não envia `Cache-Control: no-cache` para `/index.html`, então após atualizar o frontend faça um hard refresh (`Ctrl+Shift+R`) ou teste em aba anônima se a interface antiga persistir.
> - Variáveis `VITE_*` (como `VITE_API_URL`) são embutidas no bundle durante o `npm run build` dentro do Dockerfile do frontend. Se alterar `VITE_API_URL` no `.env`, é obrigatório rodar `docker compose up -d --build frontend`.

### Quando está rodando localmente (fora do Docker)

- **Backend e Frontend (`npm run dev`):** ambos possuem recarregamento automático ao salvar arquivos.
- **Mudança em dependências (`package.json`):** rode `npm ci` (ou `npm install`) na respectiva pasta e reinicie o processo.
- **Mudança em `schema.prisma`:** rode `npx prisma migrate dev` na pasta `CRM-Backend/` e reinicie o `npm run dev` caso o client do Prisma tenha sido regenerado.
