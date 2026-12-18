/**
 * Controle DODC - 2º CRBM
 * Integração multi-abas em paralelo (Promise.allSettled) com Google Sheets,
 * navegação entre Dashboard / Base Efetivo / QO Oficial / Controle & Apoio,
 * filtro global persistente de CRBM/BBM e drill-down nominal interativo (hover + clique).
 */

(function () {
  "use strict";

  // =========================================================================
  // ESTADO GLOBAL DA APLICAÇÃO
  // =========================================================================
  const state = {
    activeView: "dashboard", // "dashboard" | "base" | "qo" | "apoio"
    selectedUnit: "Todos", // "Todos" | "Sede 2º CRBM" | "2º BBM" | "5º BBM" | "7º BBM"
    searchFracao: "",
    baseSearch: "",
    baseSituacao: "all",
    baseCategoria: "all",
    qoSearch: "",

    dashboard: cloneJson(FALLBACK_DASHBOARD_DATA),
    baseEfetivo: cloneJson(FALLBACK_EXTRA_TABS.baseEfetivo),
    qoOficial: cloneJson(FALLBACK_EXTRA_TABS.qoOficial),
    listasApoio: cloneJson(FALLBACK_EXTRA_TABS.listasApoio),
    responsaveis: { headers: [], rows: cloneJson(FALLBACK_EXTRA_TABS.responsaveis) },

    tabStatus: {
      dashboard: "loading", // "loading" | "live" | "fallback"
      baseEfetivo: "loading",
      qoOficial: "loading",
      listasApoio: "loading",
      responsaveis: "loading",
    },
    lastSync: null,
    isLoading: false,

    // Registro de botões interativos e estado do drawer
    triggerRegistry: new Map(),
    triggerSeq: 0,
    activeTooltipTrigger: null,
    drawer: {
      isOpen: false,
      title: "",
      expectedCount: null,
      records: [],
      search: "",
      divergenceMessage: "",
      lastFocusEl: null,
    },
  };

  // =========================================================================
  // REFERÊNCIAS DO DOM
  // =========================================================================
  const el = {
    syncStatusPill: document.getElementById("sync-status-pill"),
    syncStatusDot: document.getElementById("sync-status-dot"),
    syncStatusText: document.getElementById("sync-status-text"),
    tabsSyncDetail: document.getElementById("tabs-sync-detail"),
    topSheetLink: document.getElementById("top-sheet-link"),
    footerSheetLink: document.getElementById("footer-sheet-link"),
    footerPanelLink: document.getElementById("footer-panel-link"),
    btnRefresh: document.getElementById("btn-refresh"),
    btnPrint: document.getElementById("btn-print"),
    refreshIcon: document.getElementById("refresh-icon"),
    refreshLabel: document.getElementById("refresh-label"),

    mainViewTabs: document.getElementById("main-view-tabs"),
    badgeBaseCount: document.getElementById("badge-base-count"),
    globalUnitPills: document.getElementById("global-unit-pills"),
    dashboardUnitIndicator: document.getElementById("dashboard-unit-indicator"),

    fallbackNotice: document.getElementById("fallback-notice"),
    fallbackNoticeText: document.getElementById("fallback-notice-text"),
    btnRetryInline: document.getElementById("btn-retry-inline"),

    viewDashboard: document.getElementById("view-dashboard"),
    viewBase: document.getElementById("view-base"),
    viewQo: document.getElementById("view-qo"),
    viewApoio: document.getElementById("view-apoio"),

    bannerLine1: document.getElementById("banner-line-1"),
    bannerLine2: document.getElementById("banner-line-2"),
    bannerLine3: document.getElementById("banner-line-3"),

    kpiQoValue: document.getElementById("kpi-qo-value"),
    kpiQoSub: document.getElementById("kpi-qo-sub"),
    kpiProntoBtn: document.getElementById("kpi-pronto-btn"),
    kpiProntoValue: document.getElementById("kpi-pronto-value"),
    kpiProntoSub: document.getElementById("kpi-pronto-sub"),
    kpiClaroValue: document.getElementById("kpi-claro-value"),
    kpiClaroSub: document.getElementById("kpi-claro-sub"),
    kpiCedidosBtn: document.getElementById("kpi-cedidos-btn"),
    kpiCedidosValue: document.getElementById("kpi-cedidos-value"),
    kpiCedidosSub: document.getElementById("kpi-cedidos-sub"),
    kpiSuplementarBtn: document.getElementById("kpi-suplementar-btn"),
    kpiSuplementarValue: document.getElementById("kpi-suplementar-value"),
    kpiSuplementarSub: document.getElementById("kpi-suplementar-sub"),

    tbodyCedidos: document.getElementById("tbody-cedidos"),
    tbodyComparativo: document.getElementById("tbody-comparativo"),
    tbodyResumoConsolidado: document.getElementById("tbody-resumo-consolidado"),
    tbodySuplementar: document.getElementById("tbody-suplementar"),
    regionalChartContainer: document.getElementById("regional-chart-container"),
    searchFracao: document.getElementById("search-fracao"),

    baseCounter: document.getElementById("base-counter"),
    baseSearch: document.getElementById("base-search"),
    baseSituacaoFilter: document.getElementById("base-situacao-filter"),
    baseCategoriaFilter: document.getElementById("base-categoria-filter"),
    btnBaseCopy: document.getElementById("btn-base-copy"),
    btnBaseClear: document.getElementById("btn-base-clear"),
    tbodyBaseEfetivo: document.getElementById("tbody-base-efetivo"),

    tituloQoOficial: document.getElementById("titulo-qo-oficial"),
    qoSearch: document.getElementById("qo-search"),
    tbodyQoOficial: document.getElementById("tbody-qo-oficial"),

    theadResponsaveis: document.getElementById("thead-responsaveis"),
    tbodyResponsaveis: document.getElementById("tbody-responsaveis"),
    listasApoioGrid: document.getElementById("listas-apoio-grid"),

    metricTooltip: document.getElementById("metric-tooltip"),
    drilldownDrawer: document.getElementById("drilldown-drawer"),
    drawerTitle: document.getElementById("drawer-title"),
    drawerCountBadge: document.getElementById("drawer-count-badge"),
    drawerExpectedMeta: document.getElementById("drawer-expected-meta"),
    drawerDivergenceAlert: document.getElementById("drawer-divergence-alert"),
    drawerDivergenceText: document.getElementById("drawer-divergence-text"),
    drawerSearch: document.getElementById("drawer-search"),
    btnCopyDrawer: document.getElementById("btn-copy-drawer"),
    copyDrawerLabel: document.getElementById("copy-drawer-label"),
    drawerList: document.getElementById("drawer-list"),
    drawerFooterInfo: document.getElementById("drawer-footer-info"),
    drawerCloseBtn: document.getElementById("drawer-close-btn"),
    drawerFooterClose: document.getElementById("drawer-footer-close"),

    lastSync: document.getElementById("last-sync"),
  };

  // =========================================================================
  // UTILITÁRIOS
  // =========================================================================
  function cloneJson(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function cleanCell(v) {
    if (v == null) return "";
    return String(v).replace(/^\uFEFF/, "").trim();
  }

  function normalizeText(v) {
    return cleanCell(v)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/\s+/g, " ");
  }

  function escapeHtml(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function parseInteger(v) {
    const str = cleanCell(v).replace(/\./g, "").replace(/,/g, ".");
    const num = Number(str.replace(/[^\d.-]/g, ""));
    return Number.isFinite(num) ? Math.round(num) : 0;
  }

  function formatInt(n) {
    const val = Number.isFinite(Number(n)) ? Math.round(Number(n)) : 0;
    return val.toLocaleString("pt-BR");
  }

  function formatPercent(val, num, den) {
    const raw = cleanCell(val);
    if (raw && raw.includes("%")) return raw;
    if (den > 0) {
      return ((num / den) * 100).toFixed(1).replace(".", ",") + "%";
    }
    return "0,0%";
  }

  function formatDateTimePtBR(date) {
    return new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).format(date);
  }

  function buildTabCsvUrl(tabCfg) {
    if (!tabCfg) return "";
    const base =
      cleanCell(tabCfg.csvUrl) ||
      (tabCfg.gid != null && tabCfg.gid !== ""
        ? `https://docs.google.com/spreadsheets/d/${APP_CONFIG.sheetId}/export?format=csv&gid=${tabCfg.gid}`
        : "");
    if (!base) return "";
    const sep = base.includes("?") ? "&" : "?";
    return `${base}${sep}_t=${Date.now()}`;
  }

  function canonicalUnitKey(label) {
    const norm = normalizeText(label);
    if (!norm || norm === "todos" || norm.includes("total geral") || norm.includes("total regional")) {
      return "Todos";
    }
    if (norm.includes("2º crbm") || norm.includes("2 crbm") || norm.includes("sede regional")) {
      return "Sede 2º CRBM";
    }
    if (norm.includes("2º bbm") || norm.includes("2 bbm") || norm.includes("sao leopoldo")) {
      return "2º BBM";
    }
    if (norm.includes("5º bbm") || norm.includes("5 bbm") || norm.includes("caxias do sul")) {
      return "5º BBM";
    }
    if (norm.includes("7º bbm") || norm.includes("7 bbm") || norm.includes("passo fundo")) {
      return "7º BBM";
    }
    return "";
  }

  function inferGroupFromLabel(label, currentGroup) {
    const norm = normalizeText(label);
    if (norm.includes("total geral")) return "TOTAL";
    const key = canonicalUnitKey(label);
    if (key && key !== "Todos") return key;
    return currentGroup || "Sede 2º CRBM";
  }

  function classifyRankBucket(posto) {
    const norm = normalizeText(posto);
    if (norm.includes("pme") || norm.includes("temporario") || norm.includes("cab")) {
      return "suplementar";
    }
    if (norm.includes("tenente - coronel") || norm.includes("tenente-coronel") || norm.includes("ten cel") || norm.includes("tcel")) {
      return "tcel";
    }
    if (norm.includes("coronel")) return "cel";
    if (norm.includes("major")) return "maj";
    if (norm.includes("capitao")) return "cap";
    if (norm.includes("1º tenente") || norm.includes("1o tenente") || norm.includes("1 tenente") || norm.includes("aluno oficial")) {
      return "ten";
    }
    if (norm.includes("1º sargento") || norm.includes("1o sargento") || norm.includes("1 sargento")) {
      return "sgt1";
    }
    if (norm.includes("2º sargento") || norm.includes("2o sargento") || norm.includes("2 sargento") || norm.includes("3º sargento") || norm.includes("3 sargento")) {
      return "sgt2";
    }
    if (norm.includes("soldado")) return "sd";
    return "outro";
  }

  function getSituacaoBadgeClass(situacao) {
    const norm = normalizeText(situacao);
    if (norm.includes("cedido")) return "sit-cedido";
    if (norm.includes("afastado") || norm.includes("lts")) return "sit-afastado";
    if (norm.includes("pronto")) return "sit-pronto";
    return "sit-outro";
  }

  // =========================================================================
  // FETCH GENÉRICO DE UMA ABA CSV
  // =========================================================================
  async function fetchTabCsv(tabCfg) {
    const url = buildTabCsvUrl(tabCfg);
    if (!url) {
      throw new Error(`Aba ${tabCfg.name} sem URL/gid configurado.`);
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(
      () => controller.abort(),
      APP_CONFIG.fetchTimeoutMs || 15000
    );

    try {
      const response = await fetch(url, {
        method: "GET",
        cache: "no-store",
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} em ${tabCfg.name}`);
      }

      const contentType = (response.headers.get("content-type") || "").toLowerCase();
      const text = await response.text();
      const head = text.trim().slice(0, 200).toLowerCase();

      if (
        contentType.includes("text/html") ||
        head.startsWith("<!doctype html") ||
        head.startsWith("<html")
      ) {
        throw new Error(`Aba ${tabCfg.name} retornou HTML (verifique permissão pública/gid).`);
      }

      return text.replace(/^\uFEFF/, "");
    } catch (err) {
      clearTimeout(timeoutId);
      throw err;
    }
  }

  // =========================================================================
  // PARSERS DAS 5 ABAS
  // =========================================================================
  function parseRawMatrix(csvText) {
    if (typeof Papa === "undefined") {
      throw new Error("PapaParse não foi carregado.");
    }
    const parsed = Papa.parse(csvText, {
      header: false,
      skipEmptyLines: false,
      dynamicTyping: false,
    });
    return parsed.data || [];
  }

  function findRowIndex(rows, predicate, startIdx = 0) {
    for (let i = startIdx; i < rows.length; i++) {
      if (predicate(rows[i], i)) return i;
    }
    return -1;
  }

  function rowJoinedNorm(row) {
    return normalizeText((row || []).join(" "));
  }

  function extractNonEmptyCols(row) {
    const cols = [];
    (row || []).forEach((cell, idx) => {
      const txt = cleanCell(cell);
      if (txt !== "") cols.push({ idx, text: txt, norm: normalizeText(txt) });
    });
    return cols;
  }

  function getCellAt(row, colIdx) {
    if (!row || colIdx < 0 || colIdx >= row.length) return "";
    return cleanCell(row[colIdx]);
  }

  // --- 1. Dashboard_Efetivo_vs_QO (gid=2) ---
  function parseDashboardCsv(csvText) {
    const rows = parseRawMatrix(csvText);
    if (rows.length < 10) {
      throw new Error("CSV vazio para Dashboard_Efetivo_vs_QO.");
    }

    const result = cloneJson(FALLBACK_DASHBOARD_DATA);
    let parsedAnySection = false;

    const kpiLabelRowIdx = findRowIndex(rows, (r) => {
      const joined = rowJoinedNorm(r);
      return (
        joined.includes("qo previsto regional") &&
        (joined.includes("efetivo real pronto") || joined.includes("claro real"))
      );
    });

    if (kpiLabelRowIdx !== -1 && kpiLabelRowIdx + 1 < rows.length) {
      const labelCols = extractNonEmptyCols(rows[kpiLabelRowIdx]);
      const valRow = rows[kpiLabelRowIdx + 1] || [];
      const subRow = rows[kpiLabelRowIdx + 2] || [];

      labelCols.forEach(({ idx, norm }) => {
        const val = getCellAt(valRow, idx);
        const sub = getCellAt(subRow, idx);
        if (!val) return;
        if (norm.includes("qo previsto")) {
          result.kpis.qoPrevisto.value = parseInteger(val);
          if (sub) result.kpis.qoPrevisto.subtitle = sub;
          parsedAnySection = true;
        } else if (norm.includes("efetivo real pronto")) {
          result.kpis.efetivoPronto.value = parseInteger(val);
          if (sub) result.kpis.efetivoPronto.subtitle = sub;
          parsedAnySection = true;
        } else if (norm.includes("claro real")) {
          result.kpis.claroReal.value = parseInteger(val);
          if (sub) result.kpis.claroReal.subtitle = sub;
          parsedAnySection = true;
        } else if (norm.includes("militares cedidos")) {
          result.kpis.militaresCedidos.value = parseInteger(val);
          if (sub) result.kpis.militaresCedidos.subtitle = sub;
          parsedAnySection = true;
        } else if (norm.includes("forca suplementar")) {
          result.kpis.forcaSuplementar.value = parseInteger(val);
          if (sub) result.kpis.forcaSuplementar.subtitle = sub;
          parsedAnySection = true;
        }
      });
    }

    const cedidosHeaderIdx = findRowIndex(rows, (r) => {
      const joined = rowJoinedNorm(r);
      return (
        joined.includes("unidade de origem") &&
        (joined.includes("cedidos") || joined.includes("efetivo carreira"))
      );
    });

    if (cedidosHeaderIdx !== -1) {
      const headerCols = extractNonEmptyCols(rows[cedidosHeaderIdx]);
      const colOf = (rx, fallbackPos) => {
        const found = headerCols.find((c) => rx.test(c.norm));
        return found ? found.idx : headerCols[fallbackPos] ? headerCols[fallbackPos].idx : -1;
      };

      const cBat = colOf(/batalhao|unidade de origem/, 0);
      const cOutras = colOf(/outras obms/, 1);
      const cExt = colOf(/externos|prefeitura/, 2);
      const cTot = colOf(/total de cedidos/, 3);
      const cDet = colOf(/prazo determinado/, 4);
      const cIndet = colOf(/prazo indeterminado/, 5);
      const cCarr = colOf(/efetivo carreira/, 6);
      const cPct = colOf(/% do efetivo/, 7);
      const cDest = colOf(/destinos|status/, 8);
      const cImp = colOf(/impacto/, 9);

      const parsedCedidos = [];
      for (let i = cedidosHeaderIdx + 1; i < rows.length; i++) {
        const r = rows[i];
        const bat = getCellAt(r, cBat);
        if (!bat) {
          if (parsedCedidos.length > 0) break;
          continue;
        }
        const normBat = normalizeText(bat);
        if (normBat.includes("comparativo detalhado")) break;
        const isTotal = normBat.includes("total regional");
        const totalCed = parseInteger(getCellAt(r, cTot));
        const carreira = parseInteger(getCellAt(r, cCarr));

        parsedCedidos.push({
          batalhao: bat,
          unitKey: isTotal ? "Todos" : canonicalUnitKey(bat) || bat,
          cedidosOutrasObms: parseInteger(getCellAt(r, cOutras)),
          cedidosExternos: parseInteger(getCellAt(r, cExt)),
          totalCedidos: totalCed,
          prazoDeterminado: parseInteger(getCellAt(r, cDet)),
          prazoIndeterminado: parseInteger(getCellAt(r, cIndet)),
          efetivoCarreira: carreira,
          percentualCedido: formatPercent(getCellAt(r, cPct), totalCed, carreira),
          destinosRecorrentes: getCellAt(r, cDest),
          impactoEscalas: getCellAt(r, cImp),
          isTotal,
        });
        if (isTotal) break;
      }

      if (parsedCedidos.length >= 2) {
        result.cedidos.rows = parsedCedidos;
        parsedAnySection = true;
      }
    }

    const compHeaderIdx = findRowIndex(rows, (r) => {
      const joined = rowJoinedNorm(r);
      return (
        (joined.includes("fracao") || joined.includes("subunidade")) &&
        joined.includes("qo previsto")
      );
    });

    if (compHeaderIdx !== -1) {
      const headerCols = extractNonEmptyCols(rows[compHeaderIdx]);
      const colOf = (rx, fallbackPos) => {
        const found = headerCols.find((c) => rx.test(c.norm));
        return found ? found.idx : headerCols[fallbackPos] ? headerCols[fallbackPos].idx : -1;
      };

      const cFracao = colOf(/fracao|subunidade/, 0);
      const cQo = colOf(/qo previsto/, 1);
      const cCarr = colOf(/carreira cadastrado/, 2);
      const cCed = colOf(/cedidos/, 3);
      const cAfast = colOf(/afastados|lts/, 4);
      const cPronto = colOf(/efetivo real pronto/, 5);
      const cClaro = colOf(/claro real|deficit/, 6);
      const cCob = colOf(/cobertura/, 7);
      const cPme = colOf(/\bpme\b/, 8);
      const cTemp = colOf(/temporario/, 9);
      const cCab = colOf(/\bcab\b/, 10);
      const cTotSupl = colOf(/total suplementar/, 11);
      const cForca = colOf(/forca total/, 12);

      const parsedComp = [];
      let currentGroup = "Sede 2º CRBM";

      for (let i = compHeaderIdx + 1; i < rows.length; i++) {
        const r = rows[i];
        const fracao = getCellAt(r, cFracao);
        if (!fracao) {
          if (parsedComp.length > 0) break;
          continue;
        }
        const normFracao = normalizeText(fracao);
        if (normFracao.includes("resumo consolidado")) break;

        let rowType = "item";
        if (normFracao.startsWith("total geral")) rowType = "total";
        else if (normFracao.startsWith("subtotal")) rowType = "subtotal";

        currentGroup = inferGroupFromLabel(fracao, currentGroup);
        const qo = parseInteger(getCellAt(r, cQo));
        const pronto = parseInteger(getCellAt(r, cPronto));

        parsedComp.push({
          fracao,
          group: currentGroup,
          qoPrevisto: qo,
          carreiraCadastrado: parseInteger(getCellAt(r, cCarr)),
          cedidos: parseInteger(getCellAt(r, cCed)),
          afastados: parseInteger(getCellAt(r, cAfast)),
          efetivoPronto: pronto,
          claroReal: parseInteger(getCellAt(r, cClaro)),
          coberturaQo: formatPercent(getCellAt(r, cCob), pronto, qo),
          pme: parseInteger(getCellAt(r, cPme)),
          temporario: parseInteger(getCellAt(r, cTemp)),
          cab: parseInteger(getCellAt(r, cCab)),
          totalSuplementar: parseInteger(getCellAt(r, cTotSupl)),
          forcaTotal: parseInteger(getCellAt(r, cForca)),
          rowType,
        });
        if (rowType === "total") break;
      }

      if (parsedComp.length >= 3) {
        result.comparativo.rows = parsedComp;
        parsedAnySection = true;

        const subtotals = parsedComp.filter((r) => r.rowType === "subtotal");
        const grandTotal = parsedComp.find((r) => r.rowType === "total");

        if (subtotals.length >= 2) {
          const prettyBatalhaoName = (label) => {
            const k = canonicalUnitKey(label);
            if (k === "Sede 2º CRBM") return "Sede 2º CRBM";
            if (k === "2º BBM") return "2º BBM (São Leopoldo)";
            if (k === "5º BBM") return "5º BBM (Caxias do Sul)";
            if (k === "7º BBM") return "7º BBM (Passo Fundo)";
            return label.replace(/^SUBTOTAL\s+/i, "").trim();
          };

          result.resumoConsolidado = subtotals.map((s) => ({
            batalhao: prettyBatalhaoName(s.fracao),
            unitKey: s.group,
            qoPrevisto: s.qoPrevisto,
            efetivoPronto: s.efetivoPronto,
            forcaTotal: s.forcaTotal,
            totalCedidos: s.cedidos,
          }));

          result.suplementarPorUnidade.rows = subtotals.map((s) => ({
            batalhao: prettyBatalhaoName(s.fracao),
            unitKey: s.group,
            pme: s.pme,
            temporario: s.temporario,
            cab: s.cab,
            total: s.totalSuplementar,
          }));
        }

        if (grandTotal) {
          result.suplementarPorUnidade.total = {
            batalhao: "TOTAL REGIONAL SUPLEMENTAR",
            unitKey: "Todos",
            pme: grandTotal.pme,
            temporario: grandTotal.temporario,
            cab: grandTotal.cab,
            total: grandTotal.totalSuplementar,
          };
        }
      }
    }

    if (!parsedAnySection) {
      throw new Error("Estrutura de Dashboard_Efetivo_vs_QO não reconhecida.");
    }
    return result;
  }

  // --- 2. Base_Controle_Efetivo (gid=0) ---
  function parseBaseEfetivoCsv(csvText) {
    const rows = parseRawMatrix(csvText);
    const headerIdx = findRowIndex(rows, (r) => {
      const joined = rowJoinedNorm(r);
      return (
        (joined.includes("batalhao") || joined.includes("bbm")) &&
        (joined.includes("nome completo") || joined.includes("matricula"))
      );
    });
    if (headerIdx === -1) {
      throw new Error("Cabeçalho de Base_Controle_Efetivo não encontrado.");
    }

    const headerCols = extractNonEmptyCols(rows[headerIdx]);
    const colOf = (rx, fallbackIdx) => {
      const found = headerCols.find((c) => rx.test(c.norm));
      return found ? found.idx : fallbackIdx;
    };

    const cBbm = colOf(/batalhao|bbm/, 0);
    const cFracao = colOf(/fracao|subunidade/, 1);
    const cId = colOf(/matricula|\bid\b/, 2);
    const cNome = colOf(/nome completo/, 3);
    const cPosto = colOf(/posto|graduacao/, 4);
    const cGuerra = colOf(/nome de guerra/, 5);
    const cSit = colOf(/situacao/, 6);
    const cDestino = colOf(/destino/, 7);
    const cPrazo = colOf(/prazo/, 8);
    const cFuncao = colOf(/funcao/, 9);
    const cCov = colOf(/\bcov\b/, 10);
    const cObs = colOf(/observac/, 11);

    const records = [];
    for (let i = headerIdx + 1; i < rows.length; i++) {
      const r = rows[i];
      const nome = getCellAt(r, cNome);
      const batalhao = getCellAt(r, cBbm);
      if (!nome && !batalhao) continue;

      const fracao = getCellAt(r, cFracao);
      const posto = getCellAt(r, cPosto);
      const situacao = getCellAt(r, cSit);
      const prazo = getCellAt(r, cPrazo);
      const destino = getCellAt(r, cDestino);
      const funcao = getCellAt(r, cFuncao);
      const idFunc = getCellAt(r, cId);
      const nomeGuerra = getCellAt(r, cGuerra);
      const cov = getCellAt(r, cCov);
      const obs = getCellAt(r, cObs);

      const postoNorm = normalizeText(posto);
      const sitNorm = normalizeText(situacao);
      const prazoNorm = normalizeText(prazo);

      const isPme = /\bpme\b/.test(postoNorm);
      const isTemporario = postoNorm.includes("temporario");
      const isCab = /\bcab\b/.test(postoNorm);
      const isSuplementar = isPme || isTemporario || isCab;
      const isCarreira = !isSuplementar;

      const isCedidoOutraObm =
        sitNorm.includes("cedido") && (sitNorm.includes("outra obm") || sitNorm.startsWith("2"));
      const isCedidoExterno =
        sitNorm.includes("cedido") &&
        (sitNorm.includes("orgao externo") || sitNorm.includes("prefeitura") || sitNorm.startsWith("3"));
      const isCedido = sitNorm.includes("cedido") || isCedidoOutraObm || isCedidoExterno;

      const isAfastado =
        sitNorm.includes("afastado") ||
        sitNorm.includes("lts") ||
        sitNorm.startsWith("4") ||
        sitNorm.startsWith("5");

      const isPrazoIndeterminado = prazoNorm.includes("indeterminado");
      const isPrazoDeterminado = prazoNorm.includes("determinado") && !isPrazoIndeterminado;

      records.push({
        batalhao,
        unitKey: canonicalUnitKey(batalhao) || batalhao,
        fracao,
        fracaoNorm: normalizeText(fracao),
        idFunc,
        nome,
        nomeGuerra,
        posto,
        rankBucket: classifyRankBucket(posto),
        situacao,
        destino,
        prazo,
        funcao,
        cov,
        obs,
        isPme,
        isTemporario,
        isCab,
        isSuplementar,
        isCarreira,
        isCedido,
        isCedidoOutraObm,
        isCedidoExterno,
        isAfastado,
        isPrazoDeterminado,
        isPrazoIndeterminado,
        searchable: normalizeText(
          [batalhao, fracao, idFunc, nome, nomeGuerra, posto, situacao, destino, funcao, obs].join(" ")
        ),
      });
    }

    if (records.length === 0) {
      throw new Error("Base_Controle_Efetivo sem registros.");
    }
    return records;
  }

  // --- 3. QO_BG36_Oficial (gid=3) ---
  function parseQoOficialCsv(csvText) {
    const rows = parseRawMatrix(csvText);
    const subHeaderIdx = findRowIndex(rows, (r) => {
      const joined = rowJoinedNorm(r);
      return joined.includes("total qo") && joined.includes("forca total");
    });
    if (subHeaderIdx === -1) {
      throw new Error("Cabeçalho de QO_BG36_Oficial não encontrado.");
    }

    const titleRow = rows.slice(0, subHeaderIdx).find((r) => rowJoinedNorm(r).includes("quadro organizacional"));
    const titleText =
      (titleRow && titleRow.map(cleanCell).find(Boolean)) ||
      FALLBACK_EXTRA_TABS.qoOficial.title;

    // Descobre deslocamento da coluna Unidade (geralmente índice 1)
    const upperHeaderRow = rows[subHeaderIdx - 1] || [];
    const subRow = rows[subHeaderIdx] || [];
    const colUnidade = upperHeaderRow.findIndex((c) => normalizeText(c).includes("unidade"));
    const uIdx = colUnidade !== -1 ? colUnidade : 1;

    // Localiza primeiro "QO" logo após unidade
    const firstQoIdx = subRow.findIndex((c, idx) => idx > uIdx && normalizeText(c) === "qo");
    const baseCol = firstQoIdx !== -1 ? firstQoIdx : uIdx + 1;
    const obsIdx = upperHeaderRow.findIndex((c) => normalizeText(c).includes("observac"));

    const parsedRows = [];
    let currentGroup = "Sede 2º CRBM";
    let currentSubgroup = "";

    for (let i = subHeaderIdx + 1; i < rows.length; i++) {
      const r = rows[i];
      const unidade = getCellAt(r, uIdx);
      if (!unidade) continue;

      const normU = normalizeText(unidade);
      const numericCells = [];
      for (let k = baseCol; k < baseCol + 23; k++) {
        if (getCellAt(r, k) !== "") numericCells.push(k);
      }

      let rowType = "item";
      if (normU.startsWith("total geral")) {
        rowType = "total";
      } else if (normU.startsWith("total ") || normU.startsWith("subtotal")) {
        rowType = "subtotal";
      } else if (numericCells.length === 0) {
        // Faixa de seção (BBM/CRBM) ou subgrupo (Sede / 1ª Cia / 2ª Cia...)
        if (
          normU.includes("comando regional") ||
          normU.includes("batalhao de bombeiro")
        ) {
          rowType = "section";
        } else {
          rowType = "subgrupo";
          currentSubgroup = unidade;
        }
      }

      const inferred = canonicalUnitKey(unidade);
      if (inferred && inferred !== "Todos") {
        currentGroup = inferred;
        if (rowType === "section") currentSubgroup = "";
      }

      parsedRows.push({
        unidade,
        group: rowType === "total" ? "TOTAL" : currentGroup,
        subgroup: currentSubgroup,
        rowType,
        celQo: parseInteger(getCellAt(r, baseCol + 0)),
        celReal: parseInteger(getCellAt(r, baseCol + 1)),
        tcelQo: parseInteger(getCellAt(r, baseCol + 2)),
        tcelReal: parseInteger(getCellAt(r, baseCol + 3)),
        majQo: parseInteger(getCellAt(r, baseCol + 4)),
        majReal: parseInteger(getCellAt(r, baseCol + 5)),
        capQo: parseInteger(getCellAt(r, baseCol + 6)),
        capReal: parseInteger(getCellAt(r, baseCol + 7)),
        tenQo: parseInteger(getCellAt(r, baseCol + 8)),
        tenReal: parseInteger(getCellAt(r, baseCol + 9)),
        sgt1Qo: parseInteger(getCellAt(r, baseCol + 10)),
        sgt1Real: parseInteger(getCellAt(r, baseCol + 11)),
        sgt2Qo: parseInteger(getCellAt(r, baseCol + 12)),
        sgt2Real: parseInteger(getCellAt(r, baseCol + 13)),
        sdQo: parseInteger(getCellAt(r, baseCol + 14)),
        sdReal: parseInteger(getCellAt(r, baseCol + 15)),
        pme: parseInteger(getCellAt(r, baseCol + 16)),
        sdTemp: parseInteger(getCellAt(r, baseCol + 17)),
        cab: parseInteger(getCellAt(r, baseCol + 18)),
        totalQo: parseInteger(getCellAt(r, baseCol + 19)),
        totalReal: parseInteger(getCellAt(r, baseCol + 20)),
        totalSupl: parseInteger(getCellAt(r, baseCol + 21)),
        forcaTotal: parseInteger(getCellAt(r, baseCol + 22)),
        obs: obsIdx !== -1 ? getCellAt(r, obsIdx) : getCellAt(r, baseCol + 23),
      });
    }

    if (parsedRows.length === 0) {
      throw new Error("QO_BG36_Oficial sem linhas.");
    }

    return { title: titleText, rows: parsedRows };
  }

  // --- 4. Listas_Apoio (gid=4) ---
  function parseListasApoioCsv(csvText) {
    const rows = parseRawMatrix(csvText);
    const headerIdx = findRowIndex(rows, (r) => r.some((c) => cleanCell(c) !== ""));
    if (headerIdx === -1) throw new Error("Listas_Apoio vazia.");

    const headers = rows[headerIdx].map(cleanCell).filter(Boolean);
    const columns = {};
    headers.forEach((h) => {
      columns[h] = [];
    });

    for (let i = headerIdx + 1; i < rows.length; i++) {
      const r = rows[i];
      headers.forEach((h, idx) => {
        const val = cleanCell(r[idx]);
        if (val && !columns[h].includes(val)) {
          columns[h].push(val);
        }
      });
    }

    return { headers, columns };
  }

  // --- 5. Responsável_Preenchimento (gid=1) ---
  function parseResponsaveisCsv(csvText) {
    const rows = parseRawMatrix(csvText);
    const headerIdx = findRowIndex(rows, (r) => {
      const joined = rowJoinedNorm(r);
      return joined.includes("batalhao") && (joined.includes("responsavel") || joined.includes("telefone"));
    });
    if (headerIdx === -1) return { headers: [], rows: [] };

    const headers = rows[headerIdx].map(cleanCell).filter(Boolean);
    const outRows = [];
    for (let i = headerIdx + 1; i < rows.length; i++) {
      const r = rows[i];
      const vals = headers.map((_, idx) => cleanCell(r[idx]));
      if (vals.some(Boolean)) {
        outRows.push({
          unitKey: canonicalUnitKey(vals[0]) || vals[0],
          values: vals,
        });
      }
    }
    return { headers, rows: outRows };
  }

  // =========================================================================
  // CARREGAMENTO EM PARALELO DE TODAS AS ABAS (Promise.allSettled)
  // =========================================================================
  async function loadAllTabs() {
    if (state.isLoading) return;
    setLoading(true);

    const tabs = APP_CONFIG.tabs;
    const jobs = [
      { key: "dashboard", cfg: tabs.dashboard, parser: parseDashboardCsv },
      { key: "baseEfetivo", cfg: tabs.baseEfetivo, parser: parseBaseEfetivoCsv },
      { key: "qoOficial", cfg: tabs.qoOficial, parser: parseQoOficialCsv },
      { key: "listasApoio", cfg: tabs.listasApoio, parser: parseListasApoioCsv },
      { key: "responsaveis", cfg: tabs.responsaveis, parser: parseResponsaveisCsv },
    ];

    const settled = await Promise.allSettled(
      jobs.map(async (job) => {
        const csv = await fetchTabCsv(job.cfg);
        return job.parser(csv);
      })
    );

    const failedTabs = [];

    settled.forEach((outcome, idx) => {
      const job = jobs[idx];
      if (outcome.status === "fulfilled") {
        state[job.key] = outcome.value;
        state.tabStatus[job.key] = "live";
      } else {
        console.warn(`[Controle DODC] Fallback em ${job.cfg.name}:`, outcome.reason?.message || outcome.reason);
        state.tabStatus[job.key] = "fallback";
        failedTabs.push(job.cfg.name);
        if (job.key === "dashboard") {
          state.dashboard = cloneJson(FALLBACK_DASHBOARD_DATA);
        } else if (job.key === "baseEfetivo") {
          state.baseEfetivo = cloneJson(FALLBACK_EXTRA_TABS.baseEfetivo);
        } else if (job.key === "qoOficial") {
          state.qoOficial = cloneJson(FALLBACK_EXTRA_TABS.qoOficial);
        } else if (job.key === "listasApoio") {
          state.listasApoio = cloneJson(FALLBACK_EXTRA_TABS.listasApoio);
        } else if (job.key === "responsaveis") {
          state.responsaveis = { headers: [], rows: [] };
        }
      }
    });

    state.lastSync = new Date();
    setLoading(false);

    if (failedTabs.length > 0) {
      el.fallbackNoticeText.textContent = `Aba(s) em modo fallback (${failedTabs.join(", ")}). As demais abas seguem sincronizadas em tempo real com o Google Sheets.`;
      el.fallbackNotice.classList.remove("hidden");
    } else {
      el.fallbackNotice.classList.add("hidden");
    }

    populateBaseSituacaoFilter();
    updateSyncStatusUI();
    renderAll();
  }

  function setLoading(loading) {
    state.isLoading = loading;
    el.btnRefresh.disabled = loading;
    el.refreshIcon.classList.toggle("is-spinning", loading);
    el.refreshLabel.textContent = loading ? "Sincronizando..." : "Atualizar dados";

    if (loading) {
      el.syncStatusPill.className =
        "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-semibold bg-slate-100 text-slate-700 border border-slate-200";
      el.syncStatusDot.className = "w-2 h-2 rounded-full bg-amber-500 animate-pulse";
      el.syncStatusText.textContent = "Sincronizando abas com a planilha...";
    }
  }

  function updateSyncStatusUI() {
    if (state.lastSync) {
      el.lastSync.textContent = formatDateTimePtBR(state.lastSync);
    }

    const coreKeys = ["dashboard", "baseEfetivo", "qoOficial", "listasApoio"];
    const liveCount = coreKeys.filter((k) => state.tabStatus[k] === "live").length;
    el.tabsSyncDetail.textContent = `${liveCount}/${coreKeys.length} abas principais online`;
    el.badgeBaseCount.textContent = formatInt(state.baseEfetivo.length);

    if (liveCount === coreKeys.length) {
      el.syncStatusPill.className =
        "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200";
      el.syncStatusDot.className = "w-2 h-2 rounded-full bg-emerald-600";
      el.syncStatusText.textContent = "Google Sheets sincronizado (todas as abas)";
    } else if (liveCount > 0) {
      el.syncStatusPill.className =
        "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-semibold bg-amber-50 text-amber-900 border border-amber-200";
      el.syncStatusDot.className = "w-2 h-2 rounded-full bg-amber-500";
      el.syncStatusText.textContent = `Parcialmente sincronizado (${liveCount}/${coreKeys.length} abas)`;
    } else {
      el.syncStatusPill.className =
        "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-semibold bg-amber-50 text-amber-900 border border-amber-200";
      el.syncStatusDot.className = "w-2 h-2 rounded-full bg-amber-500";
      el.syncStatusText.textContent = "Dados de referência (Fallback)";
    }
  }

  // =========================================================================
  // MOTOR DE DRILL-DOWN NOMINAL (CRUZAMENTO EXATO COM Base_Controle_Efetivo)
  // =========================================================================
  function matchesMetric(person, metricKey) {
    switch (metricKey) {
      case "carreiraCadastrado":
      case "efetivoCarreira":
      case "totalReal":
        return person.isCarreira;
      case "cedidos":
      case "totalCedidos":
        return person.isCedido;
      case "cedidosOutrasObms":
        return person.isCedidoOutraObm;
      case "cedidosExternos":
        return person.isCedidoExterno;
      case "prazoDeterminado":
        return person.isCedido && person.isPrazoDeterminado;
      case "prazoIndeterminado":
        return person.isCedido && person.isPrazoIndeterminado;
      case "afastados":
        return person.isCarreira && person.isAfastado;
      case "efetivoPronto":
        return person.isCarreira && !person.isCedido && !person.isAfastado;
      case "pme":
        return person.isPme;
      case "temporario":
        return person.isTemporario;
      case "cab":
        return person.isCab;
      case "totalSuplementar":
        return person.isSuplementar;
      case "forcaTotal":
        return (person.isCarreira && !person.isCedido && !person.isAfastado) || person.isSuplementar;
      default:
        if (metricKey && metricKey.startsWith("rank:")) {
          const bucket = metricKey.slice(5);
          return person.isCarreira && person.rankBucket === bucket;
        }
        return true;
    }
  }

  function matchesDashboardFraction(person, unitKey, fracaoLabel, scopeType) {
    // 1. Filtra pela unidade (BBM/CRBM)
    if (unitKey && unitKey !== "Todos" && unitKey !== "TOTAL") {
      if (person.unitKey !== unitKey) return false;
    }

    if (scopeType === "total" || scopeType === "subtotal" || scopeType === "unit") {
      return true;
    }

    const fLabelNorm = normalizeText(fracaoLabel);
    const pFracNorm = person.fracaoNorm;

    // Sede 2º CRBM reúne todo o efetivo da Sede 2º CRBM
    if (unitKey === "Sede 2º CRBM" || fLabelNorm.includes("sede 2º crbm") || fLabelNorm.includes("sede 2 crbm")) {
      return person.unitKey === "Sede 2º CRBM";
    }

    // Sedes de Batalhão (SAdmC, SODC, ALI, SAvg + Comandante/Subcomandante)
    if (fLabelNorm.includes("sede ")) {
      return (
        pFracNorm.includes("sede") ||
        pFracNorm.includes("comandante") ||
        pFracNorm.includes("subcomandante")
      );
    }

    // Companhias (1ª Cia, 2ª Cia, 3ª Cia)
    const ciaMatch = fLabelNorm.match(/(\d)[ªaº°]?\s*cia/);
    if (ciaMatch) {
      const ciaNum = ciaMatch[1];
      const rx = new RegExp(`\\b${ciaNum}[ªaº°]?\\s*cia\\b`);
      return rx.test(pFracNorm);
    }

    // Fallback: tenta casar municípios entre parênteses ou substring
    const paren = fLabelNorm.match(/\(([^)]+)\)/);
    if (paren) {
      const tokens = paren[1].split(",").map((s) => s.trim()).filter((s) => s.length >= 4);
      if (tokens.some((tok) => pFracNorm.includes(tok))) return true;
    }

    return pFracNorm.includes(fLabelNorm.replace(/^•\s*/, ""));
  }

  function matchesQoRow(person, qoRow) {
    if (qoRow.rowType === "total") return true;
    if (qoRow.group && qoRow.group !== "TOTAL" && person.unitKey !== qoRow.group) {
      return false;
    }

    const uNorm = normalizeText(qoRow.unidade).replace(/^•\s*/, "").trim();
    const pFrac = person.fracaoNorm;

    if (qoRow.rowType === "subtotal") {
      if (uNorm.includes("sede ") && !uNorm.includes("sede regional")) {
        return pFrac.includes("sede") || pFrac.includes("comandante") || pFrac.includes("subcomandante");
      }
      const ciaMatch = uNorm.match(/(\d)[ªaº°]?\s*cia/);
      if (ciaMatch) {
        return new RegExp(`\\b${ciaMatch[1]}[ªaº°]?\\s*cia\\b`).test(pFrac);
      }
      return true;
    }

    // Linhas específicas do QO_BG36_Oficial
    if (uNorm.includes("cmt do 2")) return pFrac.includes("cmt do 2");
    if (uNorm.includes("(dac)")) return pFrac.includes("(dac)");
    if (uNorm.includes("(dodc)")) return pFrac.includes("(dodc)");
    if (uNorm.includes("(ari)")) return pFrac.includes("(ari)");
    if (uNorm.includes("(dlpf)")) return pFrac.includes("(dlpf)");
    if (uNorm.includes("(dcor)")) return pFrac.includes("(dcor)");
    if (uNorm.includes("(dsci)")) return pFrac.includes("(dsci)");

    if (uNorm.startsWith("subcomandante")) return pFrac.startsWith("subcomandante");
    if (uNorm.startsWith("comandante")) return pFrac.startsWith("comandante");
    if (uNorm === "sadmc" || uNorm.includes("sadm")) return pFrac.includes("(sadm)");
    if (uNorm === "sodc") return pFrac.includes("(sodc)");
    if (uNorm === "ali") return pFrac.includes("(ali)");
    if (uNorm === "sseg" || uNorm === "savg") return pFrac.includes("(sseg)");

    // Pelotões / municípios: extrai nome após " - " e antes de "("
    const dashParts = uNorm.split(" - ");
    if (dashParts.length >= 2) {
      const cityPart = dashParts[1].replace(/\([^)]*\)/g, "").trim();
      if (cityPart.length >= 4 && !cityPart.includes("cmt")) {
        return pFrac.includes(cityPart);
      }
    }

    return pFrac.includes(uNorm);
  }

  function queryDrilldownRecords(spec) {
    const base = state.baseEfetivo || [];
    if (base.length === 0) {
      return {
        records: [],
        divergence:
          "A aba Base_Controle_Efetivo ainda não pôde ser carregada do Google Sheets. Clique em 'Atualizar dados' para sincronizar a lista nominal.",
      };
    }

    const matched = base.filter((person) => {
      if (!matchesMetric(person, spec.metricKey)) return false;
      if (spec.source === "qo") {
        return matchesQoRow(person, spec.qoRow);
      }
      return matchesDashboardFraction(person, spec.unitKey, spec.fracaoLabel || "", spec.scopeType);
    });

    let divergence = "";
    if (typeof spec.expectedCount === "number" && matched.length !== spec.expectedCount) {
      divergence =
        `Aviso de divergência de chave/grafia: o indicador exibe ${formatInt(spec.expectedCount)} militar(es), ` +
        `mas a aba Base_Controle_Efetivo retornou ${formatInt(matched.length)} registro(s) para o recorte "${spec.title}". ` +
        `Verifique se há diferença de grafia nas colunas BATALHÃO (BBM), FRAÇÃO / SUBUNIDADE ou SITUAÇÃO DO MILITAR.`;
    }

    return { records: matched, divergence };
  }

  function registerTrigger(spec) {
    state.triggerSeq += 1;
    const id = `tr-${state.triggerSeq}`;
    state.triggerRegistry.set(id, spec);
    return id;
  }

  function renderMetricButtonHtml(value, spec) {
    const triggerId = registerTrigger({
      ...spec,
      expectedCount: Number(value),
    });
    return `<button type="button" class="metric-trigger" data-trigger-id="${triggerId}" aria-label="${escapeHtml(
      `${spec.title}: ${formatInt(value)} — clique para listar militares`
    )}">${formatInt(value)}</button>`;
  }

  // =========================================================================
  // TOOLTIP FLUTUANTE (HOVER / FOCUS) — GLOBAL NO BODY
  // =========================================================================
  function showMetricTooltip(triggerEl) {
    const triggerId = triggerEl.getAttribute("data-trigger-id");
    if (!triggerId) return;
    const spec = state.triggerRegistry.get(triggerId);
    if (!spec) return;

    state.activeTooltipTrigger = triggerEl;
    const { records, divergence } = queryDrilldownRecords(spec);
    const count = records.length;

    const plural = count === 1 ? "militar" : "militares";
    const headline =
      count > 0
        ? `Clique para ver ${formatInt(count)} ${plural}`
        : spec.expectedCount > 0
        ? `Indicador: ${formatInt(spec.expectedCount)} — clique para ver divergência`
        : "0 militares neste recorte — clique para confirmar";

    const previewItems = records.slice(0, 3).map((p) => {
      const display = p.nomeGuerra ? `${p.posto} — ${p.nome} (${p.nomeGuerra})` : `${p.posto} — ${p.nome}`;
      return `<li>• ${escapeHtml(display)}</li>`;
    });

    const extraCount = count - previewItems.length;
    const moreHtml =
      extraCount > 0
        ? `<div class="metric-tooltip-more">+ ${formatInt(extraCount)} outro(s) — clique para ver todos</div>`
        : "";

    const warnHtml = divergence
      ? `<div class="metric-tooltip-warn">⚠ Divergência detectada (planilha: ${formatInt(spec.expectedCount)} vs. base: ${formatInt(count)})</div>`
      : "";

    el.metricTooltip.innerHTML = `
      <div class="metric-tooltip-header">${escapeHtml(headline)}</div>
      ${previewItems.length ? `<ul class="metric-tooltip-list">${previewItems.join("")}</ul>` : ""}
      ${moreHtml}
      ${warnHtml}
    `;

    el.metricTooltip.setAttribute("aria-hidden", "false");
    el.metricTooltip.classList.add("is-visible");
    positionMetricTooltip(triggerEl);
  }

  function positionMetricTooltip(triggerEl) {
    const rect = triggerEl.getBoundingClientRect();
    const tip = el.metricTooltip;
    const tipRect = tip.getBoundingClientRect();
    const margin = 10;

    // Tenta posicionar acima; se não couber, posiciona abaixo
    let top = rect.top - tipRect.height - 8;
    if (top < margin) {
      top = rect.bottom + 8;
    }
    if (top + tipRect.height > window.innerHeight - margin) {
      top = Math.max(margin, window.innerHeight - tipRect.height - margin);
    }

    let left = rect.left + rect.width / 2 - tipRect.width / 2;
    if (left < margin) left = margin;
    if (left + tipRect.width > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - tipRect.width - margin);
    }

    tip.style.top = `${Math.round(top)}px`;
    tip.style.left = `${Math.round(left)}px`;
  }

  function hideMetricTooltip() {
    state.activeTooltipTrigger = null;
    el.metricTooltip.classList.remove("is-visible");
    el.metricTooltip.setAttribute("aria-hidden", "true");
  }

  // =========================================================================
  // DRAWER LATERAL / MODAL DE DRILL-DOWN NOMINAL
  // =========================================================================
  function openDrilldownFromTrigger(triggerEl) {
    const triggerId = triggerEl.getAttribute("data-trigger-id");
    if (!triggerId) return;
    const spec = state.triggerRegistry.get(triggerId);
    if (!spec) return;

    hideMetricTooltip();
    const { records, divergence } = queryDrilldownRecords(spec);

    state.drawer.isOpen = true;
    state.drawer.title = spec.title;
    state.drawer.expectedCount = spec.expectedCount;
    state.drawer.records = records;
    state.drawer.search = "";
    state.drawer.divergenceMessage = divergence;
    state.drawer.lastFocusEl = triggerEl;

    el.drawerTitle.textContent = spec.title;
    el.drawerSearch.value = "";
    el.copyDrawerLabel.textContent = "Copiar lista";

    if (divergence) {
      el.drawerDivergenceText.textContent = divergence;
      el.drawerDivergenceAlert.classList.remove("hidden");
    } else {
      el.drawerDivergenceAlert.classList.add("hidden");
    }

    renderDrawerList();
    el.drilldownDrawer.classList.remove("hidden");
    document.body.style.overflow = "hidden";
    el.drawerSearch.focus();
  }

  function closeDrilldownDrawer() {
    if (!state.drawer.isOpen) return;
    state.drawer.isOpen = false;
    el.drilldownDrawer.classList.add("hidden");
    document.body.style.overflow = "";
    if (state.drawer.lastFocusEl && typeof state.drawer.lastFocusEl.focus === "function") {
      state.drawer.lastFocusEl.focus();
    }
  }

  function getFilteredDrawerRecords() {
    const q = normalizeText(state.drawer.search);
    if (!q) return state.drawer.records;
    const tokens = q.split(" ").filter(Boolean);
    return state.drawer.records.filter((r) => tokens.every((t) => r.searchable.includes(t)));
  }

  function renderDrawerList() {
    const all = state.drawer.records;
    const filtered = getFilteredDrawerRecords();
    const plural = all.length === 1 ? "militar" : "militares";

    el.drawerCountBadge.textContent = `${formatInt(all.length)} ${plural}`;
    el.drawerExpectedMeta.textContent =
      typeof state.drawer.expectedCount === "number"
        ? `Indicador na tabela: ${formatInt(state.drawer.expectedCount)}`
        : "";
    el.drawerFooterInfo.textContent =
      filtered.length === all.length
        ? `Exibindo ${formatInt(filtered.length)} de ${formatInt(all.length)} registro(s)`
        : `Filtro interno: ${formatInt(filtered.length)} de ${formatInt(all.length)} registro(s)`;

    if (filtered.length === 0) {
      el.drawerList.innerHTML = `
        <div class="bg-white border border-slate-200 rounded-lg p-6 text-center text-xs text-slate-500">
          ${
            all.length === 0
              ? "Nenhum militar listado para este recorte em Base_Controle_Efetivo."
              : "Nenhum militar corresponde ao termo pesquisado nesta lista."
          }
        </div>
      `;
      return;
    }

    el.drawerList.innerHTML = filtered
      .map((p) => {
        const badgeClass = getSituacaoBadgeClass(p.situacao);
        const destinoFunc = [
          p.funcao,
          p.destino && normalizeText(p.destino) !== "nao se aplica" ? `Destino: ${p.destino}` : "",
        ]
          .filter(Boolean)
          .join(" • ");

        return `
          <article class="bg-white border border-slate-200 rounded-lg p-3 shadow-2xs hover:border-[#163663]/40 transition">
            <div class="flex flex-wrap items-start justify-between gap-2">
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-1.5">
                  <span class="text-[11px] font-bold text-[#163663] bg-[#e8eff8] px-2 py-0.5 rounded">
                    ${escapeHtml(p.posto || "Sem posto")}
                  </span>
                  <span class="font-mono text-[11px] text-slate-500">
                    ID: ${escapeHtml(p.idFunc || "—")}
                  </span>
                </div>
                <h4 class="text-xs sm:text-sm font-bold text-slate-900 mt-1">
                  ${escapeHtml(p.nome)}
                  ${
                    p.nomeGuerra
                      ? `<span class="font-medium text-slate-500 text-xs">(${escapeHtml(p.nomeGuerra)})</span>`
                      : ""
                  }
                </h4>
              </div>
              <span class="sit-badge ${badgeClass}">${escapeHtml(p.situacao || "Não informada")}</span>
            </div>

            <div class="mt-2 pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-slate-600">
              <div><strong class="text-slate-500">Unidade/Fração:</strong> ${escapeHtml(p.batalhao)} — ${escapeHtml(p.fracao || "—")}</div>
              <div><strong class="text-slate-500">Destino/Função:</strong> ${escapeHtml(destinoFunc || "—")}</div>
              ${
                p.obs
                  ? `<div class="sm:col-span-2 text-slate-500"><strong>Obs.:</strong> ${escapeHtml(p.obs)}</div>`
                  : ""
              }
            </div>
          </article>
        `;
      })
      .join("");
  }

  async function copyRecordsToClipboard(title, records, buttonLabelEl) {
    const lines = [
      `${title} (${records.length} registro(s))`,
      "------------------------------------------------------------",
      ...records.map((p, idx) => {
        const dest = p.destino && normalizeText(p.destino) !== "nao se aplica" ? ` | Destino: ${p.destino}` : "";
        return `${idx + 1}. ${p.posto} | ${p.nome} | ID: ${p.idFunc || "—"} | ${p.batalhao} - ${p.fracao} | ${p.situacao} | ${p.funcao || "—"}${dest}`;
      }),
    ];
    const text = lines.join("\n");

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      const prev = buttonLabelEl.textContent;
      buttonLabelEl.textContent = "✓ Lista copiada!";
      setTimeout(() => {
        buttonLabelEl.textContent = prev;
      }, 2000);
    } catch (err) {
      console.warn("Falha ao copiar lista:", err);
    }
  }

  // =========================================================================
  // RENDERIZAÇÃO GERAL E DAS 4 ABAS
  // =========================================================================
  function renderAll() {
    state.triggerRegistry.clear();
    state.triggerSeq = 0;

    renderViewVisibility();
    renderUnitPillsState();
    renderBannerAndKpis();
    renderCedidosTable();
    renderComparativoTable();
    renderResumoConsolidadoTable();
    renderSuplementarTable();
    renderRegionalChart();
    renderBaseEfetivoView();
    renderQoOficialView();
    renderApoioView();
  }

  function renderViewVisibility() {
    const v = state.activeView;
    el.viewDashboard.classList.toggle("hidden", v !== "dashboard");
    el.viewBase.classList.toggle("hidden", v !== "base");
    el.viewQo.classList.toggle("hidden", v !== "qo");
    el.viewApoio.classList.toggle("hidden", v !== "apoio");

    el.mainViewTabs.querySelectorAll("[data-view]").forEach((btn) => {
      btn.setAttribute("aria-selected", String(btn.getAttribute("data-view") === v));
    });

    // Atualiza link da planilha para a aba ativa
    const tabKeyMap = {
      dashboard: "dashboard",
      base: "baseEfetivo",
      qo: "qoOficial",
      apoio: "listasApoio",
    };
    const activeTabCfg = APP_CONFIG.tabs[tabKeyMap[v]] || APP_CONFIG.tabs.dashboard;
    if (activeTabCfg && activeTabCfg.viewUrl) {
      el.topSheetLink.href = activeTabCfg.viewUrl;
      el.footerSheetLink.href = activeTabCfg.viewUrl;
    }
  }

  function renderUnitPillsState() {
    el.globalUnitPills.querySelectorAll("button[data-unit]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.getAttribute("data-unit") === state.selectedUnit));
    });
    el.dashboardUnitIndicator.textContent = `Filtro ativo: ${state.selectedUnit}`;
  }

  function renderBannerAndKpis() {
    const { banner, kpis } = state.dashboard;
    el.bannerLine1.textContent = banner.line1;
    el.bannerLine2.textContent = banner.line2;
    el.bannerLine3.textContent = banner.line3;

    el.kpiQoValue.textContent = formatInt(kpis.qoPrevisto.value);
    el.kpiQoSub.textContent = kpis.qoPrevisto.subtitle;

    el.kpiProntoValue.textContent = formatInt(kpis.efetivoPronto.value);
    el.kpiProntoSub.textContent = kpis.efetivoPronto.subtitle;
    const idPronto = registerTrigger({
      source: "dashboard",
      unitKey: "Todos",
      scopeType: "total",
      metricKey: "efetivoPronto",
      expectedCount: Number(kpis.efetivoPronto.value),
      title: "2º CRBM (Regional) — Efetivo Real Pronto",
    });
    el.kpiProntoBtn.setAttribute("data-trigger-id", idPronto);

    el.kpiClaroValue.textContent = formatInt(kpis.claroReal.value);
    el.kpiClaroSub.textContent = kpis.claroReal.subtitle;

    el.kpiCedidosValue.textContent = formatInt(kpis.militaresCedidos.value);
    el.kpiCedidosSub.textContent = kpis.militaresCedidos.subtitle;
    const idCedidos = registerTrigger({
      source: "dashboard",
      unitKey: "Todos",
      scopeType: "total",
      metricKey: "cedidos",
      expectedCount: Number(kpis.militaresCedidos.value),
      title: "2º CRBM (Regional) — Militares Cedidos (Total)",
    });
    el.kpiCedidosBtn.setAttribute("data-trigger-id", idCedidos);

    el.kpiSuplementarValue.textContent = formatInt(kpis.forcaSuplementar.value);
    el.kpiSuplementarSub.textContent = kpis.forcaSuplementar.subtitle;
    const idSupl = registerTrigger({
      source: "dashboard",
      unitKey: "Todos",
      scopeType: "total",
      metricKey: "totalSuplementar",
      expectedCount: Number(kpis.forcaSuplementar.value),
      title: "2º CRBM (Regional) — Força Suplementar (PME + Temporários + CAB)",
    });
    el.kpiSuplementarBtn.setAttribute("data-trigger-id", idSupl);
  }

  function renderCedidosTable() {
    const rows = state.dashboard.cedidos.rows || [];
    el.tbodyCedidos.innerHTML = rows
      .map((r) => {
        const unitKey = r.isTotal ? "Todos" : r.unitKey || canonicalUnitKey(r.batalhao);
        const scopeType = r.isTotal ? "total" : "unit";
        const isActiveUnit =
          !r.isTotal && state.selectedUnit !== "Todos" && unitKey === state.selectedUnit;
        const trClass = r.isTotal
          ? "row-cedidos-total"
          : isActiveUnit
          ? "row-unit-active"
          : "";

        return `
          <tr class="${trClass}">
            <td class="col-text">${escapeHtml(r.batalhao)}</td>
            <td class="col-num">${renderMetricButtonHtml(r.cedidosOutrasObms, {
              source: "dashboard",
              unitKey,
              scopeType,
              metricKey: "cedidosOutrasObms",
              title: `${r.batalhao} — Cedidos a Outras OBMs (CBMRS)`,
            })}</td>
            <td class="col-num">${renderMetricButtonHtml(r.cedidosExternos, {
              source: "dashboard",
              unitKey,
              scopeType,
              metricKey: "cedidosExternos",
              title: `${r.batalhao} — Cedidos a Órgãos Externos`,
            })}</td>
            <td class="col-num cell-cedidos-highlight">${renderMetricButtonHtml(r.totalCedidos, {
              source: "dashboard",
              unitKey,
              scopeType,
              metricKey: "totalCedidos",
              title: `${r.batalhao} — Total de Militares Cedidos`,
            })}</td>
            <td class="col-num">${renderMetricButtonHtml(r.prazoDeterminado, {
              source: "dashboard",
              unitKey,
              scopeType,
              metricKey: "prazoDeterminado",
              title: `${r.batalhao} — Cedidos (Prazo Determinado)`,
            })}</td>
            <td class="col-num">${renderMetricButtonHtml(r.prazoIndeterminado, {
              source: "dashboard",
              unitKey,
              scopeType,
              metricKey: "prazoIndeterminado",
              title: `${r.batalhao} — Cedidos (Prazo Indeterminado)`,
            })}</td>
            <td class="col-num">${renderMetricButtonHtml(r.efetivoCarreira, {
              source: "dashboard",
              unitKey,
              scopeType,
              metricKey: "efetivoCarreira",
              title: `${r.batalhao} — Efetivo Carreira Cadastrado`,
            })}</td>
            <td class="col-num">${escapeHtml(r.percentualCedido)}</td>
            <td class="col-text">${escapeHtml(r.destinosRecorrentes)}</td>
            <td class="col-text">${escapeHtml(r.impactoEscalas)}</td>
          </tr>
        `;
      })
      .join("");
  }

  function renderComparativoTable() {
    const allRows = state.dashboard.comparativo.rows || [];
    const query = normalizeText(state.searchFracao);

    const filtered = allRows.filter((r) => {
      if (state.selectedUnit !== "Todos") {
        if (r.rowType === "total") return false;
        if (r.group !== state.selectedUnit) return false;
      }
      if (query) {
        if (r.rowType === "total") return false;
        return normalizeText(r.fracao).includes(query);
      }
      return true;
    });

    if (filtered.length === 0) {
      el.tbodyComparativo.innerHTML = `
        <tr>
          <td colspan="13" class="text-center py-6 text-slate-500">
            Nenhuma fração encontrada para o filtro informado.
          </td>
        </tr>
      `;
      return;
    }

    el.tbodyComparativo.innerHTML = filtered
      .map((r) => {
        const rowClass =
          r.rowType === "total"
            ? "row-total"
            : r.rowType === "subtotal"
            ? "row-subtotal"
            : "row-item";

        const unitKey = r.rowType === "total" ? "Todos" : r.group;
        const cleanLabel = r.fracao.replace(/^•\s*/, "").trim();
        const titlePrefix =
          r.rowType === "item" && unitKey !== "Sede 2º CRBM"
            ? `${unitKey} — ${cleanLabel}`
            : cleanLabel;

        const mkBtn = (val, metricKey, metricLabel) =>
          renderMetricButtonHtml(val, {
            source: "dashboard",
            unitKey,
            fracaoLabel: r.fracao,
            scopeType: r.rowType,
            metricKey,
            title: `${titlePrefix} — ${metricLabel}`,
          });

        return `
          <tr class="${rowClass}">
            <td class="col-text">${escapeHtml(r.fracao)}</td>
            <td class="col-num">${formatInt(r.qoPrevisto)}</td>
            <td class="col-num">${mkBtn(r.carreiraCadastrado, "carreiraCadastrado", "Carreira Cadastrado")}</td>
            <td class="col-num">${mkBtn(r.cedidos, "cedidos", "Militares Cedidos")}</td>
            <td class="col-num">${mkBtn(r.afastados, "afastados", "Afastados / LTS")}</td>
            <td class="col-num">${mkBtn(r.efetivoPronto, "efetivoPronto", "Efetivo Real Pronto")}</td>
            <td class="col-num">${formatInt(r.claroReal)}</td>
            <td class="col-num">${escapeHtml(r.coberturaQo)}</td>
            <td class="col-num">${mkBtn(r.pme, "pme", "PME")}</td>
            <td class="col-num">${mkBtn(r.temporario, "temporario", "Temporário")}</td>
            <td class="col-num">${mkBtn(r.cab, "cab", "CAB")}</td>
            <td class="col-num">${mkBtn(r.totalSuplementar, "totalSuplementar", "Total Suplementar")}</td>
            <td class="col-num">${mkBtn(r.forcaTotal, "forcaTotal", "Força Total em Serviço")}</td>
          </tr>
        `;
      })
      .join("");
  }

  function renderResumoConsolidadoTable() {
    const rows = state.dashboard.resumoConsolidado || [];
    el.tbodyResumoConsolidado.innerHTML = rows
      .map((r) => {
        const unitKey = r.unitKey || canonicalUnitKey(r.batalhao);
        return `
          <tr>
            <td class="col-text">${escapeHtml(r.batalhao)}</td>
            <td class="col-num">${formatInt(r.qoPrevisto)}</td>
            <td class="col-num">${renderMetricButtonHtml(r.efetivoPronto, {
              source: "dashboard",
              unitKey,
              scopeType: "unit",
              metricKey: "efetivoPronto",
              title: `${r.batalhao} — Efetivo Real Pronto`,
            })}</td>
            <td class="col-num">${renderMetricButtonHtml(r.forcaTotal, {
              source: "dashboard",
              unitKey,
              scopeType: "unit",
              metricKey: "forcaTotal",
              title: `${r.batalhao} — Força Total em Serviço`,
            })}</td>
            <td class="col-num">${renderMetricButtonHtml(r.totalCedidos, {
              source: "dashboard",
              unitKey,
              scopeType: "unit",
              metricKey: "totalCedidos",
              title: `${r.batalhao} — Total Cedidos`,
            })}</td>
          </tr>
        `;
      })
      .join("");
  }

  function renderSuplementarTable() {
    const { rows, total } = state.dashboard.suplementarPorUnidade;
    const renderRow = (r, isTotal) => {
      const unitKey = isTotal ? "Todos" : r.unitKey || canonicalUnitKey(r.batalhao);
      const scopeType = isTotal ? "total" : "unit";
      return `
        <tr class="${isTotal ? "row-total" : ""}">
          <td class="col-text">${escapeHtml(r.batalhao)}</td>
          <td class="col-num">${renderMetricButtonHtml(r.pme, {
            source: "dashboard",
            unitKey,
            scopeType,
            metricKey: "pme",
            title: `${r.batalhao} — PME`,
          })}</td>
          <td class="col-num">${renderMetricButtonHtml(r.temporario, {
            source: "dashboard",
            unitKey,
            scopeType,
            metricKey: "temporario",
            title: `${r.batalhao} — Temporário (Sd Temp)`,
          })}</td>
          <td class="col-num">${renderMetricButtonHtml(r.cab, {
            source: "dashboard",
            unitKey,
            scopeType,
            metricKey: "cab",
            title: `${r.batalhao} — CAB`,
          })}</td>
          <td class="col-num">${renderMetricButtonHtml(r.total, {
            source: "dashboard",
            unitKey,
            scopeType,
            metricKey: "totalSuplementar",
            title: `${r.batalhao} — Total Suplementar`,
          })}</td>
        </tr>
      `;
    };

    el.tbodySuplementar.innerHTML =
      (rows || []).map((r) => renderRow(r, false)).join("") +
      (total ? renderRow(total, true) : "");
  }

  function renderRegionalChart() {
    const items = state.dashboard.resumoConsolidado || [];
    if (items.length === 0) {
      el.regionalChartContainer.innerHTML = "";
      return;
    }

    const maxVal = Math.max(
      400,
      ...items.flatMap((d) => [d.qoPrevisto, d.efetivoPronto, d.forcaTotal])
    );
    const yMax = Math.ceil(maxVal / 100) * 100;
    const ticks = [0, yMax * 0.25, yMax * 0.5, yMax * 0.75, yMax];

    const width = 760;
    const height = 250;
    const pad = { top: 20, right: 20, bottom: 42, left: 48 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const groupWidth = plotW / items.length;
    const barW = Math.min(34, (groupWidth - 36) / 3);
    const barGap = 6;

    const yScale = (val) => pad.top + plotH - (val / yMax) * plotH;
    const barH = (val) => Math.max(1, (val / yMax) * plotH);

    const gridSvg = ticks
      .map((t) => {
        const y = yScale(t);
        return `
          <line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" stroke="#e2e8f0" stroke-width="1" />
          <text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="#64748b" font-variant-numeric="tabular-nums">
            ${Math.round(t)}
          </text>
        `;
      })
      .join("");

    const barsSvg = items
      .map((d, i) => {
        const cx = pad.left + i * groupWidth + groupWidth / 2;
        const totalBarsW = barW * 3 + barGap * 2;
        const x0 = cx - totalBarsW / 2;
        const series = [
          { val: d.qoPrevisto, color: "#163663", label: "QO Previsto" },
          { val: d.efetivoPronto, color: "#0b6fa4", label: "Efetivo Pronto" },
          { val: d.forcaTotal, color: "#d96b00", label: "Força Total" },
        ];

        const rects = series
          .map((s, j) => {
            const x = x0 + j * (barW + barGap);
            const y = yScale(s.val);
            const h = barH(s.val);
            return `
              <g>
                <rect x="${x}" y="${y}" width="${barW}" height="${h}" fill="${s.color}" rx="1.5">
                  <title>${escapeHtml(d.batalhao)} — ${s.label}: ${formatInt(s.val)}</title>
                </rect>
                <text x="${x + barW / 2}" y="${y - 4}" text-anchor="middle" font-size="10" font-weight="700" fill="#334155">
                  ${formatInt(s.val)}
                </text>
              </g>
            `;
          })
          .join("");

        return `
          <g>
            ${rects}
            <text x="${cx}" y="${height - 16}" text-anchor="middle" font-size="11" font-weight="600" fill="#334155">
              ${escapeHtml(d.batalhao)}
            </text>
          </g>
        `;
      })
      .join("");

    el.regionalChartContainer.innerHTML = `
      <svg viewBox="0 0 ${width} ${height}" class="w-full min-w-[560px] h-auto" role="img" aria-label="Gráfico comparativo de efetivo por batalhão">
        ${gridSvg}
        <line x1="${pad.left}" y1="${pad.top + plotH}" x2="${width - pad.right}" y2="${pad.top + plotH}" stroke="#94a3b8" stroke-width="1.2" />
        ${barsSvg}
      </svg>
    `;
  }

  // --- ABA 2: BASE EFETIVO ---
  function populateBaseSituacaoFilter() {
    const current = state.baseSituacao;
    const situacoes = Array.from(
      new Set((state.baseEfetivo || []).map((p) => p.situacao).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b, "pt-BR"));

    el.baseSituacaoFilter.innerHTML = '<option value="all">Situação: Todas</option>';
    situacoes.forEach((s) => {
      const opt = document.createElement("option");
      opt.value = s;
      opt.textContent = s;
      el.baseSituacaoFilter.appendChild(opt);
    });
    el.baseSituacaoFilter.value = situacoes.includes(current) ? current : "all";
    state.baseSituacao = el.baseSituacaoFilter.value;
  }

  function getFilteredBaseRecords() {
    const q = normalizeText(state.baseSearch);
    const tokens = q ? q.split(" ").filter(Boolean) : [];

    return (state.baseEfetivo || []).filter((p) => {
      if (state.selectedUnit !== "Todos" && p.unitKey !== state.selectedUnit) return false;
      if (state.baseSituacao !== "all" && p.situacao !== state.baseSituacao) return false;
      if (state.baseCategoria === "carreira" && !p.isCarreira) return false;
      if (state.baseCategoria === "pme" && !p.isPme) return false;
      if (state.baseCategoria === "temporario" && !p.isTemporario) return false;
      if (state.baseCategoria === "cab" && !p.isCab) return false;
      if (state.baseCategoria === "suplementar" && !p.isSuplementar) return false;
      if (tokens.length && !tokens.every((t) => p.searchable.includes(t))) return false;
      return true;
    });
  }

  function renderBaseEfetivoView() {
    const filtered = getFilteredBaseRecords();
    const total = state.baseEfetivo.length;

    el.baseCounter.textContent = `${formatInt(filtered.length)} de ${formatInt(total)} registro(s)`;

    if (filtered.length === 0) {
      el.tbodyBaseEfetivo.innerHTML = `
        <tr>
          <td colspan="8" class="text-center py-6 text-slate-500">
            ${
              total === 0
                ? "Aba Base_Controle_Efetivo sem registros carregados. Verifique a sincronização."
                : "Nenhum militar corresponde aos filtros selecionados."
            }
          </td>
        </tr>
      `;
      return;
    }

    el.tbodyBaseEfetivo.innerHTML = filtered
      .map((p) => {
        const badgeClass = getSituacaoBadgeClass(p.situacao);
        const destFunc = [
          p.funcao,
          p.destino && normalizeText(p.destino) !== "nao se aplica" ? `Destino: ${p.destino}` : "",
        ]
          .filter(Boolean)
          .join(" • ");

        return `
          <tr>
            <td class="col-text whitespace-nowrap font-semibold text-[#163663]">${escapeHtml(p.batalhao)}</td>
            <td class="col-text">${escapeHtml(p.fracao)}</td>
            <td class="col-text whitespace-nowrap">${escapeHtml(p.posto)}</td>
            <td class="col-text font-semibold text-slate-900">
              ${escapeHtml(p.nome)}
              ${p.nomeGuerra ? `<span class="text-slate-500 font-normal"> (${escapeHtml(p.nomeGuerra)})</span>` : ""}
            </td>
            <td class="col-num font-mono text-[11px]">${escapeHtml(p.idFunc || "—")}</td>
            <td class="col-text"><span class="sit-badge ${badgeClass}">${escapeHtml(p.situacao || "—")}</span></td>
            <td class="col-text">${escapeHtml(destFunc || "—")}</td>
            <td class="col-text whitespace-nowrap">${escapeHtml(p.cov || "—")}</td>
          </tr>
        `;
      })
      .join("");
  }

  // --- ABA 3: QO OFICIAL ---
  function renderQoOficialView() {
    const { title, rows } = state.qoOficial;
    el.tituloQoOficial.textContent = title || FALLBACK_EXTRA_TABS.qoOficial.title;

    const q = normalizeText(state.qoSearch);
    const filtered = (rows || []).filter((r) => {
      if (state.selectedUnit !== "Todos") {
        if (r.rowType === "total") return false;
        if (r.group !== state.selectedUnit) return false;
      }
      if (q) {
        if (r.rowType === "section" || r.rowType === "subgrupo") return false;
        return normalizeText(`${r.unidade} ${r.obs}`).includes(q);
      }
      return true;
    });

    if (filtered.length === 0) {
      el.tbodyQoOficial.innerHTML = `
        <tr>
          <td colspan="25" class="text-center py-6 text-slate-500">
            Nenhum item do QO Oficial corresponde ao filtro selecionado.
          </td>
        </tr>
      `;
      return;
    }

    el.tbodyQoOficial.innerHTML = filtered
      .map((r) => {
        if (r.rowType === "section" || r.rowType === "subgrupo") {
          return `
            <tr class="${r.rowType === "section" ? "row-section" : "row-subgrupo"}">
              <td colspan="25" class="col-text">${escapeHtml(r.unidade)}</td>
            </tr>
          `;
        }

        const trClass =
          r.rowType === "total"
            ? "row-total"
            : r.rowType === "subtotal"
            ? "row-subtotal"
            : "row-item";

        const cleanU = r.unidade.replace(/^•\s*/, "").trim();
        const mkQoBtn = (val, metricKey, label) =>
          renderMetricButtonHtml(val, {
            source: "qo",
            qoRow: r,
            unitKey: r.group,
            scopeType: r.rowType,
            metricKey,
            title: `${r.group !== "TOTAL" ? `${r.group} — ` : ""}${cleanU} — ${label}`,
          });

        return `
          <tr class="${trClass}">
            <td class="col-text">${escapeHtml(r.unidade)}</td>
            <td class="col-num">${formatInt(r.celQo)}</td>
            <td class="col-num">${mkQoBtn(r.celReal, "rank:cel", "Cel (Real)")}</td>
            <td class="col-num">${formatInt(r.tcelQo)}</td>
            <td class="col-num">${mkQoBtn(r.tcelReal, "rank:tcel", "TCel (Real)")}</td>
            <td class="col-num">${formatInt(r.majQo)}</td>
            <td class="col-num">${mkQoBtn(r.majReal, "rank:maj", "Maj (Real)")}</td>
            <td class="col-num">${formatInt(r.capQo)}</td>
            <td class="col-num">${mkQoBtn(r.capReal, "rank:cap", "Cap (Real)")}</td>
            <td class="col-num">${formatInt(r.tenQo)}</td>
            <td class="col-num">${mkQoBtn(r.tenReal, "rank:ten", "1º Ten (Real)")}</td>
            <td class="col-num">${formatInt(r.sgt1Qo)}</td>
            <td class="col-num">${mkQoBtn(r.sgt1Real, "rank:sgt1", "1º Sgt (Real)")}</td>
            <td class="col-num">${formatInt(r.sgt2Qo)}</td>
            <td class="col-num">${mkQoBtn(r.sgt2Real, "rank:sgt2", "2º Sgt (Real)")}</td>
            <td class="col-num">${formatInt(r.sdQo)}</td>
            <td class="col-num">${mkQoBtn(r.sdReal, "rank:sd", "Soldado (Real)")}</td>
            <td class="col-num">${mkQoBtn(r.pme, "pme", "PME")}</td>
            <td class="col-num">${mkQoBtn(r.sdTemp, "temporario", "Sd Temporário")}</td>
            <td class="col-num">${mkQoBtn(r.cab, "cab", "CAB")}</td>
            <td class="col-num font-bold">${formatInt(r.totalQo)}</td>
            <td class="col-num font-bold">${mkQoBtn(r.totalReal, "totalReal", "Total Real (Carreira)")}</td>
            <td class="col-num font-bold">${mkQoBtn(r.totalSupl, "totalSuplementar", "Total Suplementar")}</td>
            <td class="col-num font-bold">${mkQoBtn(r.forcaTotal, "forcaTotal", "Força Total")}</td>
            <td class="col-text text-[11px]">${escapeHtml(r.obs || "")}</td>
          </tr>
        `;
      })
      .join("");
  }

  // --- ABA 4: CONTROLE / APOIO ---
  function renderApoioView() {
    // Responsáveis pelo preenchimento
    const respHeaders = state.responsaveis.headers || [];
    const respRows = (state.responsaveis.rows || []).filter(
      (r) => state.selectedUnit === "Todos" || r.unitKey === state.selectedUnit
    );

    if (respHeaders.length > 0 && respRows.length > 0) {
      el.theadResponsaveis.innerHTML = `<tr>${respHeaders
        .map((h) => `<th scope="col">${escapeHtml(h)}</th>`)
        .join("")}</tr>`;
      el.tbodyResponsaveis.innerHTML = respRows
        .map(
          (r) =>
            `<tr>${r.values
              .map((val) => `<td class="col-text">${escapeHtml(val || "—")}</td>`)
              .join("")}</tr>`
        )
        .join("");
    } else {
      el.theadResponsaveis.innerHTML = "";
      el.tbodyResponsaveis.innerHTML = `
        <tr>
          <td class="text-center py-5 text-slate-500">
            Nenhum responsável cadastrado para o filtro "${escapeHtml(state.selectedUnit)}".
          </td>
        </tr>
      `;
    }

    // Listas de Apoio
    const headers = state.listasApoio.headers || [];
    const columns = state.listasApoio.columns || {};
    const labelMap = {
      BBM: "Batalhões / Unidades (BBM)",
      Fracao: "Frações / Subunidades",
      Postos: "Postos / Graduações",
      Situacao: "Situações do Militar",
      Prazo: "Prazos de Cessão",
      Funcao: "Funções Exercidas",
      COV: "Curso de COV",
    };

    el.listasApoioGrid.innerHTML = headers
      .map((h) => {
        let items = columns[h] || [];
        // Quando há filtro de unidade ativo, destaca/filtra a lista de Frações correspondentes
        if (h === "Fracao" && state.selectedUnit !== "Todos") {
          const uNorm = normalizeText(state.selectedUnit);
          const filteredItems = items.filter((item) => {
            const iNorm = normalizeText(item);
            if (state.selectedUnit === "Sede 2º CRBM") return iNorm.includes("2 crbm") || iNorm.includes("2º crbm");
            return iNorm.includes(uNorm) || canonicalUnitKey(item) === state.selectedUnit;
          });
          if (filteredItems.length > 0) items = filteredItems;
        }

        return `
          <div class="bg-white border border-[#cbd5e1] rounded-sm overflow-hidden flex flex-col">
            <div class="bg-[#dce6f2] text-[#0f274c] px-3 py-2 text-xs font-extrabold uppercase flex items-center justify-between">
              <span>${escapeHtml(labelMap[h] || h)}</span>
              <span class="px-1.5 py-0.5 rounded bg-white/80 text-[10px] font-bold">${items.length}</span>
            </div>
            <ul class="divide-y divide-slate-100 text-xs max-h-64 overflow-y-auto p-1">
              ${items
                .map(
                  (item) =>
                    `<li class="px-2.5 py-1.5 text-slate-700 hover:bg-slate-50">${escapeHtml(item)}</li>`
                )
                .join("")}
            </ul>
          </div>
        `;
      })
      .join("");
  }

  // =========================================================================
  // EVENTOS GLOBAIS
  // =========================================================================
  function bindEvents() {
    el.btnRefresh.addEventListener("click", loadAllTabs);
    el.btnRetryInline.addEventListener("click", loadAllTabs);
    el.btnPrint.addEventListener("click", () => window.print());

    // Navegação entre as 4 abas (preserva state.selectedUnit!)
    el.mainViewTabs.querySelectorAll("[data-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeView = btn.getAttribute("data-view") || "dashboard";
        hideMetricTooltip();
        renderViewVisibility();
      });
    });

    // Filtro global persistente de CRBM/BBM
    el.globalUnitPills.querySelectorAll("button[data-unit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedUnit = btn.getAttribute("data-unit") || "Todos";
        hideMetricTooltip();
        renderAll();
      });
    });

    // Busca no Dashboard (Comparativo)
    el.searchFracao.addEventListener("input", (e) => {
      state.searchFracao = e.target.value;
      renderComparativoTable();
    });

    // Filtros da aba Base Efetivo
    el.baseSearch.addEventListener("input", (e) => {
      state.baseSearch = e.target.value;
      renderBaseEfetivoView();
    });
    el.baseSituacaoFilter.addEventListener("change", (e) => {
      state.baseSituacao = e.target.value;
      renderBaseEfetivoView();
    });
    el.baseCategoriaFilter.addEventListener("change", (e) => {
      state.baseCategoria = e.target.value;
      renderBaseEfetivoView();
    });
    el.btnBaseClear.addEventListener("click", () => {
      state.baseSearch = "";
      state.baseSituacao = "all";
      state.baseCategoria = "all";
      el.baseSearch.value = "";
      el.baseSituacaoFilter.value = "all";
      el.baseCategoriaFilter.value = "all";
      renderBaseEfetivoView();
    });
    el.btnBaseCopy.addEventListener("click", () => {
      const filtered = getFilteredBaseRecords();
      copyRecordsToClipboard(
        `Base_Controle_Efetivo — Filtro: ${state.selectedUnit}`,
        filtered,
        el.btnBaseCopy
      );
    });

    // Busca na aba QO Oficial
    el.qoSearch.addEventListener("input", (e) => {
      state.qoSearch = e.target.value;
      renderQoOficialView();
    });

    // Delegação global para Hover / Focus / Clique em .metric-trigger
    document.addEventListener("mouseover", (e) => {
      const trigger = e.target.closest(".metric-trigger");
      if (trigger && trigger !== state.activeTooltipTrigger) {
        showMetricTooltip(trigger);
      }
    });

    document.addEventListener("mouseout", (e) => {
      const trigger = e.target.closest(".metric-trigger");
      if (trigger && (!e.relatedTarget || !trigger.contains(e.relatedTarget))) {
        hideMetricTooltip();
      }
    });

    document.addEventListener("focusin", (e) => {
      const trigger = e.target.closest(".metric-trigger");
      if (trigger) {
        showMetricTooltip(trigger);
      }
    });

    document.addEventListener("focusout", (e) => {
      const trigger = e.target.closest(".metric-trigger");
      if (trigger) {
        hideMetricTooltip();
      }
    });

    document.addEventListener("click", (e) => {
      const trigger = e.target.closest(".metric-trigger");
      if (trigger) {
        e.preventDefault();
        openDrilldownFromTrigger(trigger);
      }
    });

    // Fecha tooltip ao rolar qualquer contêiner (inclusive tabelas horizontais)
    window.addEventListener("scroll", hideMetricTooltip, true);
    window.addEventListener("resize", hideMetricTooltip);

    // Eventos do Drawer lateral
    el.drawerSearch.addEventListener("input", (e) => {
      state.drawer.search = e.target.value;
      renderDrawerList();
    });
    el.btnCopyDrawer.addEventListener("click", () => {
      const filtered = getFilteredDrawerRecords();
      copyRecordsToClipboard(state.drawer.title, filtered, el.copyDrawerLabel);
    });
    el.drawerCloseBtn.addEventListener("click", closeDrilldownDrawer);
    el.drawerFooterClose.addEventListener("click", closeDrilldownDrawer);
    el.drilldownDrawer.addEventListener("click", (e) => {
      if (e.target === el.drilldownDrawer) {
        closeDrilldownDrawer();
      }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        hideMetricTooltip();
        closeDrilldownDrawer();
      }
    });
  }

  function initLinks() {
    if (APP_CONFIG.sheetViewUrl) {
      el.topSheetLink.href = APP_CONFIG.sheetViewUrl;
      el.footerSheetLink.href = APP_CONFIG.sheetViewUrl;
    }
    if (APP_CONFIG.panelReferenceUrl) {
      el.footerPanelLink.href = APP_CONFIG.panelReferenceUrl;
      el.footerPanelLink.textContent = APP_CONFIG.panelReferenceUrl.replace(/^https?:\/\//, "");
    }
  }

  // =========================================================================
  // INICIALIZAÇÃO
  // =========================================================================
  document.addEventListener("DOMContentLoaded", () => {
    initLinks();
    bindEvents();
    renderAll();
    loadAllTabs();
  });
})();
