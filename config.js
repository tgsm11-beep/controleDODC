/**
 * Configuração Multi-Abas do Painel Controle DODC - 2º CRBM
 * Planilha: Dashboard_Controle_Efetivo_QO_2CRBM-v2
 *
 * COMO CONFIGURAR OU TROCAR AS ABAS:
 * - Cada aba pode usar `gid` (exportação direta `export?format=csv&gid=...`)
 *   OU uma `csvUrl` publicada via "Arquivo > Compartilhar > Publicar na web" (`output=csv`).
 * - Se `csvUrl` estiver preenchida, ela tem prioridade sobre `gid`.
 */

const SHEET_ID = "1Bk7FALtXCGpwuPrMP1OVydbs8m92f_XwFR8NduhmSEg";

function buildSheetExportUrl(gid) {
  return `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=${gid}`;
}

const SHEET_TABS = {
  dashboard: {
    key: "dashboard",
    name: "Dashboard_Efetivo_vs_QO",
    label: "Dashboard",
    gid: "2",
    // Opcional: substitua por URL publicada ("Publicar na web" -> output=csv)
    csvUrl: buildSheetExportUrl("2"),
    viewUrl: `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit#gid=2`,
  },
  baseEfetivo: {
    key: "baseEfetivo",
    name: "Base_Controle_Efetivo",
    label: "Base Efetivo",
    gid: "0",
    // Opcional: substitua por URL publicada ("Publicar na web" -> output=csv)
    csvUrl: buildSheetExportUrl("0"),
    viewUrl: `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit#gid=0`,
  },
  qoOficial: {
    key: "qoOficial",
    name: "QO_BG36_Oficial",
    label: "QO Oficial",
    gid: "3",
    // Opcional: substitua por URL publicada ("Publicar na web" -> output=csv)
    csvUrl: buildSheetExportUrl("3"),
    viewUrl: `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit#gid=3`,
  },
  listasApoio: {
    key: "listasApoio",
    name: "Listas_Apoio",
    label: "Listas de Apoio",
    gid: "4",
    // Opcional: substitua por URL publicada ("Publicar na web" -> output=csv)
    csvUrl: buildSheetExportUrl("4"),
    viewUrl: `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit#gid=4`,
  },
  responsaveis: {
    key: "responsaveis",
    name: "Responsável_Preenchimento",
    label: "Responsáveis",
    gid: "1",
    // Opcional: substitua por URL publicada ("Publicar na web" -> output=csv)
    csvUrl: buildSheetExportUrl("1"),
    viewUrl: `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit#gid=1`,
  },
};

// Compatibilidade direta com referência principal (aba Dashboard_Efetivo_vs_QO)
const SHEET_CSV_URL = SHEET_TABS.dashboard.csvUrl;

const APP_CONFIG = {
  projectName: "Controle DODC - 2º CRBM",
  sheetId: SHEET_ID,
  sheetCsvUrl: SHEET_CSV_URL,
  sheetViewUrl: SHEET_TABS.dashboard.viewUrl,
  panelReferenceUrl: "https://controle-dodc.vercel.app",
  tabs: SHEET_TABS,
  unitOptions: ["Todos", "Sede 2º CRBM", "2º BBM", "5º BBM", "7º BBM"],
  fetchTimeoutMs: 15000,
};
