# Plano — Controle de Trato do Confinamento

## Escopo aprovado

Construir um sistema web próprio, responsivo para celular, para registrar vários tratos por dia em 12 baias. O operador lança data, horário, baia, peso inicial e peso final do transbordo em quilogramas. O sistema calcula `peso inicial - peso final` como ração colocada. Não haverá campo de tipo de ração nem quantidade de animais. O formulário de lançamento é rápido e acessível pelo celular. O administrador acompanha os registros em painel, filtra por data e baia, consulta totais e pode alterar ou excluir lançamentos. O operador não pode alterar ou excluir dados. O acesso administrativo usa o login Manus/OAuth já fornecido pelo projeto; o formulário operacional permanece simples para o lançamento.

## Implementação

- **Frontend:** React, Wouter, Tailwind e componentes existentes do starter.
- **Backend:** Express + tRPC.
- **Persistência:** MySQL gerenciado via Drizzle ORM.
- **Modelo:** tabela `feedings` com data do trato, horário, número da baia, peso inicial, peso final, quantidade calculada, observação opcional, criador e timestamps.
- **Permissões:** procedure pública para inserir um novo lançamento com validações; procedures administrativas protegidas por `adminProcedure` para listar, resumir, editar e excluir. O administrador será o usuário com papel `admin`, seguindo a autenticação existente.
- **Validações:** baia entre 1 e 12; peso inicial maior que zero; peso final numérico maior ou igual a zero e menor ou igual ao inicial; quantidade fornecida pode ser zero quando os pesos forem iguais; data e horário obrigatórios.
- **Relatórios:** resumo do dia selecionado, total geral, quantidade de tratos, média por trato e total por baia; histórico recente com filtros.
- **Rota:** `/` para o lançamento rápido; `/admin` para o painel administrativo.
- **Diagnóstico e operação:** manter o runtime na porta 3000, servir `public/manus-routes.json`, executar `pnpm check`, `pnpm build` e validar a API de saúde.

## Estrutura de arquivos

- `client/src/pages/Home.tsx`: formulário operacional e navegação para o painel.
- `client/src/pages/Admin.tsx`: dashboard, filtros, tabela e ações administrativas.
- `client/src/index.css`: identidade visual e responsividade.
- `server/routers.ts`: procedures de lançamento, resumo e manutenção.
- `server/db.ts`: consultas e mutações de trato.
- `drizzle/schema.ts`: tabela persistente e tipos.
- `drizzle/0001_feedings.sql`: migração aditiva da tabela.
- `public/manus-routes.json`: manifesto das páginas.

## Direção visual

### Alternativas consideradas

1. **Painel rural técnico** — probabilidade 0,07: azul petróleo, verde capim e superfícies claras, com foco em leitura operacional.
2. **Caderno de campo contemporâneo** — probabilidade 0,06: terracota, areia e tipografia editorial, com aparência mais artesanal.
3. **Console noturno de logística** — probabilidade 0,04: grafite, amarelo sinalização e alto contraste, com sensação de sala de controle.

### Escolha: Painel rural técnico

- **Movimento:** design utilitário de operações agropecuárias, com precisão de painel e calor de campo.
- **Princípios:** leitura imediata; ações grandes no celular; números de produção em destaque; segurança antes de edição.
- **Filosofia de cor:** azul petróleo transmite confiabilidade e controle; verde capim marca resultados positivos; areia quase branca reduz fadiga visual; âmbar sinaliza atenção sem alarmismo.
- **Layout:** cabeçalho compacto e faixa de resumo no topo; formulário em coluna única no celular; no desktop, formulário e visão do dia convivem em dois blocos assimétricos. O histórico ocupa a largura total.
- **Elementos assinatura:** indicador circular de “operação do dia”; cartões de total por baia com barra de intensidade; selo discreto “kg” nos campos de peso.
- **Interação:** o preenchimento deve exigir o mínimo de toques; ao informar os dois pesos, mostrar imediatamente a ração calculada; ações destrutivas ficam dentro de confirmação explícita.
- **Animação:** transições curtas de 150–200 ms; entrada suave dos números calculados; sem movimento decorativo durante o lançamento.
- **Tipografia:** Manrope para interface e números, com pesos 500/700; uma serifada discreta apenas em títulos de seção quando houver suporte, sem comprometer legibilidade.
- **Essência:** “O peso do trato, sob controle.” Para equipe de confinamento; direto, confiável e operacional.
- **Voz:** títulos curtos e objetivos. Exemplos: “Registrar trato” e “Fechamento do dia”. Microcopy: “Informe os dois pesos para calcular a ração colocada.”
- **Marca:** wordmark textual acompanhado de um pequeno símbolo de balança/chevron, sem ilustração decorativa.
- **Cor proprietária:** azul petróleo `#0F4C5C`.

## Critérios funcionais

- O registro aceita vários lançamentos no mesmo dia e na mesma baia.
- Cada registro conserva data e horário informados.
- A quantidade calculada aparece em quilogramas com duas casas decimais.
- O formulário confirma sucesso e limpa os campos para o próximo lançamento.
- O painel administrativo mostra totais e histórico filtrável.
- Somente o administrador autenticado consegue editar ou excluir registros.
- O sistema impede peso final maior que peso inicial.
