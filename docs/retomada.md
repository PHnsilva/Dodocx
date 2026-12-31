# Retomada do desenvolvimento

## Estado local

A branch `codex/dodocx-batch-integration` parte de `35c8387`. A lógica local cobre entrevista, geração em lote, prévia, formatos, passagem opcional, revisão, incorporação de resultados e preparação de destino e PR. Consulte [Contrato](contrato.md) e [Validação](validacao.md) para comandos e limites.

A sincronização aceita o plano Draftus v1 e a configuração legada. O contexto Markdown do Nodiagramn é conferido por hash e incorporado às regiões selecionadas. Consulte [Contrato](contrato.md) para seleção de destinos e regras de revisão.

O comando `read` expõe uma visão estruturada do Markdown sem arquivos adicionais. Os casos de uso incluem ID e nome no título. A reserva de pastas vazias é opcional. Regiões novas usam metadados JSON e não duplicam o contexto em comentários base64. A migração de regiões antigas ocorre ao atualizá-las.

O modo `--canonical` gera seis documentos Markdown com campos legíveis. `rebuild` reconstrói a passagem a partir desses arquivos e recusa conteúdo fora do padrão. Consulte o contrato antes de editar os modelos.

A interface visual permanece fora desta etapa. A alternativa MCP local fica para avaliação futura com o núcleo funcional. Não há conclusão de economia percentual nem benchmark novo.

## Referências

- [Triangulum](https://github.com/PHnsilva/Triangulum/tree/42a9c8d7d11754849c920fd345a48081895795e5), revisão 42a9c8d7d11754849c920fd345a48081895795e5. Foram consultados README, AGENTS, guia de início e modelos de projeto, especificação, ADR, casos de uso e interface.
- [Contrato MyTools](https://github.com/PHnsilva/MyTools/blob/5618f6a44c117f4711032d9d4e9595da87843719/docs/contrato-fluxo.md), com verificação adicional na cópia local do MyTools.
- O contrato mantém a sequência opcional e a entrada independente. O manifesto de incorporação é local e conserva os formatos nativos das ferramentas.

O guia do Triangulum orientou a classificação de RF, RNF e RAS, o vínculo com fontes e o registro de decisões. O padrão final dos modelos depende de aprovação de Pedro.

## Pendências

- Revisar os modelos e a qualidade dos documentos com exemplos reais aprovados por Pedro.
- Validar publicação real somente após autorização específica para o destino. A implementação foi testada com respostas simuladas.
- Avaliar acessibilidade formal e suporte a fontes Unicode e imagens em DOCX conforme a necessidade.
- Preparar issue e PR focados quando houver autorização para escrever no GitHub. Pedro revisa e aprova. Nenhum merge ou publicação foi realizado.
