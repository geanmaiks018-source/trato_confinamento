# Entregas do sistema

## Formulário operacional de lançamento

- [x] A pessoa responsável consegue registrar pelo celular cada trato realizado no dia, inclusive vários tratos para a mesma baia.
- [x] O formulário oferece as 12 baias, data, horário, peso inicial do transbordo em quilogramas, peso final do transbordo em quilogramas e observação opcional.
- [x] O sistema calcula a ração colocada como peso inicial menos peso final e mostra o resultado antes do envio.
- [x] O sistema impede envio quando a baia não está entre 1 e 12, o peso inicial não é maior que zero, os pesos não são números válidos ou o peso final é maior que o inicial.
- [x] Após o envio bem-sucedido, o sistema grava o lançamento e deixa o formulário pronto para o próximo trato.

## Painel administrativo

- [x] O administrador autenticado consegue consultar os lançamentos por data e baia.
- [x] O administrador consegue criar usuários locais com o perfil Visualizador — somente consulta.
- [x] O Visualizador consegue acessar o acompanhamento, filtrar por período e baia e consultar o resumo e o histórico.
- [x] O Visualizador não consegue editar, excluir ou cadastrar usuários.
- [x] O painel mostra um gráfico simples de consumo de ração por dia, respeitando os filtros selecionados.
- [x] O painel mostra total de ração do período, quantidade de tratos, média por trato e totais das 12 baias.
- [x] O histórico mostra data, horário, baia, pesos, ração colocada e observação.
- [x] Somente o administrador consegue editar ou excluir um lançamento; o operador não pode alterar dados.
- [x] A exclusão exige confirmação explícita.

## Persistência, segurança e entrega

- [x] Os lançamentos persistem no banco gerenciado e suportam múltiplos registros por dia e por baia.
- [x] O acesso administrativo usa a autenticação existente e respeita o papel `admin`.
- [x] O administrador consegue criar e remover usuários operacionais locais com usuário e senha, sem exigir conta de e-mail.
- [x] Usuários locais podem entrar no formulário de lançamento, mas não conseguem editar, excluir lançamentos ou acessar o painel administrativo.
- [x] O servidor expõe `/api/health`, o manifesto `manus-routes.json` descreve `/` e `/admin`, e o projeto passa em `pnpm check` e `pnpm build`.
- [x] O formulário funciona sem internet após a instalação: lançamentos pendentes ficam salvos no celular, aparecem com status de pendência e sincronizam automaticamente quando a conexão volta.
- [x] A sincronização offline usa um identificador do dispositivo para evitar duplicidade quando a conexão cai depois do envio.
- [x] O aplicativo possui manifest próprio e service worker para reabrir o formulário instalado sem conexão.

## Evidências

A migração `0001_feedings` foi aplicada com sucesso. A checagem TypeScript (`pnpm check`) e o build de produção (`pnpm build`) passaram. O servidor respondeu HTTP 200 em `/api/health` e o manifesto de rotas respondeu JSON válido em `/manus-routes.json`.
