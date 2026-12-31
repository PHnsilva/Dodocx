# Contrato local do Dodocx

## Entrada em lote

O exemplo completo está em [examples/lote.json](../examples/lote.json). O JSON UTF-8 contém os fatos, suas origens e a seleção de documentos. O gerador não interpreta escopo em prosa nem cria decisões ausentes.

| Campo | Conteúdo |
| --- | --- |
| `version`, `project`, `revision` | Versão 1, ID e nome do projeto, revisão informada. |
| `scope`, `scopeSourceIds` | Escopo e IDs das fontes. |
| `sources` | ID, referência e revisão opcional. |
| `requirements` | ID, descrição, aceite, fontes e dependências. Campos opcionais incluem `kind`, `category`, `architecturallySignificant`, `stimulus`, `response` e `architectureImpact`. |
| `useCases` | ID, nome, passos e requisitos. Ator, gatilho, pré-condições, alternativas, resultado e fontes são opcionais. |
| `architecture` | ID, fato, requisitos e fontes. Tipo, estado, justificativa, padrões, componentes, tecnologias e restrições são opcionais. |
| `workItems` | ID, título, requisitos e dependências. Descrição, estado informado, aceite, fontes e `milestoneId` são opcionais. |
| `milestones` | Lista opcional de marcos com `id`, `title` e, quando informados, `description`, `dueDate` e `sourceIds`. |
| `uiFlows` | ID, nome, casos de uso, passos e fontes opcionais. |
| `openQuestions` | ID, pergunta e fontes. |
| `documents` | Modelos ou documentos personalizados, caminhos, seções, formatos e regiões. |
| `formats`, `reserveAssets` | Formatos padrão e reserva opcional das pastas de diagramas e wireframes. |

As categorias de requisitos são `RF`, `RNF`, `RAS` e `RG`. Um RF ou RNF pode também ser marcado como arquiteturalmente significativo. `kind` aceita `requirement` ou `rule`. Para arquitetura, `kind` aceita `architecture`, `decision` ou `deployment`. O estado de decisão aceita `proposed`, `approved` ou `superseded`.

IDs são únicos na passagem. Referências devem existir e dependências não podem formar ciclos. Listas não fornecidas ficam vazias. A geração registra dados ausentes e perguntas em aberto. A verificação estrutural não comprova o conteúdo das fontes.

`dueDate` usa uma data de calendário válida em `YYYY-MM-DD`, sem horário. `sourceIds` referencia IDs de `sources`. `workItems[].milestoneId` referencia um ID de `milestones`. Campos opcionais ausentes permanecem ausentes na passagem e na reconstrução canônica. O gerador não infere datas. O documento de planejamento apresenta os marcos e os vínculos informados.

## Modelos e formatos

`templates --json` lista os modelos locais. Eles cobrem apresentação, visão, escopo, especificação, RF, RNF, RAS, regras, casos de uso, arquitetura, decisões, implantação, planejamento, interface e pendências. Os modelos são adaptáveis e aguardam aprovação de Pedro.

```json
{
  "formats": ["md", "pdf"],
  "documents": [
    { "template": "arquitetura" },
    { "template": "casos-de-uso", "path": "produto/casos.md", "formats": ["md", "docx"] },
    {
      "id": "DOC-EXTRA",
      "title": "Operação",
      "path": "operacao.md",
      "sections": [
        { "title": "Recuperação", "text": "Procedimento informado pelo responsável.", "sourceIds": ["SRC-01"] }
      ]
    }
  ]
}
```

O caminho lógico termina em `.md` e determina os nomes dos demais formatos. O formato por documento prevalece sobre o padrão. A opção `--formats` substitui ambos na execução. Caminhos são relativos à saída e rejeitam escape, nomes especiais do Windows e colisões.

Os casos de uso são apresentados como `### UC-01 · Nome do caso`, seguidos de ator, passos, requisitos e fontes quando informados. A entrada `reserveAssets` é opcional e começa desativada. Ative-a para criar as duas pastas vazias com `.gitkeep`. A passagem JSON só é criada quando solicitada ou exigida por uma rota posterior.

```powershell
node bin/dodocx.cjs preview --input examples/lote.json --formats md,pdf --json
node bin/dodocx.cjs generate --input - --out saida --handoff --json
node bin/dodocx.cjs interview --answers entrada.json --out entrada-validada.json --json
```

A entrevista interativa coleta IDs, fontes, escopo, fatos, dúvidas, modelos e formatos. Ela grava as perguntas e respostas em um arquivo separado na mesma pasta da entrada, mesmo quando a validação falha. O nome padrão termina em .respostas.json. Use `--answers-out` para escolher outro nome. Com `--answers`, o JSON estruturado é validado e preservado. Nesse modo, `--answers-out` salva uma cópia dos dados. Os cartões da prévia indicam revisão pendente.

## Passagem e MyTools

`--handoff` gera `passagem.json` no contrato MyTools v1. A passagem exige pelo menos uma fonte e um requisito. IDs, revisões, referências, dependências e dúvidas são mantidos. O Dodocx inclui `scope` e `scopeSourceIds` para preservar o contexto textual e seus IDs de origem. A validação aceita passagens antigas sem esses campos e confere as referências quando presentes. Os campos adicionais do Dodocx são opcionais.

`--flow` aceita uma rota MyTools iniciada em `docs` com ação `create` ou `review`. Na criação, o projeto e os títulos devem coincidir. Quando há etapas posteriores, a passagem é gerada. O resultado fica em `mytools-result-docs.json` na pasta do fluxo. Arquivos de reserva não são registrados como documentação.

```powershell
node bin/dodocx.cjs generate --input projeto/entrada.json --out projeto/docs/gerados --flow projeto/fluxo.json --json
node bin/dodocx.cjs validate projeto/docs/gerados/passagem.json --json
```

O registro e a conferência do fluxo são feitos pela CLI do MyTools. A passagem é opcional no uso independente.

## Conversão independente

`convert` lê Markdown e grava um novo arquivo MD, PDF, DOCX, HTML ou TXT. Use `--root` para permitir referências a imagens dentro da raiz do projeto. As referências relativas do HTML permanecem relativas ao documento de origem.

```powershell
node bin/dodocx.cjs convert --input projeto/docs/origem.md --out projeto/docs/revisao.pdf --root projeto --json
```

## Revisão independente

`review` lê Markdown e grava um relatório separado com linha, evidência, impacto, sugestão e hash da origem. Detecta títulos repetidos, seções vazias e marcadores pendentes. O original permanece intacto. Com `--flow`, o arquivo deve constar na solicitação.

## Leitura de Markdown para ferramentas

```powershell
node bin/dodocx.cjs read --input saida-lote/casos-de-uso.md --json
```

`read` escreve JSON na saída padrão sem modificar o arquivo. A resposta inclui nome e SHA-256 da origem, títulos, níveis, linhas, vínculo com a linha do título pai, texto de cada seção e IDs de fontes declarados em linhas `Fontes`. Títulos no padrão `ID · Nome` expõem `id` e `name`. Comentários HTML são omitidos da visão. A leitura não interpreta prosa como requisitos nem substitui a passagem MyTools v1. Para integração, confira o hash e os campos efetivamente retornados.

### Reconstrução a partir de Markdown canônico

```powershell
node bin/dodocx.cjs generate --input examples/canonico.json --out documentos --canonical --json
node bin/dodocx.cjs rebuild --input documentos --out passagem.json --json
node bin/dodocx.cjs validate passagem.json --json
```

`--canonical` exige os seis modelos padrão `escopo`, `especificacao`, `casos-de-uso`, `arquitetura`, `planejamento` e `fluxos-de-interface`, com caminhos e títulos padrão e formato Markdown. Os campos suportados são escritos como rótulos legíveis, valores e listas ordenadas. Os valores devem ocupar uma linha e não podem conter marcadores de seção. Campos adicionais ou documentos personalizados são recusados na geração canônica. Categorias sem itens são indicadas explicitamente.

`rebuild` lê somente esses seis arquivos e produz a passagem MyTools v1, incluindo `scope` e `scopeSourceIds` de `escopo.md`. Confere projeto, revisão, referências, IDs, dependências e a reprodução exata do formato. Regiões gerenciadas sincronizadas são verificadas por hash e excluídas da passagem. Arquivos ausentes, campos desconhecidos, edições fora do padrão ou conteúdo ambíguo interrompem a operação sem gravar a saída. O modo não interpreta Markdown livre nem converte retroativamente documentos do formato comum. Alterações válidas nos seis arquivos precisam manter uma revisão coerente. A verificação estrutural não comprova aprovação ou veracidade.

## Incorporação de resultados

O [manifesto de exemplo](../examples/resultados.json) associa IDs estáveis a descritores nativos do MyTools. Os caminhos são relativos à raiz escolhida. Cada resultado declara tipo, título, revisão, ordem, fontes e aprovação. Somente `approved` é incorporado. `pending` e `rejected` são registrados como ignorados.

| Tipo | Saídas nativas utilizadas |
| --- | --- |
| `diagrams` | `diagram-source`, `diagram-image` e `diagram-trace` opcional. |
| `planning` | `work-plan` e `work-result` opcional. |
| `wireframes` | `prototype` e `prototype-preview` opcional. |

O Dodocx confere existência e formato básico, registra hashes e incorpora links, imagens PNG, itens e dependências do plano, telas e referências disponíveis. Links de issues são aproveitados de `work-result` quando presentes no formato GitHub esperado. O estado de implementação e os artefatos de origem permanecem intactos. A aprovação e a identidade do projeto são declaradas no manifesto. Quando um ID existente muda de revisão, o novo registro deve informar `replaces` com a revisão anterior. `--handoff` confere também os IDs de fonte contra a passagem.

O plano do Draftus pode ser a configuração nativa emitida por `handoff-preview` ou o objeto `draftus-work-plan` v1 produzido por `workArtifacts`. No segundo formato, os itens são lidos de `config.issues` e a identidade do projeto é conferida. IDs repetidos, dependências ausentes ou repetidas e ciclos são recusados.

Quando o rastreio do Nodiagramn inclui `contextDocument`, o caminho Markdown é resolvido a partir da pasta do rastreio. O SHA-256 declarado deve corresponder aos bytes do arquivo. No modo independente sem índice, o link aparece nas regiões de diagramas e o trecho da origem é incorporado aos destinos definidos em `contextTargets`. Sem essa lista, os destinos de diagramas, exceto arquivos chamados `README.md`, recebem o trecho. No perfil com índice, o trecho fica no índice geral por padrão. A origem permanece intacta. Estados e pendências são reproduzidos como informados, sem aprovar decisões. Uma alteração do contexto exige nova revisão e `replaces` quando o resultado já foi incorporado.

### Preparação e aprovação em perfis documentais

Quando o perfil reserva diagramas, o Dodocx gera `docs/arquitetura/diagramas/diagramas.md`. O `sync` copia os PNGs para esse diretório e inclui títulos, referências e pendências disponíveis na passagem. O README e a arquitetura apontam para o índice. O rastreio, os modelos e o estado de sincronização ficam em `.mytools/`. Os arquivos nativos de entrada não são movidos nem apagados. Para manter a árvore limpa, produza modelos e rastreios do Nodiagramn em `.mytools/`, usando `--image` e `--no-markdown` quando disponíveis. O SHA-256 e o caminho da imagem declarados no rastreio são conferidos.

O índice também é gerado em PDF e atualizado com os PNGs durante o `sync`. Os novos arquivos usam nomes legíveis. Colisões recebem um sufixo estável, e caminhos já gerenciados são preservados. Rastreios `usecase` recebem o título Casos de uso. O PDF local aceita PNGs de 8 bits sem entrelaçamento, até 24 megapixels. Uma imagem não suportada gera conflito na conversão.

O comando abaixo procura descritores MyTools em `.mytools/` e prepara um manifesto pendente. Use `--results` para selecionar caminhos relativos à raiz do projeto. O perfil gerado deve conter os destinos e a passagem em `.mytools/`. Resultados de diagramas exigem `diagram-trace` com título e revisão para preparação automática.

```powershell
node bin/dodocx.cjs sync-prepare --root projeto --out .mytools/sync-pendente.json --json
node bin/dodocx.cjs sync-prepare --root projeto --results .mytools/nodia/resultado.json,.mytools/plano/resultado.json --out .mytools/sync-pendente.json --json
```

A saída informa os IDs, a prévia e `manifestSha256`. Após revisão humana, autorize apenas os IDs aprovados e use o hash exibido na prévia.

```powershell
node bin/dodocx.cjs sync-approve --root projeto --manifest .mytools/sync-pendente.json --expected-sha256 HASH_DA_PREVIA --ids ID_APROVADO --out .mytools/sync-aprovado.json --authorize --json
node bin/dodocx.cjs sync --root projeto --manifest projeto/.mytools/sync-aprovado.json --handoff projeto/.mytools/passagem.json --json
node bin/dodocx.cjs sync --root projeto --manifest projeto/.mytools/sync-aprovado.json --handoff projeto/.mytools/passagem.json --apply --json
```

`sync-approve` exige autorização explícita e confere o hash do manifesto. A preparação fixa hashes dos resultados e artefatos, que são conferidos novamente antes da incorporação. O comando não substitui a revisão humana. A CLI recusa sobrescrever manifestos existentes. Projetos independentes sem perfil continuam aceitando o manifesto explícito de `sync`.

```powershell
node bin/dodocx.cjs init-regions --root projeto --file README.md --regions diagrams,planning,wireframes --json
node bin/dodocx.cjs init-regions --root projeto --file README.md --regions diagrams,planning,wireframes --apply --json
node bin/dodocx.cjs sync --root projeto --manifest resultados.json --apply --json
```

As regiões usam marcadores e hash. Conteúdo externo aos marcadores é preservado. Alterações manuais dentro da região, marcadores inválidos e conteúdo diferente na mesma revisão geram conflito. Um lote com conflito não é aplicado. Resultados anteriores omitidos permanecem. Uma nova revisão substitui apenas o registro com o mesmo ID. Repetir o lote não duplica conteúdo.

Em perfis com índice de diagramas, os registros de sincronização ficam em `.mytools/dodocx-sync.json`; os comentários Markdown contêm apenas ID e hash. Nas entradas independentes sem índice, o formato anterior usa comentários JSON versionados. Regiões antigas com metadados em base64 continuam aceitas. Alterações manuais dentro da região continuam gerando conflito.

Arquivos derivados existentes são atualizados quando correspondem à conversão do Markdown anterior. Derivados modificados geram conflito. `--skip-companions` mantém os derivados sem atualização e deve ser usado quando essa diferença for aceitável. Prefira caminhos versionados para imagens e modelos, pois um artefato antigo sobrescrito pode impedir a comparação do PDF anterior.

## Destino e PR

`export` mostra os caminhos e as colisões. `--apply` copia para uma pasta separada de um repositório local, em branch de trabalho com commit base. Não substitui arquivos existentes. A cópia não cria commit.

`publish` mostra branch e commit locais. `--verify-github` consulta a conta, o repositório e a visibilidade usando GitHub CLI. A publicação exige também `--authorize`, os valores esperados de conta, repositório, visibilidade, commit e branch, a base, o título, a descrição e `--cost-review`. O arquivo de revisão de custos deve confirmar custo adicional zero para esse repositório, commit, base e visibilidade. O [modelo](../examples/revisao-custos.json) começa pendente. O repositório deve estar limpo. A rotina confere a proteção da branch e PRs abertos antes de enviar o commit por HTTPS e criar o PR. Ela não faz merge. Se a criação do PR falhar após o envio, confira o estado remoto antes de repetir.

O acesso de escrita a GitHub Projects e issues pertence ao Draftus e exige aprovação própria. O Dodocx não altera esses recursos.

A revisão de custos é uma declaração do responsável. Confira workflows disparados por push e PR, integrações externas e cotas nas fontes oficiais antes de preencher o arquivo. O comando valida os dados declarados e os vincula ao commit, à base e à visibilidade. Ele não verifica faturas ou orçamentos da conta. Consulte [cobrança do GitHub Actions](https://docs.github.com/en/billing/concepts/product-billing/github-actions) e [eventos de workflows](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows).
