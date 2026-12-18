/**
 * Controle DODC - 2º CRBM
 * Integração em tempo real com a aba Dashboard_Efetivo_vs_QO (gid=2) do Google Sheets
 * com fallback automático fiel (FALLBACK_DASHBOARD_DATA) caso o CSV não carregue.
 */

(function () {
  "use strict";

  const state = {
    data: cloneFallbackData(),
    sourceMode: "loading", // "loading" | "live" | "fallback"
    lastSync: null,
    selectedUnit: "Todos",
    searchQuery: "",
    isLoading: false,
  };

  const el = {
    syncStatusPill: document.getElementById("sync-status-pill"),
    syncStatusDot: document.getElementById("sync-status-dot"),
    syncStatusText: document.getElementById("sync-status-text"),
    topSheetLink: document.getElementById("top-sheet-link"),
    footerSheetLink: document.getElementById("footer-sheet-link"),
    footerPanelLink: document.getElementById("footer-panel-link"),
    btnRefresh: document.getElementById("btn-refresh"),
    btnPrint: document.getElementById("btn-print"),
    refreshIcon: document.getElementById("refresh-icon"),
    refreshLabel: document.getElementById("refresh-label"),

    fallbackNotice: document.getElementById("fallback-notice"),
    fallbackNoticeText: document.getElementById("fallback-notice-text"),
    btnRetryInline: document.getElementById("btn-retry-inline"),

    bannerLine1: document.getElementById("banner-line-1"),
    bannerLine2: document.getElementById("banner-line-2"),
    bannerLine3: document.getElementById("banner-line-3"),

    kpiQoValue: document.getElementById("kpi-qo-value"),
    kpiQoSub: document.getElementById("kpi-qo-sub"),
    kpiProntoValue: document.getElementById("kpi-pronto-value"),
    kpiProntoSub: document.getElementById("kpi-pronto-sub"),
    kpiClaroValue: document.getElementById("kpi-claro-value"),
    kpiClaroSub: document.getElementById("kpi-claro-sub"),
    kpiCedidosValue: document.getElementById("kpi-cedidos-value"),
    kpiCedidosSub: document.getElementById("kpi-cedidos-sub"),
    kpiSuplementarValue: document.getElementById("kpi-suplementar-value"),
    kpiSuplementarSub: document.getElementById("kpi-suplementar-sub"),

    tbodyCedidos: document.getElementById("tbody-cedidos"),
    tbodyComparativo: document.getElementById("tbody-comparativo"),
    tbodyResumoConsolidado: document.getElementById("tbody-resumo-consolidado"),
    tbodySuplementar: document.getElementById("tbody-suplementar"),
    regionalChartContainer: document.getElementById("regional-chart-container"),

    bbmFilterPills: document.getElementById("bbm-filter-pills"),
    searchFracao: document.getElementById("search-fracao"),
    lastSync: document.getElementById("last-sync"),
  };

  // =========================================================================
  // UTILITÁRIOS
  // =========================================================================
  function cloneFallbackData() {
    return JSON.parse(JSON.stringify(FALLBACK_DASHBOARD_DATA));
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

  function formatPercent(val, fallbackNumerator, fallbackDenominator) {
    const raw = cleanCell(val);
    if (raw && raw.includes("%")) return raw;
    if (fallbackDenominator > 0) {
      return (
        ((fallbackNumerator / fallbackDenominator) * 100)
          .toFixed(1)
          .replace(".", ",") + "%"
      );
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

  function buildCacheBustedUrl(baseUrl) {
    const sep = baseUrl.includes("?") ? "&" : "?";
    return `${baseUrl}${sep}_t=${Date.now()}`;
  }

  function inferGroupFromLabel(label, currentGroup) {
    const norm = normalizeText(label);
    if (norm.includes("total geral")) return "TOTAL";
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
    return currentGroup || "Sede 2º CRBM";
  }

  // =========================================================================
  // PARSER DO CSV DA ABA Dashboard_Efetivo_vs_QO (gid=2)
  // Lida com células mescladas do Google Sheets (colunas vazias entre valores)
  // =========================================================================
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

  /**
   * Lê uma célula pelo índice exato da coluna, com fallback para colunas adjacentes caso haja mesclagem parcial.
   */
  function getCellAt(row, colIdx) {
    if (!row || colIdx < 0 || colIdx >= row.length) return "";
    return cleanCell(row[colIdx]);
  }

  function parseDashboardCsv(csvText) {
    if (typeof Papa === "undefined") {
      throw new Error("PapaParse não carregado.");
    }

    const parsed = Papa.parse(csvText.replace(/^\uFEFF/, ""), {
      header: false,
      skipEmptyLines: false,
      dynamicTyping: false,
    });

    const rows = parsed.data || [];
    if (rows.length < 10) {
      throw new Error("CSV vazio ou incompleto para o Dashboard.");
    }

    const result = cloneFallbackData();
    let parsedAnySection = false;

    // 1) Parse dos 5 KPIs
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

    // 2) Parse do Quadro de Militares Cedidos por Batalhão (BBM)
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
        if (found) return found.idx;
        return headerCols[fallbackPos] ? headerCols[fallbackPos].idx : -1;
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

    // 3) Parse do Comparativo Detalhado por Fração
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
        if (found) return found.idx;
        return headerCols[fallbackPos] ? headerCols[fallbackPos].idx : -1;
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

        // Reconcilia os quadros consolidados inferiores e KPIs com os subtotais reais da planilha
        const subtotals = parsedComp.filter((r) => r.rowType === "subtotal");
        const grandTotal = parsedComp.find((r) => r.rowType === "total");

        if (subtotals.length >= 2) {
          const prettyBatalhaoName = (label) => {
            const norm = normalizeText(label);
            if (norm.includes("2º crbm") || norm.includes("2 crbm")) return "Sede 2º CRBM";
            if (norm.includes("2º bbm") || norm.includes("2 bbm")) return "2º BBM (São Leopoldo)";
            if (norm.includes("5º bbm") || norm.includes("5 bbm")) return "5º BBM (Caxias do Sul)";
            if (norm.includes("7º bbm") || norm.includes("7 bbm")) return "7º BBM (Passo Fundo)";
            return label.replace(/^SUBTOTAL\s+/i, "").trim();
          };

          result.resumoConsolidado = subtotals.map((s) => ({
            batalhao: prettyBatalhaoName(s.fracao),
            qoPrevisto: s.qoPrevisto,
            efetivoPronto: s.efetivoPronto,
            forcaTotal: s.forcaTotal,
            totalCedidos: s.cedidos,
          }));

          result.suplementarPorUnidade.rows = subtotals.map((s) => ({
            batalhao: prettyBatalhaoName(s.fracao),
            pme: s.pme,
            temporario: s.temporario,
            cab: s.cab,
            total: s.totalSuplementar,
          }));
        }

        if (grandTotal) {
          result.suplementarPorUnidade.total = {
            batalhao: "TOTAL REGIONAL SUPLEMENTAR",
            pme: grandTotal.pme,
            temporario: grandTotal.temporario,
            cab: grandTotal.cab,
            total: grandTotal.totalSuplementar,
          };

          // Caso algum KPI não tenha sido lido da faixa de KPIs, sincroniza pelo Total Geral
          if (kpiLabelRowIdx === -1) {
            result.kpis.qoPrevisto.value = grandTotal.qoPrevisto;
            result.kpis.efetivoPronto.value = grandTotal.efetivoPronto;
            result.kpis.claroReal.value = grandTotal.claroReal;
            result.kpis.militaresCedidos.value = grandTotal.cedidos;
            result.kpis.forcaSuplementar.value = grandTotal.totalSuplementar;
          }
        }
      }
    }

    if (!parsedAnySection) {
      throw new Error(
        "O CSV retornado não corresponde à estrutura esperada da aba Dashboard_Efetivo_vs_QO (gid=2)."
      );
    }

    return result;
  }

  // =========================================================================
  // FETCH DO GOOGLE SHEETS (gid=2) COM FALLBACK AUTOMÁTICO
  // =========================================================================
  async function loadDashboardData() {
    if (state.isLoading) return;
    setLoading(true);

    const controller = new AbortController();
    const timeoutId = setTimeout(
      () => controller.abort(),
      APP_CONFIG.fetchTimeoutMs || 15000
    );

    try {
      const url = buildCacheBustedUrl(APP_CONFIG.sheetCsvUrl);
      const response = await fetch(url, {
        method: "GET",
        cache: "no-store",
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ao consultar Google Sheets (gid=2).`);
      }

      const contentType = (response.headers.get("content-type") || "").toLowerCase();
      const text = await response.text();
      const headSnippet = text.trim().slice(0, 200).toLowerCase();

      if (
        contentType.includes("text/html") ||
        headSnippet.startsWith("<!doctype html") ||
        headSnippet.startsWith("<html")
      ) {
        throw new Error(
          "A aba do Google Sheets retornou HTML de autenticação (planilha privada ou gid incorreto)."
        );
      }

      const parsedData = parseDashboardCsv(text);
      state.data = parsedData;
      state.sourceMode = "live";
      state.lastSync = new Date();
      el.fallbackNotice.classList.add("hidden");
    } catch (err) {
      clearTimeout(timeoutId);
      console.warn("[Controle DODC] Usando dados de fallback:", err.message || err);

      state.data = cloneFallbackData();
      state.sourceMode = "fallback";
      state.lastSync = new Date();

      el.fallbackNoticeText.textContent =
        "Não foi possível carregar o CSV ao vivo (gid=2). Exibindo os números consolidados de referência (fallback) da aba Dashboard_Efetivo_vs_QO.";
      el.fallbackNotice.classList.remove("hidden");
    } finally {
      setLoading(false);
      updateSyncStatusUI();
      renderAll();
    }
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
      el.syncStatusText.textContent = "Sincronizando dados com a planilha...";
    }
  }

  function updateSyncStatusUI() {
    if (state.lastSync) {
      el.lastSync.textContent = formatDateTimePtBR(state.lastSync);
    }

    if (state.sourceMode === "live") {
      el.syncStatusPill.className =
        "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200";
      el.syncStatusDot.className = "w-2 h-2 rounded-full bg-emerald-600";
      el.syncStatusText.textContent = "Conectado ao Google Sheets (tempo real)";
    } else if (state.sourceMode === "fallback") {
      el.syncStatusPill.className =
        "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-semibold bg-amber-50 text-amber-900 border border-amber-200";
      el.syncStatusDot.className = "w-2 h-2 rounded-full bg-amber-500";
      el.syncStatusText.textContent = "Dados de referência (Fallback)";
    }
  }

  // =========================================================================
  // RENDERIZAÇÃO COMPLETA
  // =========================================================================
  function renderAll() {
    renderBannerAndKpis();
    renderCedidosTable();
    renderComparativoTable();
    renderResumoConsolidadoTable();
    renderSuplementarTable();
    renderRegionalChart();
  }

  function renderBannerAndKpis() {
    const { banner, kpis } = state.data;
    el.bannerLine1.textContent = banner.line1;
    el.bannerLine2.textContent = banner.line2;
    el.bannerLine3.textContent = banner.line3;

    el.kpiQoValue.textContent = formatInt(kpis.qoPrevisto.value);
    el.kpiQoSub.textContent = kpis.qoPrevisto.subtitle;

    el.kpiProntoValue.textContent = formatInt(kpis.efetivoPronto.value);
    el.kpiProntoSub.textContent = kpis.efetivoPronto.subtitle;

    el.kpiClaroValue.textContent = formatInt(kpis.claroReal.value);
    el.kpiClaroSub.textContent = kpis.claroReal.subtitle;

    el.kpiCedidosValue.textContent = formatInt(kpis.militaresCedidos.value);
    el.kpiCedidosSub.textContent = kpis.militaresCedidos.subtitle;

    el.kpiSuplementarValue.textContent = formatInt(kpis.forcaSuplementar.value);
    el.kpiSuplementarSub.textContent = kpis.forcaSuplementar.subtitle;
  }

  function renderCedidosTable() {
    const rows = state.data.cedidos.rows || [];
    el.tbodyCedidos.innerHTML = rows
      .map((r) => {
        const trClass = r.isTotal ? "row-cedidos-total" : "";
        return `
          <tr class="${trClass}">
            <td class="col-text">${escapeHtml(r.batalhao)}</td>
            <td class="col-num">${formatInt(r.cedidosOutrasObms)}</td>
            <td class="col-num">${formatInt(r.cedidosExternos)}</td>
            <td class="col-num cell-cedidos-highlight">${formatInt(r.totalCedidos)}</td>
            <td class="col-num">${formatInt(r.prazoDeterminado)}</td>
            <td class="col-num">${formatInt(r.prazoIndeterminado)}</td>
            <td class="col-num">${formatInt(r.efetivoCarreira)}</td>
            <td class="col-num">${escapeHtml(r.percentualCedido)}</td>
            <td class="col-text">${escapeHtml(r.destinosRecorrentes)}</td>
            <td class="col-text">${escapeHtml(r.impactoEscalas)}</td>
          </tr>
        `;
      })
      .join("");
  }

  function renderComparativoTable() {
    const allRows = state.data.comparativo.rows || [];
    const query = normalizeText(state.searchQuery);

    const filtered = allRows.filter((r) => {
      // Quando há filtro de unidade específico, mantém as frações e subtotal daquele grupo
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

        return `
          <tr class="${rowClass}">
            <td class="col-text">${escapeHtml(r.fracao)}</td>
            <td class="col-num">${formatInt(r.qoPrevisto)}</td>
            <td class="col-num">${formatInt(r.carreiraCadastrado)}</td>
            <td class="col-num">${formatInt(r.cedidos)}</td>
            <td class="col-num">${formatInt(r.afastados)}</td>
            <td class="col-num">${formatInt(r.efetivoPronto)}</td>
            <td class="col-num">${formatInt(r.claroReal)}</td>
            <td class="col-num">${escapeHtml(r.coberturaQo)}</td>
            <td class="col-num">${formatInt(r.pme)}</td>
            <td class="col-num">${formatInt(r.temporario)}</td>
            <td class="col-num">${formatInt(r.cab)}</td>
            <td class="col-num">${formatInt(r.totalSuplementar)}</td>
            <td class="col-num">${formatInt(r.forcaTotal)}</td>
          </tr>
        `;
      })
      .join("");
  }

  function renderResumoConsolidadoTable() {
    const rows = state.data.resumoConsolidado || [];
    el.tbodyResumoConsolidado.innerHTML = rows
      .map(
        (r) => `
          <tr>
            <td class="col-text">${escapeHtml(r.batalhao)}</td>
            <td class="col-num">${formatInt(r.qoPrevisto)}</td>
            <td class="col-num">${formatInt(r.efetivoPronto)}</td>
            <td class="col-num">${formatInt(r.forcaTotal)}</td>
            <td class="col-num">${formatInt(r.totalCedidos)}</td>
          </tr>
        `
      )
      .join("");
  }

  function renderSuplementarTable() {
    const { rows, total } = state.data.suplementarPorUnidade;
    const bodyRows = (rows || [])
      .map(
        (r) => `
          <tr>
            <td class="col-text">${escapeHtml(r.batalhao)}</td>
            <td class="col-num">${formatInt(r.pme)}</td>
            <td class="col-num">${formatInt(r.temporario)}</td>
            <td class="col-num">${formatInt(r.cab)}</td>
            <td class="col-num">${formatInt(r.total)}</td>
          </tr>
        `
      )
      .join("");

    const totalRow = total
      ? `
        <tr class="row-total">
          <td class="col-text">${escapeHtml(total.batalhao)}</td>
          <td class="col-num">${formatInt(total.pme)}</td>
          <td class="col-num">${formatInt(total.temporario)}</td>
          <td class="col-num">${formatInt(total.cab)}</td>
          <td class="col-num">${formatInt(total.total)}</td>
        </tr>
      `
      : "";

    el.tbodySuplementar.innerHTML = bodyRows + totalRow;
  }

  /**
   * Renderiza gráfico de colunas agrupadas em SVG fiel ao gráfico da planilha
   */
  function renderRegionalChart() {
    const items = state.data.resumoConsolidado || [];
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

  // =========================================================================
  // EVENTOS E INICIALIZAÇÃO
  // =========================================================================
  function bindEvents() {
    el.btnRefresh.addEventListener("click", loadDashboardData);
    el.btnRetryInline.addEventListener("click", loadDashboardData);
    el.btnPrint.addEventListener("click", () => window.print());

    el.bbmFilterPills.querySelectorAll("button[data-unit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedUnit = btn.getAttribute("data-unit") || "Todos";
        el.bbmFilterPills.querySelectorAll("button[data-unit]").forEach((b) => {
          b.setAttribute("aria-pressed", String(b === btn));
        });
        renderComparativoTable();
      });
    });

    el.searchFracao.addEventListener("input", (e) => {
      state.searchQuery = e.target.value;
      renderComparativoTable();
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

  document.addEventListener("DOMContentLoaded", () => {
    initLinks();
    bindEvents();
    // Renderiza imediatamente com o fallback estruturado para evitar tela em branco
    // e em seguida sincroniza em tempo real com a aba gid=2 do Google Sheets
    renderAll();
    loadDashboardData();
  });
})();
