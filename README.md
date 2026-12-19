# Dodocx

Ferramenta local para gerar e revisar documentação de projetos. A entrada descreve o escopo, os documentos desejados e os fatos disponíveis. A versão atual gera Markdown e uma passagem JSON opcional para o MyTools.

## Executar localmente

Requer Node.js 24 ou superior. A execução básica usa apenas recursos do Node.js, sem instalação de pacotes ou serviços externos.

```powershell
node bin/dodocx.cjs templates --json
node bin/dodocx.cjs generate --input examples/agenda.json --out saida-exemplo --handoff --json
node bin/dodocx.cjs validate saida-exemplo/passagem.json --json
node bin/dodocx.cjs review --input saida-exemplo/especificacao.md --out saida-exemplo/revisao.json --json
```

Use uma pasta de saída nova. O comando recusa substituir arquivos existentes. Para gerar somente os documentos, omita `--handoff`. A entrada também pode vir pela entrada padrão com `--input -`.

## Integração opcional

Quando `--flow` aponta para um fluxo MyTools v1 iniciado em `docs` com a ação `create`, o Dodocx confere o projeto e os títulos solicitados. Se houver etapas posteriores, gera também `passagem.json`. O resultado da etapa é gravado em `mytools-result-docs.json`, na pasta do fluxo.

```powershell
node bin/dodocx.cjs generate --input projeto/entrada.json --out projeto/docs/gerados --flow projeto/fluxo.json --json
node bin/dodocx.cjs review --input projeto/docs/existente.md --out projeto/docs/revisao.json --flow projeto/fluxo.json --json
```

Na revisão, o fluxo deve iniciar em `docs` com a ação `review`, e o arquivo deve constar na solicitação. Registre o resultado com a CLI do MyTools após conferir a saída.

## Referências

- [Contrato e comandos](docs/contrato.md)
- [Arquitetura local](docs/arquitetura-local.png) e [modelo editável](docs/arquitetura-local.json)
- [Validação e limites](docs/validacao.md)
- [Retomada e pendências](docs/retomada.md)

## Desenvolvimento

```powershell
node --test
```

Os testes de integração são opcionais e exigem cópias locais das ferramentas correspondentes. Veja as instruções em [Validação](docs/validacao.md).
