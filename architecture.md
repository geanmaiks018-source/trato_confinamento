# Arquitetura do TratoControle

## Movimento visual

O produto usa uma estética de painel operacional rural contemporâneo: superfícies claras, verde de pasto e azul-petróleo, tipografia compacta e cartões com informação direta. O layout prioriza leitura rápida no celular e no desktop, com as baias como unidades visuais de operação.

## Stack e responsabilidades

- React, Vite e TypeScript no cliente.
- Express e tRPC no servidor, com autenticação Manus e usuários locais.
- Drizzle ORM sobre MySQL gerenciado.
- `feed_periods` é a fonte de preço e fase por data; `feedings` guarda o snapshot derivado para manter histórico.
- `baia_settings` mantém uma linha por baia, com a configuração administrativa atual de cabeças.
- `feedings.headCount` congela a quantidade usada pelo lançamento. O cliente pode enviar uma cópia para uso offline, mas o servidor ignora esse valor e deriva o snapshot da configuração armazenada.
- `server/feedingMetrics.ts` concentra a regra pura de total, custo e custo diário por cabeça para ser usada pelo backend e coberta por testes.

## Cálculo por cabeça

A consulta do resumo considera todos os lançamentos que atendem aos filtros. Para cada data, soma o custo de todos os tratos e divide pela soma de `headCount` de cada baia distinta com snapshot naquele dia. O indicador do período é a média desses valores diários. A mesma regra é aplicada por baia nos cartões de distribuição. Lançamentos sem snapshot continuam no custo total, mas não entram no denominador até que recebam um snapshot.

## Offline e permissões

O cache local guarda fases e cabeças para orientar o formulário sem conexão. A fila guarda o `clientId`, pesos, data, baia, fase/preço informativos e a quantidade em cache; na sincronização, o servidor rederiva fase, preço e quantidade. Procedures de consulta ficam acessíveis a usuários autenticados com visualização; alterações administrativas continuam protegidas por `adminProcedure`.
