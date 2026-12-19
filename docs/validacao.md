# Validação local

## Testes disponíveis

`node --test` executa os testes locais. Os testes de integração exigem ferramentas locais opcionais e são marcados como ignorados quando os caminhos não são fornecidos.

`DODOCX_MYTOOLS_DIR` aponta para uma pasta com `fluxo-cli.cjs` e `fluxo-core.js` do commit MyTools `5618f6a44c117f4711032d9d4e9595da87843719`. Os testes conferem os hashes Git dos dois arquivos antes de executar a CLI.

`DODOCX_NODIAGRAMN_DIR` aponta para o diretório do Nodiagranm que contém `bin/nodiagranm.js`, `src/handoff.js` e suas dependências instaladas. O adaptador de passagem ainda estava em uma branch de desenvolvimento durante a verificação.

```powershell
$env:DODOCX_MYTOOLS_DIR = "caminho-para-mytools"
$env:DODOCX_NODIAGRAMN_DIR = "caminho-para-nodiagranm"
node --test
```

## Evidências verificadas

Com Node.js `24.22.3`, os 16 testes passaram com as duas integrações habilitadas.

- A geração independente e a passagem opcional preservam IDs, revisões, fontes e dúvidas.
- A validação rejeita referências inexistentes, ciclos, caminhos inválidos e saídas já existentes.
- A CLI do MyTools registrou e conferiu os resultados de criação e revisão. A alteração posterior de um documento foi detectada pelo MyTools.
- O adaptador local do Nodiagranm aceitou a passagem com metadados opcionais, gerou um modelo de atividade e PNG, e preservou a fonte direta na rastreabilidade.
- O fluxo completo registrou a documentação e o diagrama de atividade no MyTools. A opção `--omit-trace` mantém o arquivo de rastreabilidade ao lado do diagrama e o omite do resultado registrado, pois o contrato fixado não reconhece `diagram-trace`.
- A revisão produziu achados com linha e hash, mantendo o original intacto.
- O diagrama de arquitetura foi validado e renderizado com Nodiagranm 0.2.0.

A integração Nodiagranm foi testada na branch local `feat/mytools-passage-adapter`, base `4fabd996282c54f1e520c6832676ab2f0e3981f3`. O arquivo de adaptação estava sem commit. Seu SHA-256 no teste foi `2872443b9bda16bb92420969fdf542c806333ccc22f17f76d62c16a151887004`. Uma versão anterior do arquivo rejeitava `sources[].revision`. Os testes de cada extensão e da passagem completa confirmaram a correção local. A integração precisa ser repetida após a integração da branch do Nodiagranm. O teste de diagrama cobriu uma atividade linear. Casos de uso e implantação exigem contexto explícito no adaptador. O Nodiagranm limita textos e tamanho da entrada e até 78 passos na atividade.

## Meta de tokens

A meta de Pedro é economizar pelo menos 50% dos tokens em relação à documentação feita pelo Codex sem a ferramenta. Ainda não há medição nem aprovação de Pedro.

Compare o mesmo escopo, os mesmos documentos e os mesmos critérios de qualidade em duas execuções. Registre os tokens de entrada e saída disponíveis no ambiente, incluindo preparação da entrada estruturada, chamadas e correções. Calcule a economia como `(tokens sem Dodocx - tokens com Dodocx) / tokens sem Dodocx`. Registre também a qualidade e as diferenças observadas. Pedro aprova o resultado da comparação.
