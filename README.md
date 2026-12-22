# TratoControle

Sistema de controle diário de trato de gado em confinamento. O projeto permite registrar lançamentos por baia, acompanhar o consumo, calcular custos por período e por cabeça, consultar históricos e utilizar o lançamento offline com sincronização posterior.

## Stack

- React + Vite
- Express + tRPC + TypeScript
- Drizzle ORM
- MySQL-compatible (MySQL ou TiDB Cloud)
- pnpm 10.18.0 e Node.js 22

## Requisitos

- Node.js 22 ou superior
- pnpm 10.18.0
- Banco MySQL compatível

## Configuração local

1. Instale as dependências:

   ```bash
   pnpm install
   ```

2. Copie o arquivo de exemplo e preencha a conexão do banco:

   ```bash
   cp .env.example .env
   ```

   No Windows PowerShell, use:

   ```powershell
   Copy-Item .env.example .env
   ```

3. Aplique as migrações:

   ```bash
   pnpm db:migrate
   ```

4. Inicie o ambiente de desenvolvimento:

   ```bash
   pnpm dev
   ```

O servidor usa a porta `3000` por padrão e respeita a variável `PORT`.

## Scripts principais

| Comando | Finalidade |
| --- | --- |
| `pnpm dev` | Inicia o servidor em desenvolvimento |
| `pnpm build` | Gera o frontend e o servidor de produção |
| `pnpm start` | Inicia o build de produção |
| `pnpm check` | Verifica os tipos TypeScript |
| `pnpm test` | Executa os testes automatizados |
| `pnpm db:migrate` | Aplica as migrações existentes |
| `pnpm db:push` | Gera e aplica alterações do schema |

## Variáveis de ambiente

O arquivo `.env.example` lista as variáveis esperadas. O arquivo `.env` é ignorado pelo Git e nunca deve ser enviado ao GitHub. A variável essencial para uma instalação independente é `DATABASE_URL`.

As variáveis `MANUS_*` e `OWNER_OPEN_ID` podem ser necessárias enquanto o projeto continuar usando serviços de autenticação ou infraestrutura do Manus. Antes de migrar para outro provedor, elas devem ser revisadas e substituídas quando aplicável.

## Banco e migrações

As migrações versionadas ficam em `drizzle/`. Faça backup antes de aplicar alterações em um banco com dados reais. Para uma migração de hospedagem, exporte o banco atual, importe-o no banco de destino e depois execute `pnpm db:migrate`.

O TiDB Cloud é uma opção MySQL-compatible para testes e hospedagem gratuita, sujeito às cotas e condições vigentes do provedor.

## Deploy gratuito sugerido

Para testar uma hospedagem alternativa sem apagar a hospedagem atual:

1. Crie um banco no TiDB Cloud e obtenha a `DATABASE_URL`;
2. Crie um Web Service no Render conectado ao repositório GitHub;
3. Use o Dockerfile deste projeto ou configure o build `pnpm install --frozen-lockfile && pnpm build`;
4. Configure o comando de inicialização `pnpm start` ou `node dist/index.js`;
5. Cadastre as variáveis de ambiente no painel do Render;
6. Execute e valide login, lançamentos, filtros, exportações, modo offline e perfil Visualizador;
7. Só depois decida se o domínio principal será apontado para a nova hospedagem.

O plano gratuito do Render pode suspender o serviço após inatividade, tem armazenamento local efêmero e não deve ser tratado como ambiente de produção crítica sem uma estratégia adicional de backup e disponibilidade.

## Deploy na Vercel

O projeto também contém uma adaptação para a Vercel:

- `vercel.json` configura o build do frontend em `dist/public`;
- `api/[...path].ts` expõe a API Express como função serverless;
- `server/_core/app.ts` separa a criação da API da abertura de uma porta;
- `server/_core/index.ts` mantém o modo tradicional usado pelo Docker e pelo Render.

Na Vercel, importe o repositório, mantenha o comando de build `pnpm build` e configure as variáveis de ambiente do `.env.example` no painel do projeto. A `DATABASE_URL` deve apontar para um banco MySQL/TiDB externo; a Vercel não substitui o banco de dados.

Antes de usar a Vercel como hospedagem principal, teste login, OAuth, lançamentos, filtros, exportações e o modo offline. Funções serverless têm tempo máximo de execução e podem exigir ajustes adicionais para rotinas longas ou integrações que dependam de servidor persistente.

## GitHub Actions

O workflow em `.github/workflows/ci.yml` executa automaticamente instalação, verificação de tipos, testes e build em pushes e pull requests para `main` ou `master`.

## Segurança

- Nunca publique `.env`, senhas, tokens, chaves VAPID ou credenciais do banco.
- Use os Secrets/Environment Variables do GitHub, Render ou outro provedor.
- Faça backup antes de migrar ou alterar o banco de produção.
- O arquivo `.env.example` contém apenas valores fictícios.

## Licença

MIT.
