# Controle DODC — 2º CRBM (`Dashboard_Efetivo_vs_QO`)

Painel gerencial responsivo do **2º Comando Regional de Bombeiro Militar (2º CRBM)**, espelhando visualmente a aba **`Dashboard_Efetivo_vs_QO`** (`gid=2`) da planilha `Dashboard_Controle_Efetivo_QO_2CRBM-v2` no Google Sheets, com fallback automático em `fallback-data.js`.

## Estrutura do Projeto

- `index.html` — Layout institucional espelhando a aba `Dashboard_Efetivo_vs_QO` (Banner, 5 KPIs, Quadro de Militares Cedidos, Comparativo Detalhado por Fração, Resumos Consolidados e Diagnóstico Regional)
- `styles.css` — Paleta de cores exata da planilha, alinhamento tabular (`tabular-nums`) e rolagem horizontal limpa em telas móveis
- `config.js` — Configuração da URL CSV da planilha (`gid=2`)
- `fallback-data.js` — Dados consolidados de referência utilizados caso o CSV do Google Sheets não carregue
- `app.js` — Leitura automática do CSV via PapaParse, mapeamento das seções e renderização dinâmica
- `vercel.json` — Roteamento limpo e cabeçalhos de cache para publicação na Vercel

## Como trocar a aba da planilha no `config.js`

Edite `SHEET_GID` ou `SHEET_CSV_URL` no arquivo `config.js`:

```js
const SHEET_ID = "1Bk7FALtXCGpwuPrMP1OVydbs8m92f_XwFR8NduhmSEg";
const SHEET_GID = "2";
const SHEET_CSV_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=${SHEET_GID}`;
```

Caso utilize **Arquivo → Compartilhar → Publicar na web** (CSV), substitua `SHEET_CSV_URL` pela URL gerada contendo `output=csv`.
