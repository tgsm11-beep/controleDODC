/**
 * Configuração do Painel Controle DODC - 2º CRBM
 * Espelho da aba Dashboard_Efetivo_vs_QO (gid=2) da planilha Dashboard_Controle_Efetivo_QO_2CRBM-v2
 *
 * COMO TROCAR A ABA DA PLANILHA:
 * 1) Link direto de exportação (planilha compartilhada como "Qualquer pessoa com o link - Leitor"):
 *    Altere o parâmetro &gid=NUMERO_DA_ABA no final da URL abaixo.
 *    Exemplo (aba Dashboard_Efetivo_vs_QO):
 *      ".../export?format=csv&gid=2"
 *
 * 2) Link gerado via "Arquivo > Compartilhar > Publicar na web" (formato CSV):
 *    Substitua SHEET_CSV_URL pela URL gerada (contendo output=csv).
 *    Exemplo:
 *      // const SHEET_CSV_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-..../pub?gid=2&single=true&output=csv";
 */

const SHEET_ID = "1Bk7FALtXCGpwuPrMP1OVydbs8m92f_XwFR8NduhmSEg";
const SHEET_GID = "2";

// URL principal usada pelo painel para leitura automática em tempo real (CSV da aba gid=2):
const SHEET_CSV_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=${SHEET_GID}`;

// Caso utilize "Publicar na web" (output=csv), descomente e substitua abaixo:
// const SHEET_CSV_URL = "https://docs.google.com/spreadsheets/d/e/SEU_LINK_PUBLICADO/pub?gid=2&single=true&output=csv";

const APP_CONFIG = {
  projectName: "Controle DODC - 2º CRBM",
  sheetTabName: "Dashboard_Efetivo_vs_QO",
  sheetId: SHEET_ID,
  sheetGid: SHEET_GID,
  sheetCsvUrl: SHEET_CSV_URL,
  sheetViewUrl: `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit#gid=${SHEET_GID}`,
  panelReferenceUrl: "https://controle-dodc.vercel.app",
  fetchTimeoutMs: 15000,
};
