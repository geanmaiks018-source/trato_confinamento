# Requisitos do TratoControle

O TratoControle registra os tratos de ração realizados nas 12 baias de um confinamento. O operador informa data, horário, baia e os pesos inicial e final do transbordo; o sistema calcula a ração colocada. Podem existir vários tratos por baia no mesmo dia.

O administrador configura as fases Adaptação, Crescimento e Terminação por período, com preço do kg. A fase e o preço são derivados pela data e os lançamentos existentes são recalculados quando os períodos são salvos. O valor histórico do trato deve permanecer disponível para consulta e exportação.

O administrador também informa a quantidade de cabeças de cada uma das 12 baias. Cada lançamento grava um snapshot da quantidade vigente para preservar o histórico. Lançamentos antigos que ainda não tenham snapshot recebem a configuração disponível quando o administrador salva as quantidades pela primeira vez; snapshots já preenchidos nunca são alterados por uma edição posterior da configuração.

O painel administrativo e o perfil Visualizador exibem, respeitando os filtros de data e baia, o custo médio diário por cabeça. Para cada dia, o custo dos tratos é dividido pela soma das cabeças das baias envolvidas, contando cada baia uma única vez mesmo quando há vários tratos. O indicador do período é a média dos valores diários que possuem quantidade de cabeças informada. Quando não há snapshot, a interface informa que o custo por cabeça não está disponível.

O acesso é protegido por perfis: administrador pode configurar, editar, excluir e exportar; operador pode registrar; Visualizador pode consultar e filtrar sem alterar dados. O registro operacional continua funcionando offline, usando cache local de períodos e de cabeças, com sincronização posterior. O servidor permanece como autoridade para preço, fase e quantidade gravados no lançamento.
