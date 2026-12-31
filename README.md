# Dodocx

> **Licença:** [Licença Proprietária de Consulta (LPC) 1.0](LICENSE). Quer usar, adaptar ou integrar esta ferramenta? Envie uma breve descrição para [PHnsilva1@gmail.com](mailto:PHnsilva1@gmail.com) e aguarde autorização expressa por escrito antes de começar. Consulte [LICENSE](LICENSE) para os termos completos.

Ferramenta local para gerar, revisar e atualizar documentação de projetos a partir de dados estruturados. Uma entrevista guiada ou um único JSON alimenta os documentos selecionados. O núcleo trabalha sem chamadas de IA e sem serviços pagos.

## Começar

Requer Node.js 24 ou superior. Não há dependências de instalação para a CLI local.

```powershell
node bin/dodocx.cjs templates --json
node bin/dodocx.cjs preview --input examples/lote.json --json
node bin/dodocx.cjs generate --input examples/lote.json --out saida-lote --handoff --json
node bin/dodocx.cjs validate saida-lote/passagem.json --json
node bin/dodocx.cjs review --input saida-lote/arquitetura.md --out saida-lote/revisao.json --json
```

A geração padrão produz Markdown e PDF. Escolha outros formatos com `--formats md,pdf,docx,html,txt`. A saída recusa substituir arquivos existentes. A prévia mostra caminhos, fontes, dúvidas e cartões de revisão sem gravar arquivos.

O Markdown pode ser lido diretamente por ferramentas. Para obter seu índice estruturado em JSON na saída padrão, sem criar arquivos auxiliares, use `node bin/dodocx.cjs read --input saida-lote/casos-de-uso.md --json`. Pastas vazias de diagramas e wireframes só são reservadas quando `reserveAssets` é explicitamente ativado.

Para reconstruir a passagem a partir dos seis Markdown canônicos, gere com `--canonical` e use `rebuild`.

```powershell
node bin/dodocx.cjs generate --input examples/canonico.json --out documentos --canonical --json
node bin/dodocx.cjs rebuild --input documentos --out passagem.json --json
```

O [contrato](docs/contrato.md) descreve os modelos exigidos e as restrições de edição.

## Entrevista e geração em lote

```powershell
node bin/dodocx.cjs interview --out entrada.json --answers-out respostas.json
node bin/dodocx.cjs interview --answers examples/lote.json --out entrada-preparada.json --json
node bin/dodocx.cjs generate --input entrada-preparada.json --out documentos --json
```

A entrevista interativa requer um terminal. Uma pessoa ou o Codex pode preparar o JSON diretamente. O gerador usa as informações recebidas e registra lacunas. A interpretação de prosa livre e a aprovação dos modelos permanecem com o responsável.

## Atualização e integração

O MyTools pode receber a passagem opcional. Resultados aprovados de Nodiagramn, Draftus e Prototypa podem atualizar regiões dos documentos. O uso independente continua disponível.

```powershell
node bin/dodocx.cjs sync --root saida-lote --manifest examples/resultados.json --handoff saida-lote/passagem.json --json
node bin/dodocx.cjs sync --root saida-lote --manifest resultados-aprovados.json --handoff saida-lote/passagem.json --apply --json
```

O manifesto de exemplo contém resultados pendentes. Para incorporar um resultado, inclua os artefatos nativos na raiz escolhida, confira os caminhos e registre a aprovação no manifesto. Sem `--apply`, a atualização permanece em prévia. Para documentos existentes, `init-regions` permite acrescentar marcadores com uma aprovação local explícita.

Em um perfil gerado, `sync-prepare --root projeto --out .mytools/sync-pendente.json --json` descobre os resultados em `.mytools/` e produz uma prévia. `sync-approve` registra os IDs aprovados com o hash da prévia. Consulte o [contrato](docs/contrato.md) para os comandos e limites.

## Destino e publicação

```powershell
node bin/dodocx.cjs export --from saida-lote --repo caminho-do-repo --folder docs/projeto --json
node bin/dodocx.cjs export --from saida-lote --repo caminho-do-repo --folder docs/projeto --apply --json
node bin/dodocx.cjs publish --repo caminho-do-repo --verify-github --json
```

A cópia local exige uma branch de trabalho com commit base e recusa colisões. A verificação GitHub é opcional e somente de leitura. O envio exige autorização específica, commit registrado, revisão de custos e identidade, repositório, visibilidade e branch esperados. O comando pode abrir PR. Nenhum comando faz merge ou altera GitHub Projects e issues.

## Referências

- [Contrato e comandos](docs/contrato.md)
- [Perfis documentais](docs/perfis-documentais.md)
- [Validação e limites](docs/validacao.md)
- [Retomada e decisões](docs/retomada.md)
- [Arquitetura local](docs/arquitetura-local.png) e [modelo editável](docs/arquitetura-local.json)

## Desenvolvimento

```powershell
npm test
```

Os testes opcionais de interoperabilidade estão descritos em [Validação](docs/validacao.md).
