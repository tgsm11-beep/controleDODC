# Controle DODC — 2º CRBM

Painel gerencial responsivo do **2º Comando Regional de Bombeiro Militar (2º CRBM)** conectado em tempo real às múltiplas abas da planilha `Dashboard_Controle_Efetivo_QO_2CRBM-v2` no Google Sheets, com drill-down interativo nominal (prévia no hover e lista completa ao clicar nos números).

## Abas Integradas (`config.js`)

| Seção no Painel | Aba na Planilha | `gid` | Finalidade |
| --- | --- | --- | --- |
| **Dashboard** | `Dashboard_Efetivo_vs_QO` | `2` | Espelho consolidado (KPIs, Cedidos, Comparativo por Fração e Gráfico) |
| **Base Efetivo** | `Base_Controle_Efetivo` | `0` | Base nominal completa usada para consulta e drill-down dos números |
| **QO Oficial** | `QO_BG36_Oficial` | `3` | Quadro Organizacional oficial por posto/graduação (BG nº 36/2026) |
| **Controle / Apoio** | `Listas_Apoio` e `Responsável_Preenchimento` | `4` e `1` | Tabelas de padronização e contatos dos responsáveis pelo preenchimento |

## Como trocar `gid` ou URL publicada no `config.js`

Em `config.js`, edite o objeto `SHEET_TABS` alterando o `gid` ou substituindo `csvUrl` por um link gerado em **Arquivo → Compartilhar → Publicar na web** (formato CSV / `output=csv`):

```js
baseEfetivo: {
  key: "baseEfetivo",
  name: "Base_Controle_Efetivo",
  label: "Base Efetivo",
  gid: "0",
  csvUrl: "https://docs.google.com/spreadsheets/d/e/SEU_LINK_PUBLICADO/pub?gid=0&single=true&output=csv",
},
```

Todas as abas são carregadas em paralelo (`Promise.allSettled`) com cache-buster; caso alguma aba falhe, `fallback-data.js` entra automaticamente em ação sem interromper o painel.
