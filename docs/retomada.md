# Retomada do desenvolvimento

## Estado

A implementação está na branch local `codex/dodocx-mytools-handoff`, criada sobre `8e94dda`, a branch de apresentação associada à PR #2. A PR #2 cobre a apresentação do projeto. A implementação atual precisa de issue própria e PR focada antes de qualquer integração remota.

A CLI gera documentos Markdown a partir de fatos estruturados e modelos locais, valida e gera a passagem opcional MyTools v1 e revisa Markdown existente em relatório separado. Os modelos iniciais aguardam aprovação de Pedro. Os comandos e o formato de entrada estão em [Contrato](contrato.md).

A passagem segue o contrato MyTools em `5618f6a44c117f4711032d9d4e9595da87843719`. O fluxo é opcional. Projetos existentes podem usar geração e revisão independentes.

## Referências consultadas

- [Triangulum](https://github.com/PHnsilva/Triangulum), README, instruções para agentes e modelos de documentação de projeto. Revisão consultada com prefixo `42a9c8d7d11754849c920fd345a48081895795e5`.
- [Contrato MyTools](https://github.com/PHnsilva/MyTools/blob/5618f6a44c117f4711032d9d4e9595da87843719/docs/contrato-fluxo.md), revisão fixa.
- [Exemplo de passagem MyTools](https://github.com/PHnsilva/MyTools/blob/5618f6a44c117f4711032d9d4e9595da87843719/examples/fluxo/passagem.json), revisão fixa.

Os modelos do Triangulum orientaram escopo, requisitos, casos de uso, decisões e acesso. A entrada permite escolher documentos e acrescentar seções conforme o projeto.

## Pendências

- Pedro deve aprovar os modelos documentais e os critérios de qualidade para projetos reais.
- Medir a meta de 50% de economia de tokens em comparação com documentação feita pelo Codex, usando o mesmo escopo e critérios. O procedimento está em [Validação](validacao.md).
- Definir conversão e validação para PDF, DOCX, HTML e TXT, incluindo fidelidade e acessibilidade.
- Avaliar MCP local após o núcleo funcional, com comparação real de qualidade, confiabilidade e consumo de contexto.
- Decidir se a geração a partir de escopo livre exige um modelo local ou serviço gratuito. A implementação atual usa dados estruturados e não integra IA.
- Preparar a issue e a PR da implementação quando houver autorização para escrever no GitHub. Pedro revisa e aprova a PR.
