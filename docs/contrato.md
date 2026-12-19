# Contrato local do Dodocx

## Entrada

O exemplo completo está em [examples/agenda.json](../examples/agenda.json). O arquivo é JSON UTF-8. O Dodocx usa os fatos fornecidos para preencher as seções selecionadas. A entrada deve ser preparada por uma pessoa ou agente a partir do escopo e das fontes disponíveis.

| Campo | Conteúdo |
| --- | --- |
| `version` | Número `1` |
| `project` | `id` e `name` do projeto |
| `revision` | Revisão da documentação |
| `scope`, `scopeSourceIds` | Texto do escopo e IDs de fontes quando conhecidos |
| `sources` | `id`, `reference` e `revision` opcional |
| `requirements` | `id`, `statement`, `acceptance`, `sourceIds`, `dependsOn` e `kind` opcional |
| `useCases` | `id`, `name`, `steps`, `requirementIds` e `sourceIds` opcional |
| `architecture` | `id`, `statement`, `requirementIds`, `sourceIds` e `kind` opcional |
| `workItems` | `id`, `title`, `requirementIds`, `dependsOn` e `sourceIds` opcional |
| `uiFlows` | `id`, `name`, `useCaseIds`, `steps` e `sourceIds` opcional |
| `openQuestions` | `id`, `question` e `sourceIds` |
| `documents` | Lista com `template` opcional, `title`, `path`, `include` e seções adicionais em `sections` |

As listas de categorias podem ser omitidas na entrada e passam a ficar vazias. Cada referência aponta para um ID existente da categoria correspondente. IDs são únicos na passagem e aceitam letras ASCII, números, ponto, hífen e sublinhado, com até 64 caracteres. Dependências de requisitos e itens de trabalho não podem formar ciclos.

`requirements[].kind` aceita `requirement` ou `rule`. `architecture[].kind` aceita `architecture`, `decision` ou `deployment`. Essas classificações opcionais são preservadas na passagem como campos adicionais. A passagem MyTools v1 não define categorias próprias para regras, decisões e implantação.

`include` seleciona `scope`, `sources`, `requirements`, `useCases`, `architecture`, `workItems`, `uiFlows` e `openQuestions`. Cada seção adicional contém `title`, `text` e `sourceIds` opcional. O texto livre pode conter Markdown. Os caminhos dos documentos são relativos à saída, terminam em `.md` e não podem sair da pasta escolhida.

## Modelos locais

O comando `templates --json` lista os modelos disponíveis. Eles selecionam seções e nomes de arquivo para a geração. Os modelos são propostas iniciais e aguardam aprovação de Pedro.

```json
{
  "documents": [
    { "template": "especificacao" },
    { "template": "casos-de-uso" }
  ]
}
```

O trecho mostra apenas a seleção dos documentos. A entrada completa também inclui projeto, revisão, escopo e os fatos disponíveis. Cada documento pode substituir o título, o caminho e as seções do modelo com `title`, `path` e `include`.

## Geração e passagem

`generate` cria os documentos solicitados. A opção `--handoff` solicita `passagem.json`. Uma rota MyTools com etapas posteriores também solicita a passagem. Para gerar a passagem, são necessárias pelo menos uma fonte e um requisito.

A passagem usa o [contrato MyTools v1](https://github.com/PHnsilva/MyTools/blob/5618f6a44c117f4711032d9d4e9595da87843719/docs/contrato-fluxo.md) e seu [exemplo](https://github.com/PHnsilva/MyTools/blob/5618f6a44c117f4711032d9d4e9595da87843719/examples/fluxo/passagem.json). Os IDs, referências, revisões disponíveis, dependências e dúvidas são preservados. O Dodocx registra avisos para fontes ou critérios ausentes e para dúvidas abertas. Uma dúvida permanece na passagem até que o responsável forneça uma decisão.

`validate` verifica a estrutura, as referências, os IDs e os ciclos da passagem.

```powershell
node bin/dodocx.cjs validate projeto/docs/gerados/passagem.json --json
```

## Fluxo MyTools

`--flow` aceita uma rota v1 iniciada em `docs` com ação `create` ou `review`, conforme o comando. Na criação, os títulos devem corresponder à solicitação e o ID do projeto deve coincidir. Etapas intermediárias podem ser omitidas, respeitando a ordem do fluxo.

O arquivo de fluxo deve estar na raiz do projeto. As saídas ficam dentro dessa raiz. O Dodocx grava um resultado da etapa com caminhos relativos ao fluxo. Para registrar a etapa, execute a CLI do MyTools com o arquivo de resultado.

```powershell
node caminho-para-mytools/fluxo-cli.cjs record projeto/fluxo.json projeto/mytools-result-docs.json
node caminho-para-mytools/fluxo-cli.cjs check projeto/fluxo.json
```

Substitua `caminho-para-mytools` pela pasta que contém a CLI e seu módulo `fluxo-core.js`. A validação completa do estado e dos arquivos do fluxo cabe à CLI do MyTools.

## Revisão de arquivos existentes

`review` lê um Markdown e grava um relatório JSON separado. O relatório identifica o arquivo, seu SHA-256, a linha, a evidência, o impacto e a sugestão de cada achado. A revisão aponta títulos repetidos, seções vazias e marcações `TODO` ou `TBD` fora de blocos de código.

Com `--flow`, o arquivo revisado deve constar no escopo ou nos arquivos de entrada da solicitação. A saída inclui o resultado `review` da etapa. O arquivo original permanece intacto.

## Limites

O Dodocx não interpreta automaticamente o texto livre do escopo, não consulta repositórios e não inventa fatos ausentes. Referências são localizadores informados pelo autor. A ferramenta confere os IDs entre registros e não confirma o conteúdo ou a existência das fontes.

A revisão é estrutural. Correção de negócio, cobertura e qualidade dos textos exigem avaliação humana ou do agente. A versão atual gera Markdown e JSON. PDF, DOCX, HTML e TXT seguem no escopo futuro.

Arquivos são criados em caminhos novos. Conteúdo livre recebido pode conter dados sensíveis, que devem ser revisados antes de compartilhar a saída.
