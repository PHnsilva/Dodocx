# Perfis documentais

Entradas com **projectProfile** e sem **documents** usam os modelos documentais. A seleção é local e determinística. Entradas antigas com **documents** continuam usando os caminhos informados.

## Seleção

O tipo é uma característica do projeto. A lista de necessidades delimita o conteúdo desejado. Os caminhos pertencem ao Dodocx. O campo **projectProfile.type** usa uma correspondência exata.

| Tipo | Modelo | Dados essenciais |
| --- | --- | --- |
| projeto-simples | enxuta | escopo |
| aplicacao, produto | produto | escopo e requisitos |
| sistema | arquitetura | arquitetura |
| servico | servico | requisitos |
| biblioteca, api | biblioteca-api | requisitos |
| mod-de-jogo | extensao-jogo | arquitetura |

Dados essenciais precisam constar nas necessidades e no conteúdo. Um tipo desconhecido ou dados essenciais ausentes interrompem a seleção automática. A opção --profile recebe o nome do modelo e registra uma escolha explícita. Ainda é necessário informar necessidades documentais e escopo. Os demais dados ausentes geram avisos, sem criar documentos vazios.

## Entrada mínima

O exemplo mostra o seletor. A geração também aceita os fatos estruturados descritos no [contrato](contrato.md).

~~~json
{
  "version": 1,
  "project": { "id": "exemplo", "name": "Exemplo" },
  "revision": "r1",
  "projectProfile": {
    "type": "projeto-simples",
    "documentationNeeds": ["escopo"]
  },
  "scope": "Descrever o objetivo e os limites.",
  "formats": ["md", "pdf"]
}
~~~

~~~powershell
node bin/dodocx.cjs preview --input entrada.json --json
node bin/dodocx.cjs generate --input entrada.json --out saida --json
~~~

A passagem exige fonte e requisito. Em perfis, a seleção e a passagem solicitada ficam em .mytools/. A reconstrução rebuild continua restrita aos seis modelos canônicos antigos.

O README dos perfis é gerado somente em Markdown. Os demais documentos usam os formatos solicitados, com Markdown e PDF por padrão. Uma opção global explícita de formatos na CLI pode substituir essa seleção.

## Catálogo de tecnologias

A opção --technology-catalog recebe a exportação Nodiagramn v1 e confere sua revisão SHA-256. Os nomes presentes nos fatos de arquitetura são comparados exatamente com as referências. Associações do catálogo não viram dependências. As tecnologias permanecem não confirmadas. Nenhuma ficha é criada ou escolhida.

Os caminhos dos ícones são relativos à raiz do catálogo Nodiagramn. Para gerar PNGs, o adaptador aceita apenas Devicon MIT com aviso local verificável. Outras origens permanecem como texto até a verificação dos termos. Se o checkout não tiver @resvg/resvg-js, informe uma instalação local com --icon-renderer. Sem renderizador ou correspondência, a geração registra o aviso e segue sem o ícone. Os PNGs ficam em docs/ativos/tecnologias/, com atribuição e aviso da licença. O PDF incorpora ícones PNG pequenos nas linhas geradas. DOCX e TXT preservam o texto sem os ícones inline.

## Referências consultadas

A organização é uma proposta adaptável. A escolha depende do contexto informado.

- [Diátaxis](https://diataxis.fr/) distingue necessidades de aprendizagem, consulta, ação e compreensão.
- [arc42](https://docs.arc42.org/) orienta descrições de arquitetura e decisões.
- [Kubernetes](https://kubernetes.io/docs/contribute/style/content-guide/) distingue tipos de conteúdo e orienta navegação.
- [FastAPI](https://fastapi.tiangolo.com/tutorial/bigger-applications/) mostra a separação de responsabilidades em aplicações maiores.
- [Django](https://docs.djangoproject.com/en/stable/) organiza tutoriais, guias e referência.
- Triangulum, revisão 42a9c8d7d117, foi consultado como proposta de organização por responsabilidade e opção enxuta. Sua validação permanece pendente.

Essas referências não determinam automaticamente a arquitetura ou tecnologias do projeto.

## Regiões de sincronização

O README gerado reserva regiões vazias de diagramas e planejamento quando essas necessidades constam no escopo. A região de wireframes depende da necessidade explícita wireframes. Fluxos de interface, sozinhos, não implicam wireframes.

Quando diagramas são solicitados, o perfil também gera `docs/arquitetura/diagramas/diagramas.md`. A sincronização incorpora os PNGs nesse diretório e mantém os registros internos em `.mytools/`. Os destinos de sincronização são registrados no perfil gerado e usados por `sync-prepare`.

O manifesto de sincronização deve incluir README.md entre os destinos das regiões desejadas. Resultados aprovados preenchem as regiões. Sem artefatos, as regiões permanecem vazias e a geração registra a pendência pertinente.
