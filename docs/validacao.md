# Validação local

## Testes

```powershell
npm test
```

Os testes locais cobrem entrada em lote, entrevista, formatos, passagem, revisão, caminhos, incorporação idempotente, preservação de originais, conflitos e exportação em repositório sintético. A publicação é simulada. Nenhum teste envia commits ou cria PRs.

Os testes de interoperabilidade opcionais usam cópias locais previamente instaladas. Os caminhos abaixo são exemplos e devem apontar para as instalações do ambiente.

```powershell
$env:DODOCX_MYTOOLS_DIR = "caminho-para-contrato-mytools-5618f6a"
$env:DODOCX_MYTOOLS_CURRENT_DIR = "caminho-para-mytools"
$env:DODOCX_NODIAGRAMN_DIR = "caminho-para-nodiagramn"
$env:DODOCX_NODIAGRAMN_CONTEXT_DIR = "caminho-para-nodiagramn-com-contexto"
$env:DODOCX_DRAFTUS_DIR = "caminho-para-draftus"
$env:DODOCX_PROTOTYPA_DIR = "caminho-para-prototypa"
node --test
```

O primeiro caminho exige os arquivos do MyTools na revisão 5618f6a e confere seus hashes Git. O segundo exercita o contrato disponível na cópia atual. A CLI local do Nodiagramn ainda se chama `bin/nodiagranm.js`. Com as três ferramentas de saída disponíveis, um teste gera artefatos nativos sintéticos e confere a incorporação e a repetição do lote.

A regressão de geração e revisão percorre todos os modelos e verifica que o título do documento não se repete como primeira seção. Títulos duplicados em Markdown manual continuam sendo sinalizados.

A validação de leitura e organização cobre títulos de casos de uso, ausência de arquivos auxiliares por padrão, leitura JSON pela saída padrão, migração de regiões antigas, contexto extenso com CRLF e conflitos de edição manual. Os exemplos são sintéticos.

A ida e volta do modo canônico compara a passagem reconstruída com a passagem gerada, incluindo campos opcionais, listas vazias e referências. Os testes recusam divergência de revisão, campos desconhecidos, conteúdo fora do padrão e alterações manuais em regiões gerenciadas.

O teste de contexto exige a versão do Nodiagramn que gera `contextDocument`. Ele usa `handoff map` com contexto documental, a função local `workArtifacts` do Draftus e a prévia legada `handoff-preview`. O descritor MyTools do plano novo é montado pelo teste a partir do `workPlan` retornado pela função. Testes adicionais cobrem hashes divergentes, caminhos relativos, revisões, conteúdo manual, propostas, pendências e grafos de dependência inválidos.

## Limites

- O PDF local usa fontes padrão e texto WinAnsi. A seta Unicode de relações é representada por `->` no PDF. Outros caracteres fora desse conjunto geram erro explícito. O PDF não é marcado para leitores de tela. PNGs locais de 8 bits são incorporados ao atualizar regiões. São aceitas imagens não entrelaçadas de até 24 megapixels.
- DOCX usa texto Unicode e estilos de títulos. PNGs locais são incorporados na atualização ou conversão independente. Links comuns aparecem como referências textuais. O HTML usa títulos e listas semânticos e texto alternativo para imagens locais. Não há garantia de conformidade formal de acessibilidade.
- A conversão cobre os elementos usados pelos modelos e um subconjunto de Markdown. Arquivos de outros conversores ou alterados manualmente exigem revisão antes da atualização.
- A revisão é estrutural. Cobertura de negócio, veracidade e qualidade editorial precisam de avaliação humana.
- A validação de resultados confere contratos básicos e referências locais. A aprovação informada no manifesto não é uma assinatura. O significado dos artefatos continua sujeito à revisão dos responsáveis.
- A integração GitHub depende de Git, GitHub CLI autenticada e permissões no destino. O envio real e a criação de PR exigem autorização específica e ainda não foram testados em um repositório remoto.
- Não são executados benchmarks de tokens. A meta anterior de 50% foi substituída pela redução de chamadas de IA nas operações estruturadas.

## Evidência desta etapa

A execução com todas as cópias locais habilitadas passou em 44 testes com Node.js 24.22.3. A passagem enriquecida foi aceita pelo Nodiagramn e pelo MyTools. A incorporação usou saídas locais de Nodiagramn, Draftus e Prototypa, sem escrita externa. O teste de contexto confirmou o texto de decisão aprovada e proposta no documento de arquitetura, além da repetição sem alterações.

| Ferramenta | Revisão local consultada |
| --- | --- |
| MyTools | 894120a37311887e2fd2332c755186be81309114 |
| Nodiagramn | e83fc07e33a94d1e07412a88f1d67823c0282853 |
| Draftus | f18fe31c1a77b8bea0bed003821c27dbc6a0d616 |
| Prototypa | 2ff92b6fc2ba891b246bb366c2a117ed9c615fcb |

Um PDF com PNG local foi reconhecido pelo pdfinfo como PDF 1.4 em A4. Os cinco arquivos XML e relacionamentos de um DOCX com PNG foram analisados pelo leitor XML do Windows. A inspeção não incluiu leitor de tela ou edição no Word.
