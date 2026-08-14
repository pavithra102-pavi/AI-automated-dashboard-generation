import React, { useState, useRef, useEffect } from 'react';
import { Chart, registerables } from 'chart.js';
import './App.css';

Chart.register(...registerables);

const API = "http://127.0.0.1:8000";

const PALETTE = [
  "#16a34a", "#3b82f6", "#f59e0b", "#ef4444",
  "#8b5cf6", "#06b6d4", "#ec4899", "#84cc16"
];

const VIZ_TYPE_MAP = {
  "Stacked Bar Chart":  "bar",
  "Clustered Bar Chart":"bar",
  "100% Stacked Bar":   "bar",
  "Horizontal Bar":     "horizontalBar",
  "Line Chart":         "line",
  "Area Chart":         "area",
  "Stacked Area":       "area",
  "Line & Stacked Bar": "line",
  "Ribbon Chart":       "line",
  "Pie Chart":          "pie",
  "Donut Chart":        "doughnut",
  "Treemap":            "bar",
  "Scatter Chart":      "scatter",
  "Bubble Chart":       "bubble",
  "Gauge / KPI":        "doughnut",
  "Table":              "bar",
  "Matrix":             "bar",
  "Card":               "bar",
};

function hexAlpha(hex, alpha) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

function fmt(n) {
  if (n == null) return "—";
  return Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 });
}

// Extracts {finalLabels, values, labelColumn, chartTitle} from a chart def.
// Used for both the base (full) data and the highlight (filtered subset) data.
function computeSeries(def) {
  const rawData = def.data || [];
  const labels = rawData.map(r => {
    const v = r[def.x];
    return v != null ? String(v) : "";
  });

  let values;
  let finalLabels = labels;
  let chartTitle  = def.title;
  let labelColumn = def.x;

  const rawY  = rawData.map(r => r[def.y]);
  const isNum = rawY.every(v => v == null || !isNaN(Number(v)));

  if (isNum && def.y) {
    values = rawY.map(v => Number(v) || 0);
    labelColumn = def.x;
  } else {
    const freq = {};
    rawY.forEach(v => {
      const key = v != null ? String(v) : "null";
      freq[key] = (freq[key] || 0) + 1;
    });
    const sorted = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 20);
    finalLabels  = sorted.map(([k]) => k);
    values       = sorted.map(([, v]) => v);
    chartTitle   = `${def.y} — Distribution`;
    labelColumn  = def.y;
  }
  return { finalLabels, values, labelColumn, chartTitle };
}

// def          -> ALWAYS the full/base chart definition (never mutated/replaced)
// highlightDef -> optional: recomputed (filtered subset) def from /recompute-charts,
//                 present only when a bar/slice has been clicked somewhere on the dashboard
function buildChartConfig(def, i, onDataClick, highlightDef) {
  const { finalLabels, values, labelColumn, chartTitle } = computeSeries(def);

  const displayLabels = finalLabels.map(l =>
    String(l).length > 18 ? String(l).slice(0, 16) + "…" : String(l)
  );

  // Align the highlighted subset to the SAME labels as the base chart.
  // Any base label with no matching row in the filtered subset -> 0 (dim).
  let highlightValues = null;
  if (highlightDef) {
    const hs = computeSeries(highlightDef);
    const map = {};
    hs.finalLabels.forEach((lbl, idx) => { map[lbl] = hs.values[idx]; });
    highlightValues = finalLabels.map(lbl => map[lbl] ?? 0);
  }

  let chartType = def.type;
  let datasets;
  const color = PALETTE[i % PALETTE.length];
  const isHighlighting = !!highlightValues;

  if (def.type === "pie" || def.type === "doughnut") {
    // Highlight = full opacity slice colour, non-matching = flat grey
    const bg = values.map((v, idx) => {
      if (!isHighlighting) return PALETTE[idx % PALETTE.length];
      const hasMatch = (highlightValues[idx] || 0) > 0;
      return hasMatch ? PALETTE[idx % PALETTE.length] : "rgba(148,163,184,0.25)";
    });
    datasets = [{ data: values, backgroundColor: bg, borderWidth: 2, borderColor: "#fff" }];

  } else if (def.type === "bar" || def.type === "horizontalBar") {
    chartType = "bar";
    if (isHighlighting) {
      // Dim "total" bars behind, bright "highlighted" bars overlaid on top (same x position)
      datasets = [
        {
          label: "Total",
          data: values,
          backgroundColor: "rgba(148,163,184,0.25)",
          borderWidth: 0,
          grouped: false,
          categoryPercentage: 0.85,
          barPercentage: 0.9,
        },
        {
          label: "Highlighted",
          data: highlightValues,
          backgroundColor: def.type === "bar"
            ? PALETTE.slice(0, highlightValues.length).map(c => hexAlpha(c, 0.95))
            : hexAlpha(color, 0.95),
          borderWidth: 0,
          grouped: false,
          categoryPercentage: 0.85,
          barPercentage: 0.55,
        },
      ];
    } else {
      datasets = [{
        label: def.y,
        data: values,
        backgroundColor: def.type === "bar"
          ? PALETTE.slice(0, values.length).map(c => hexAlpha(c, 0.85))
          : hexAlpha(color, 0.8),
        borderWidth: 0,
      }];
    }

  } else if (def.type === "area" || def.type === "line") {
    chartType = "line";
    if (isHighlighting) {
      datasets = [
        {
          label: "Total",
          data: values,
          borderColor: "rgba(148,163,184,0.35)",
          backgroundColor: "rgba(148,163,184,0.08)",
          fill: def.type === "area",
          tension: 0.4,
          pointRadius: 0,
          borderWidth: 1.5,
        },
        {
          label: "Highlighted",
          data: highlightValues,
          borderColor: color,
          backgroundColor: hexAlpha(color, 0.25),
          fill: def.type === "area",
          tension: 0.4,
          pointRadius: 3,
          borderWidth: 2.5,
        },
      ];
    } else {
      datasets = [{
        label: def.y, data: values, borderColor: color,
        backgroundColor: def.type === "area" ? hexAlpha(color, 0.25) : hexAlpha(color, 0.8),
        fill: def.type === "area", tension: 0.4, pointRadius: def.type === "line" ? 3 : 0,
        borderWidth: 2,
      }];
    }

  } else if (def.type === "scatter") {
    chartType = "scatter";
    datasets  = [{ label: def.y, data: values.map((v, idx) => ({ x: idx, y: v })), backgroundColor: color, pointRadius: 4 }];
  } else if (def.type === "bubble") {
    chartType = "bubble";
    datasets  = [{ label: def.y, data: values.map((v, idx) => ({ x: idx, y: v, r: Math.max(4, Math.min(v / Math.max(...values) * 20, 20)) })), backgroundColor: hexAlpha(color, 0.6) }];
  } else {
    datasets = [{ label: def.y, data: values, backgroundColor: hexAlpha(color, 0.8), borderColor: color, borderWidth: 0 }];
  }

  return {
    type: chartType,
    data: { labels: displayLabels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      indexAxis: def.type === "horizontalBar" ? "y" : "x",
      layout: { padding: 4 },
      onClick: (evt, elements) => {
        if (!onDataClick || !elements || elements.length === 0) return;
        const idx = elements[0].index;
        const clickedValue = finalLabels[idx];
        if (clickedValue == null || labelColumn == null) return;
        onDataClick({ column: labelColumn, value: clickedValue });
      },
      plugins: {
        title: { display: false },
        legend: {
          display: ["pie", "doughnut"].includes(def.type) || isHighlighting,
          position: "bottom",
          labels: { font: { size: 9 }, boxWidth: 10, padding: 5 },
        },
        tooltip: { mode: "index", intersect: false },
      },
      scales: ["pie", "doughnut", "scatter", "bubble"].includes(def.type) ? {} : {
        x: { stacked: false, grid: { color: "#f3f4f6" }, ticks: { font: { size: 9 }, maxRotation: 30, maxTicksLimit: 8 } },
        y: { stacked: false, grid: { color: "#f3f4f6" }, ticks: { font: { size: 9 }, maxTicksLimit: 6 } },
      },
    },
    _resolvedTitle: chartTitle,
  };
}

const SUGGESTED_QUESTIONS = [
  "Which product has the highest sales?",
  "What is the sales trend over time?",
  "Which category performs worst?",
  "How can I increase business profit?",
  "What are the future sales predictions?",
];

const VIZ_ICONS = [
  { title: "Stacked Bar Chart",   svg: <svg viewBox="0 0 32 32" width="26" height="26" fill="none"><rect x="4" y="18" width="6" height="10" fill="#2196F3"/><rect x="4" y="12" width="6" height="6" fill="#4CAF50"/><rect x="13" y="14" width="6" height="14" fill="#2196F3"/><rect x="13" y="8" width="6" height="6" fill="#4CAF50"/><rect x="22" y="10" width="6" height="18" fill="#2196F3"/><rect x="22" y="4" width="6" height="6" fill="#4CAF50"/></svg> },
  { title: "Clustered Bar Chart", svg: <svg viewBox="0 0 32 32" width="26" height="26" fill="none"><rect x="3" y="14" width="4" height="14" fill="#2196F3"/><rect x="8" y="18" width="4" height="10" fill="#4CAF50"/><rect x="14" y="10" width="4" height="18" fill="#2196F3"/><rect x="19" y="16" width="4" height="12" fill="#4CAF50"/><rect x="25" y="6" width="4" height="22" fill="#2196F3"/></svg> },
  { title: "100% Stacked Bar",    svg: <svg viewBox="0 0 32 32" width="26" height="26" fill="none"><rect x="4" y="4" width="6" height="24" fill="#2196F3"/><rect x="4" y="4" width="6" height="8" fill="#4CAF50"/><rect x="13" y="4" width="6" height="24" fill="#2196F3"/><rect x="13" y="4" width="6" height="12" fill="#4CAF50"/><rect x="22" y="4" width="6" height="24" fill="#2196F3"/><rect x="22" y="4" width="6" height="16" fill="#4CAF50"/></svg> },
  { title: "Horizontal Bar",      svg: <svg viewBox="0 0 32 32" width="26" height="26" fill="none"><rect x="4" y="5" width="20" height="5" fill="#2196F3"/><rect x="4" y="13" width="14" height="5" fill="#4CAF50"/><rect x="4" y="21" width="18" height="5" fill="#2196F3"/></svg> },
  { title: "Line Chart",          svg: <svg viewBox="0 0 32 32" width="26" height="26" fill="none"><polyline points="3,24 9,16 15,20 21,10 28,6" stroke="#2196F3" strokeWidth="2.5" fill="none" strokeLinejoin="round"/><polyline points="3,28 9,22 15,25 21,18 28,14" stroke="#4CAF50" strokeWidth="2.5" fill="none" strokeLinejoin="round"/></svg> },
  { title: "Area Chart",          svg: <svg viewBox="0 0 32 32" width="26" height="26" fill="none"><polygon points="3,28 3,18 9,14 16,16 22,8 28,10 28,28" fill="#2196F3" opacity="0.3"/><polyline points="3,18 9,14 16,16 22,8 28,10" stroke="#2196F3" strokeWidth="2" fill="none"/></svg> },
  { title: "Stacked Area",        svg: <svg viewBox="0 0 32 32" width="26" height="26" fill="none"><polygon points="3,28 3,22 9,18 16,20 22,14 28,16 28,28" fill="#4CAF50" opacity="0.5"/><polygon points="3,22 3,14 9,10 16,12 22,6 28,8 28,16 22,14 16,20 9,18" fill="#2196F3" opacity="0.5"/></svg> },
  { title: "Line & Stacked Bar",  svg: <svg viewBox="0 0 32 32" width="26" height="26" fill="none"><rect x="4" y="18" width="5" height="10" fill="#2196F3"/><rect x="4" y="13" width="5" height="5" fill="#90CAF9"/><rect x="13" y="15" width="5" height="13" fill="#2196F3"/><rect x="13" y="10" width="5" height="5" fill="#90CAF9"/><rect x="22" y="12" width="5" height="16" fill="#2196F3"/><rect x="22" y="7" width="5" height="5" fill="#90CAF9"/><polyline points="6,10 15,8 24,5" stroke="#F44336" strokeWidth="2" fill="none"/></svg> },
  { title: "Ribbon Chart",        svg: <svg viewBox="0 0 32 32" width="26" height="26" fill="none"><path d="M4,28 Q10,20 16,22 Q22,24 28,16" stroke="#2196F3" strokeWidth="3" fill="none"/><path d="M4,22 Q10,14 16,16 Q22,18 28,10" stroke="#4CAF50" strokeWidth="3" fill="none"/><path d="M4,16 Q10,8 16,10 Q22,12 28,4" stroke="#FF9800" strokeWidth="3" fill="none"/></svg> },
  { title: "Pie Chart",           svg: <svg viewBox="0 0 32 32" width="26" height="26" fill="none"><circle cx="16" cy="16" r="12" fill="#E3F2FD"/><path d="M16,16 L16,4 A12,12 0 0,1 28,16 Z" fill="#2196F3"/><path d="M16,16 L28,16 A12,12 0 0,1 10,27 Z" fill="#4CAF50"/><path d="M16,16 L10,27 A12,12 0 0,1 16,4 Z" fill="#FF9800"/></svg> },
  { title: "Donut Chart",         svg: <svg viewBox="0 0 32 32" width="26" height="26" fill="none"><circle cx="16" cy="16" r="12" fill="none" stroke="#2196F3" strokeWidth="6" strokeDasharray="37.7 37.7" strokeDashoffset="0"/><circle cx="16" cy="16" r="12" fill="none" stroke="#4CAF50" strokeWidth="6" strokeDasharray="18.8 56.5" strokeDashoffset="-37.7"/><circle cx="16" cy="16" r="7" fill="white"/></svg> },
  { title: "Treemap",             svg: <svg viewBox="0 0 32 32" width="26" height="26" fill="none"><rect x="3" y="3" width="14" height="14" fill="#2196F3" rx="1"/><rect x="19" y="3" width="10" height="8" fill="#4CAF50" rx="1"/><rect x="19" y="13" width="10" height="8" fill="#FF9800" rx="1"/><rect x="3" y="19" width="7" height="10" fill="#9C27B0" rx="1"/><rect x="12" y="19" width="17" height="10" fill="#F44336" rx="1"/></svg> },
  { title: "Scatter Chart",       svg: <svg viewBox="0 0 32 32" width="26" height="26" fill="none"><circle cx="8" cy="22" r="2.5" fill="#2196F3"/><circle cx="14" cy="14" r="2.5" fill="#2196F3"/><circle cx="10" cy="10" r="2.5" fill="#4CAF50"/><circle cx="22" cy="18" r="2.5" fill="#4CAF50"/><circle cx="20" cy="8" r="2.5" fill="#F44336"/><circle cx="26" cy="22" r="2.5" fill="#2196F3"/></svg> },
  { title: "Bubble Chart",        svg: <svg viewBox="0 0 32 32" width="26" height="26" fill="none"><circle cx="10" cy="20" r="6" fill="#2196F3" opacity="0.7"/><circle cx="22" cy="14" r="4" fill="#4CAF50" opacity="0.7"/><circle cx="20" cy="24" r="3" fill="#FF9800" opacity="0.7"/><circle cx="8" cy="10" r="2.5" fill="#F44336" opacity="0.7"/></svg> },
  { title: "Gauge / KPI",         svg: <svg viewBox="0 0 32 32" width="26" height="26" fill="none"><path d="M6,22 A12,12 0 0,1 26,22" stroke="#E0E0E0" strokeWidth="4" fill="none" strokeLinecap="round"/><path d="M6,22 A12,12 0 0,1 20,11" stroke="#2196F3" strokeWidth="4" fill="none" strokeLinecap="round"/><line x1="16" y1="22" x2="21" y2="12" stroke="#F44336" strokeWidth="2" strokeLinecap="round"/><circle cx="16" cy="22" r="2" fill="#555"/></svg> },
  { title: "Table",               svg: <svg viewBox="0 0 32 32" width="26" height="26" fill="none"><rect x="3" y="5" width="26" height="22" rx="1" stroke="#2196F3" strokeWidth="1.5" fill="none"/><line x1="3" y1="11" x2="29" y2="11" stroke="#2196F3" strokeWidth="1.5"/><line x1="3" y1="17" x2="29" y2="17" stroke="#90CAF9" strokeWidth="1"/><line x1="3" y1="23" x2="29" y2="23" stroke="#90CAF9" strokeWidth="1"/><line x1="12" y1="5" x2="12" y2="27" stroke="#90CAF9" strokeWidth="1"/><line x1="21" y1="5" x2="21" y2="27" stroke="#90CAF9" strokeWidth="1"/></svg> },
  { title: "Matrix",              svg: <svg viewBox="0 0 32 32" width="26" height="26" fill="none"><rect x="3" y="3" width="26" height="26" rx="1" stroke="#2196F3" strokeWidth="1.5" fill="none"/><line x1="3" y1="10" x2="29" y2="10" stroke="#2196F3" strokeWidth="1.5"/><line x1="10" y1="3" x2="10" y2="29" stroke="#2196F3" strokeWidth="1.5"/><line x1="3" y1="18" x2="29" y2="18" stroke="#90CAF9" strokeWidth="1"/><line x1="3" y1="24" x2="29" y2="24" stroke="#90CAF9" strokeWidth="1"/><line x1="18" y1="3" x2="18" y2="29" stroke="#90CAF9" strokeWidth="1"/><line x1="24" y1="3" x2="24" y2="29" stroke="#90CAF9" strokeWidth="1"/></svg> },
  { title: "Card",                svg: <svg viewBox="0 0 32 32" width="26" height="26" fill="none"><rect x="3" y="8" width="26" height="16" rx="2" stroke="#2196F3" strokeWidth="1.5" fill="#E3F2FD"/><text x="16" y="20" textAnchor="middle" fontSize="10" fontWeight="bold" fill="#2196F3">123</text></svg> },
];

// ─── Empty page template ────────────────────────────────────────────────────
function emptyPage(name) {
  return {
    name, kpis: null, chartDefs: [], baseChartDefs: null,
    dashboardVisible: false, selectedChartIdx: null,
    highlightDefs: null, // parallel array of recomputed (filtered) defs, used for cross-highlight
  };
}

export default function App() {
  const [uploadedFile, setUploadedFile] = useState(null);
  const [allDatasets, setAllDatasets]   = useState([]);
  const [loading, setLoading]           = useState(false);
  const [loadingText, setLoadingText]   = useState("Loading...");
  const [toast, setToast]               = useState({ msg: "", show: false, error: false });
  const [showFileMenu, setShowFileMenu] = useState(false);
  const [showRecents, setShowRecents]   = useState(false);
  const [recentFiles, setRecentFiles]   = useState(() => {
    try { return JSON.parse(localStorage.getItem("dataviz_recents")) || []; }
    catch { return []; }
  });

  // ── Multi-page state ────────────────────────────────────────────────────
  const [pages, setPages]           = useState([emptyPage("Page 1")]);
  const [activePageIdx, setActivePageIdx] = useState(0);
  const [crossFilter, setCrossFilter] = useState(null); // { column, value } | null

  // ── Dataset Viewer ──────────────────────────────────────────────────────
  const [showDataModal, setShowDataModal] = useState(false);
  const [datasetRows, setDatasetRows]     = useState([]);
  const [datasetCols, setDatasetCols]     = useState([]);
  const [datasetTotal, setDatasetTotal]   = useState(0);
  const [selectedColumn, setSelectedColumn] = useState(null);
  const [columnDetail, setColumnDetail]   = useState(null);

  // ── AI Chat ─────────────────────────────────────────────────────────────
  const [showChat, setShowChat]         = useState(false);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput]       = useState("");
  const [chatLoading, setChatLoading]   = useState(false);
  const [insights, setInsights]         = useState([]);

  // ── Auto Clean ──────────────────────────────────────────────────────────
  const [showCleanModal, setShowCleanModal] = useState(false);
  const [cleanReport, setCleanReport]       = useState(null);
  const [cleanLoading, setCleanLoading]     = useState(false);

  const chartInstancesRef = useRef({});   // key: "pageIdx_chartIdx"
  const chatEndRef        = useRef(null);

  const activePage = pages[activePageIdx] || pages[0];

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages]);

  useEffect(() => {
    if (!showCleanModal || !cleanReport?.dashboardCharts) return;
    const defs = cleanReport.dashboardCharts;
    defs.forEach((def, i) => {
      const canvas = document.getElementById(`cleanChart_${i}`);
      if (!canvas) return;
      const config = buildChartConfig(def, i);
      const key = `clean_${i}`;
      if (chartInstancesRef.current[key]) {
        chartInstancesRef.current[key].destroy();
        delete chartInstancesRef.current[key];
      }
      chartInstancesRef.current[key] = new Chart(canvas.getContext("2d"), config);
    });
  }, [cleanReport?.dashboardCharts, showCleanModal]);

  // ── Page helpers ────────────────────────────────────────────────────────
  function updateActivePage(patch) {
    setPages(prev => prev.map((p, i) => i === activePageIdx ? { ...p, ...patch } : p));
  }

  function addPage() {
    const name = `Page ${pages.length + 1}`;
    setPages(prev => [...prev, emptyPage(name)]);
    setActivePageIdx(pages.length);
  }

  function switchPage(idx) {
    setActivePageIdx(idx);
  }

  function addToRecents(name) {
    setRecentFiles(prev => {
      const filtered = prev.filter(r => r.name !== name);
      const updated = [{ name, savedAt: new Date().toLocaleString() }, ...filtered].slice(0, 10);
      try { localStorage.setItem("dataviz_recents", JSON.stringify(updated)); } catch {}
      return updated;
    });
  }

  function handleSave() {
    if (!uploadedFile) { showToast("No dataset to save.", true); return; }
    addToRecents(uploadedFile);
    showToast(`✅ Saved: ${uploadedFile}`);
    setShowRecents(true);
  }

  function handleSaveAs() {
    if (!uploadedFile) { showToast("No dataset to save.", true); return; }
    const newName = window.prompt("Save as (file name):", uploadedFile);
    setShowFileMenu(false);
    if (!newName) return;
    setAllDatasets(prev => prev.includes(newName) ? prev : [...prev, newName]);
    setUploadedFile(newName);
    addToRecents(newName);
    showToast(`✅ Saved as: ${newName}`);
  }

  function handleDeleteCurrent() {
    if (!uploadedFile) { showToast("No dataset to delete.", true); return; }
    setShowFileMenu(false);
    deleteDataset(uploadedFile);
  }

  function openRecentFile(name) {
    setUploadedFile(name);
    setAllDatasets(prev => prev.includes(name) ? prev : [...prev, name]);
    updateActivePage({ dashboardVisible: false, kpis: null, chartDefs: [] });
    setShowFileMenu(false);
    setShowRecents(false);
    showToast(`Opened: ${name}`);
  }

  function clearRecents() {
    setRecentFiles([]);
    try { localStorage.removeItem("dataviz_recents"); } catch {}
  }

  // ── Toast ────────────────────────────────────────────────────────────────
  function showToast(msg, isError = false) {
    setToast({ msg, show: true, error: isError });
    setTimeout(() => setToast({ msg: "", show: false, error: false }), 3000);
  }

  // ── Dataset Viewer ──────────────────────────────────────────────────────
  async function openDataViewer() {
    if (!uploadedFile) { showToast("Upload a file first.", true); return; }
    setLoadingText("Loading dataset...");
    setLoading(true);
    try {
      const res  = await fetch(`${API}/dataset/${encodeURIComponent(uploadedFile)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail);
      setDatasetCols(data.columns);
      setDatasetRows(data.rows);
      setDatasetTotal(data.total_rows);
      setSelectedColumn(null);
      setColumnDetail(null);
      setShowDataModal(true);
    } catch (err) {
      showToast("Error loading dataset: " + err.message, true);
    } finally {
      setLoading(false);
    }
  }

  async function openColumnDetail(colName) {
    setSelectedColumn(colName);
    setLoadingText("Loading column...");
    setLoading(true);
    try {
      const res  = await fetch(`${API}/dataset/${encodeURIComponent(uploadedFile)}/column/${encodeURIComponent(colName)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail);
      setColumnDetail(data);
    } catch (err) {
      showToast("Error: " + err.message, true);
    } finally {
      setLoading(false);
    }
  }

  // ── AI Chat ─────────────────────────────────────────────────────────────
  async function openAIChat() {
    if (!uploadedFile) { showToast("Upload a file first.", true); return; }
    setShowChat(true);
    if (insights.length === 0) {
      try {
        const res  = await fetch(`${API}/ai-insights/${encodeURIComponent(uploadedFile)}`);
        const data = await res.json();
        if (res.ok && data.insights) {
          setInsights(data.insights);
          setChatMessages([{ role: "assistant", content: "👋 Hi! I'm your AI Data Analyst. I've analyzed your dataset. Ask me anything!" }]);
        }
      } catch {
        setChatMessages([{ role: "assistant", content: "👋 Hi! I'm your AI Data Analyst. Ask me anything about your dataset!" }]);
      }
    }
  }

  async function sendChatMessage(questionOverride) {
    const question = questionOverride || chatInput.trim();
    if (!question) return;
    if (!uploadedFile) { showToast("Upload a file first.", true); return; }
    const newMessages = [...chatMessages, { role: "user", content: question }];
    setChatMessages(newMessages);
    setChatInput("");
    setChatLoading(true);
    try {
      const res = await fetch(`${API}/ai-chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file_name: uploadedFile, question, history: chatMessages.slice(-6) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail);
      setChatMessages([...newMessages, { role: "assistant", content: data.answer }]);
    } catch (err) {
      setChatMessages([...newMessages, { role: "assistant", content: "❌ Error: " + err.message }]);
    } finally {
      setChatLoading(false);
    }
  }

  // ── Auto Clean ──────────────────────────────────────────────────────────
  async function openAutoClean() {
    if (!uploadedFile) { showToast("Upload a file first.", true); return; }
    setCleanLoading(true);
    setLoadingText("🧹 Auto cleaning your data...");
    setLoading(true);
    try {
      const res  = await fetch(`${API}/auto-clean/${encodeURIComponent(uploadedFile)}`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail);
      setCleanReport(data);
      setShowCleanModal(true);
      showToast("✅ Data cleaned successfully!");
    } catch (err) {
      showToast("Clean failed: " + err.message, true);
    } finally {
      setLoading(false);
      setCleanLoading(false);
    }
  }

  function applyCleanedFile() {
    if (!cleanReport) return;
    const cleanName = cleanReport.clean_file;
    setUploadedFile(cleanName);
    setAllDatasets(prev => prev.includes(cleanName) ? prev : [...prev, cleanName]);
    showToast(`✅ Switched to cleaned file: ${cleanName}`);
    generateCleanDashboard(cleanName);
  }

  async function generateCleanDashboard(fname) {
    setLoadingText("AI is analyzing your data...");
    setLoading(true);
    try {
      const res  = await fetch(`${API}/generate-dashboard/${encodeURIComponent(fname)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Dashboard generation failed");

      const rawCharts = data.charts || [];
      const sixTypes  = ["bar", "line", "pie", "doughnut", "area", "horizontalBar"];
      const sixTitles = ["Overview", "Trend", "Distribution", "Breakdown", "Area Trend", "Comparison"];

      const defs = sixTypes.map((type, i) => {
        const src = rawCharts[i] || rawCharts[0] || {};
        return {
          type:  sixTypes[i],
          title: src.title || sixTitles[i],
          data:  src.data  || [],
          x:     src.xKey  || src.x || null,
          y:     src.yKey  || src.y || null,
        };
      });

      updateActivePage({ kpis: data.kpis || {}, chartDefs: defs, baseChartDefs: defs, dashboardVisible: true, selectedChartIdx: null, highlightDefs: null });
      setCrossFilter(null);
      setCleanReport(prev => ({ ...prev, dashboardKpis: data.kpis || {}, dashboardCharts: defs }));
      showToast(`✅ Dashboard generated — 6 charts`);
      setTimeout(() => drawAllCharts(defs, activePageIdx, null), 150);
    } catch (err) {
      showToast("Error: " + err.message, true);
    } finally {
      setLoading(false);
    }
  }

  // ── Upload ───────────────────────────────────────────────────────────────
  async function uploadFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = "";
    setLoadingText("Uploading file...");
    setLoading(true);
    const form = new FormData();
    form.append("file", file);
    try {
      const res  = await fetch(`${API}/upload`, { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Upload failed");
      const fname = data.file_name;
      setUploadedFile(fname);
      setAllDatasets(prev => prev.includes(fname) ? prev : [...prev, fname]);
      showToast(`File uploaded: ${fname}`);
      setChatMessages([]);
      setInsights([]);
      // Upload confirmed by backend (200 OK) — now safe to generate dashboard,
      // using the exact filename the backend returned (avoids stale-state / race issues)
      setLoading(false);
      await generateDashboardFor(fname);
      return;
    } catch (err) {
      showToast("Upload failed: " + err.message, true);
    } finally {
      setLoading(false);
    }
  }

  function switchDataset(fname) {
    setUploadedFile(fname);
    setCrossFilter(null);
    updateActivePage({ dashboardVisible: false, kpis: null, chartDefs: [], baseChartDefs: null, highlightDefs: null });
    showToast(`Active: ${fname}`);
  }

  function deleteDataset(fname) {
    setAllDatasets(prev => {
      const next = prev.filter(f => f !== fname);
      if (uploadedFile === fname) {
        const newActive = next[next.length - 1] || null;
        setUploadedFile(newActive);
        if (!newActive) updateActivePage({ dashboardVisible: false, kpis: null, chartDefs: [] });
      }
      return next;
    });
    showToast(`Removed: ${fname}`);
  }

  // ── Generate Dashboard ───────────────────────────────────────────────────
  async function generateDashboard() {
    if (!uploadedFile) { showToast("Please upload a CSV or Excel file first.", true); return; }
    await generateDashboardFor(uploadedFile);
  }

  async function generateDashboardFor(fname) {
    setLoadingText("AI is analyzing your data...");
    setLoading(true);
    try {
      const res  = await fetch(`${API}/generate-dashboard/${encodeURIComponent(fname)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Dashboard generation failed");

      const rawCharts = data.charts || [];
      const sixTypes  = ["bar", "line", "pie", "doughnut", "area", "horizontalBar"];
      const sixTitles = ["Overview", "Trend", "Distribution", "Breakdown", "Area Trend", "Comparison"];

      const defs = sixTypes.map((type, i) => {
        const src = rawCharts[i] || rawCharts[0] || {};
        return {
          type:  sixTypes[i],
          title: src.title || sixTitles[i],
          data:  src.data  || [],
          x:     src.xKey  || src.x || null,
          y:     src.yKey  || src.y || null,
        };
      });

      updateActivePage({ kpis: data.kpis || {}, chartDefs: defs, baseChartDefs: defs, dashboardVisible: true, selectedChartIdx: null, highlightDefs: null });
      setCrossFilter(null);
      showToast(`✅ Dashboard generated — 6 charts`);
      setTimeout(() => drawAllCharts(defs, activePageIdx, null), 100);
    } catch (err) {
      showToast("Error: " + err.message, true);
    } finally {
      setLoading(false);
    }
  }

  // ── Cross-highlight: click a bar/slice → highlight related data across the page ──
  // (Power BI style: the base totals stay visible/dim, the matching subset lights up)
  async function handleChartDataClick({ column, value }) {
    if (!uploadedFile || !column) return;
    if (crossFilter && crossFilter.column === column && String(crossFilter.value) === String(value)) {
      clearCrossFilter();
      return;
    }
    await applyCrossFilter(column, value);
  }

  async function applyCrossFilter(column, value) {
    const base = activePage.baseChartDefs || activePage.chartDefs;
    if (!base || base.length === 0) return;
    setLoadingText(`Highlighting ${column}: ${value}...`);
    setLoading(true);
    try {
      const res = await fetch(`${API}/recompute-charts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          file_name: uploadedFile,
          filter_col: column,
          filter_val: value,
          charts: base.map(d => ({ x: d.x, y: d.y })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Highlight failed");
      const highlightDefs = base.map((d, i) => ({
        ...d,
        data: (data.charts[i] && data.charts[i].data) || [],
      }));
      setCrossFilter({ column, value });
      // NOTE: base chartDefs are kept intact — only highlightDefs are added,
      // so every chart still shows its full totals PLUS the highlighted subset.
      updateActivePage({ chartDefs: base, highlightDefs });
      setTimeout(() => drawAllCharts(base, activePageIdx, highlightDefs), 50);
    } catch (err) {
      showToast("Highlight error: " + err.message, true);
    } finally {
      setLoading(false);
    }
  }

  function clearCrossFilter() {
    const base = activePage.baseChartDefs;
    setCrossFilter(null);
    if (!base) return;
    updateActivePage({ chartDefs: base, highlightDefs: null });
    setTimeout(() => drawAllCharts(base, activePageIdx, null), 50);
  }

  function drawAllCharts(defs, pageIdx, highlightDefs) {
    // Destroy old instances for this page
    Object.keys(chartInstancesRef.current).forEach(key => {
      if (key.startsWith(`${pageIdx}_`)) {
        chartInstancesRef.current[key]?.destroy();
        delete chartInstancesRef.current[key];
      }
    });
    defs.forEach((def, i) => drawSingleChart(def, i, pageIdx, highlightDefs ? highlightDefs[i] : null));
  }

  function drawSingleChart(def, i, pageIdx, highlightDef) {
    const key = `${pageIdx}_${i}`;
    if (chartInstancesRef.current[key]) {
      chartInstancesRef.current[key].destroy();
      delete chartInstancesRef.current[key];
    }
    const canvas = document.getElementById(`chart_${pageIdx}_${i}`);
    if (!canvas) return;

    const config = buildChartConfig(def, i, (info) => handleChartDataClick(info), highlightDef);

    if (config._resolvedTitle && config._resolvedTitle !== def.title) {
      setPages(prev => prev.map((p, pi) =>
        pi !== pageIdx ? p : {
          ...p,
          chartDefs: p.chartDefs.map((d, di) => di === i ? { ...d, title: config._resolvedTitle } : d)
        }
      ));
    }

    chartInstancesRef.current[key] = new Chart(canvas.getContext("2d"), config);
  }

  function handleChartClick(i) {
    const newIdx = activePage.selectedChartIdx === i ? null : i;
    updateActivePage({ selectedChartIdx: newIdx });
  }

  function handleVizChange(vizTitle) {
    if (activePage.selectedChartIdx === null) { showToast("Click a chart first.", true); return; }
    const newType = VIZ_TYPE_MAP[vizTitle];
    if (!newType) return;
    const updated = activePage.chartDefs.map((def, i) =>
      i === activePage.selectedChartIdx ? { ...def, type: newType } : def
    );
    const idx = activePage.selectedChartIdx;
    updateActivePage({ chartDefs: updated, baseChartDefs: updated, selectedChartIdx: null });
    showToast(`✅ Chart ${idx + 1} changed to ${vizTitle}`);
    setTimeout(() => drawSingleChart(
      updated[idx], idx, activePageIdx,
      activePage.highlightDefs ? activePage.highlightDefs[idx] : null
    ), 50);
  }

  const hasKpis = activePage.kpis && Object.keys(activePage.kpis).length > 0;

  return (
    <div className="app" style={{ display: "flex", flexDirection: "column", height: "100vh", overflow: "hidden" }}>

      {loading && (
        <div className="loading-overlay active">
          <div className="spinner"></div>
          <p>{loadingText}</p>
        </div>
      )}

      {toast.show && (
        <div className={`toast show ${toast.error ? "error" : ""}`}>{toast.msg}</div>
      )}

      {/* ── Top Bar ── */}
      <div className="topbar" style={{ flexShrink: 0 }}>
        <div className="topbar-left">
          <span className="logo">📊 DataViz</span>
          <span style={{ position: "relative" }}>
            <span
              onClick={() => setShowFileMenu(v => !v)}
              style={{ cursor: "pointer" }}
            >File</span>
            {showFileMenu && (
              <>
                <div
                  onClick={() => setShowFileMenu(false)}
                  style={{ position: "fixed", inset: 0, zIndex: 99 }}
                />
                <div
                  style={{
                    position: "absolute",
                    top: "100%",
                    left: 0,
                    marginTop: 6,
                    background: "#fff",
                    border: "1px solid #e2e8f0",
                    borderRadius: 6,
                    boxShadow: "0 4px 12px rgba(0,0,0,0.12)",
                    minWidth: 160,
                    zIndex: 100,
                    overflow: "hidden",
                  }}
                >
                  <div
                    onClick={handleSave}
                    style={{ padding: "8px 14px", fontSize: 13, cursor: "pointer", color: "#1e293b" }}
                    onMouseEnter={e => e.currentTarget.style.background = "#f1f5f9"}
                    onMouseLeave={e => e.currentTarget.style.background = "transparent"}
                  >💾 Save</div>
                  <div
                    onClick={handleSaveAs}
                    style={{ padding: "8px 14px", fontSize: 13, cursor: "pointer", color: "#1e293b" }}
                    onMouseEnter={e => e.currentTarget.style.background = "#f1f5f9"}
                    onMouseLeave={e => e.currentTarget.style.background = "transparent"}
                  >📁 Save As</div>
                  <div
                    style={{ position: "relative" }}
                  >
                    <div
                      onClick={e => { e.stopPropagation(); setShowRecents(v => !v); }}
                      style={{ padding: "8px 14px", fontSize: 13, cursor: "pointer", color: "#1e293b", display: "flex", justifyContent: "space-between", alignItems: "center" }}
                      onMouseEnter={e => e.currentTarget.style.background = "#f1f5f9"}
                      onMouseLeave={e => e.currentTarget.style.background = "transparent"}
                    >
                      <span>🕒 Recents ({recentFiles.length})</span>
                      <span style={{ fontSize: 11, color: "#94a3b8" }}>{showRecents ? "▼" : "▶"}</span>
                    </div>
                    {showRecents && (
                      <div
                        onClick={e => e.stopPropagation()}
                        style={{
                          background: "#fafafa",
                          borderTop: "1px solid #f1f5f9",
                          borderBottom: "1px solid #f1f5f9",
                          maxHeight: 220,
                          overflowY: "auto",
                        }}
                      >
                        {recentFiles.length === 0 ? (
                          <div style={{ padding: "10px 14px", fontSize: 12, color: "#94a3b8" }}>No recent files yet — click Save first.</div>
                        ) : (
                          <>
                            {recentFiles.map((r, i) => (
                              <div
                                key={i}
                                onClick={() => openRecentFile(r.name)}
                                style={{ padding: "8px 14px", fontSize: 12, cursor: "pointer", color: "#1e293b", borderBottom: "1px solid #f1f5f9" }}
                                onMouseEnter={e => e.currentTarget.style.background = "#f1f5f9"}
                                onMouseLeave={e => e.currentTarget.style.background = "transparent"}
                              >
                                <div style={{ fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.name}</div>
                                <div style={{ fontSize: 10, color: "#94a3b8" }}>{r.savedAt}</div>
                              </div>
                            ))}
                            <div
                              onClick={clearRecents}
                              style={{ padding: "8px 14px", fontSize: 12, cursor: "pointer", color: "#ef4444", textAlign: "center" }}
                              onMouseEnter={e => e.currentTarget.style.background = "#fef2f2"}
                              onMouseLeave={e => e.currentTarget.style.background = "transparent"}
                            >Clear Recents</div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                  <div
                    onClick={handleDeleteCurrent}
                    style={{ padding: "8px 14px", fontSize: 13, cursor: "pointer", color: "#ef4444", borderTop: "1px solid #f1f5f9" }}
                    onMouseEnter={e => e.currentTarget.style.background = "#fef2f2"}
                    onMouseLeave={e => e.currentTarget.style.background = "transparent"}
                  >🗑️ Delete</div>
                </div>
              </>
            )}
          </span>
          <span>Home</span>
          <span
            onClick={() => document.getElementById("fileInput").click()}
            title="Upload another dataset"
            style={{ color: "#16a34a", fontWeight: 600, cursor: "pointer" }}
          >＋ Insert</span>
          <input type="file" id="fileInput" accept=".csv,.xlsx" style={{ display: "none" }} onChange={uploadFile} />
        </div>
        <button id="generateBtn" onClick={generateDashboard} disabled={loading}>
          Generate Dashboard
        </button>
      </div>

      {/* ── Main layout (sidebar-left + main + sidebar-right) — flex: 1 ── */}
      <div className="layout" style={{ flex: 1, minHeight: 0, display: "flex", overflow: "hidden" }}>

        {/* Left Sidebar */}
        <div className="sidebar-left" style={{ flexShrink: 0 }}>
          <div
            className="icon"
            onClick={() => setShowCleanModal(false)}
            title="Dashboard"
            style={{ cursor: "pointer" }}
          >📊</div>
          <div className="icon" onClick={openDataViewer} title="View Dataset" style={{ cursor: "pointer" }}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none">
              <rect x="2" y="3" width="20" height="18" rx="2" stroke="#2196F3" strokeWidth="1.8" fill="none"/>
              <line x1="2" y1="9" x2="22" y2="9" stroke="#2196F3" strokeWidth="1.5"/>
              <line x1="8" y1="3" x2="8" y2="21" stroke="#90CAF9" strokeWidth="1"/>
              <line x1="14" y1="3" x2="14" y2="21" stroke="#90CAF9" strokeWidth="1"/>
              <line x1="2" y1="15" x2="22" y2="15" stroke="#90CAF9" strokeWidth="1"/>
            </svg>
          </div>
          <div
            className={`icon ${showChat ? "icon-active" : ""}`}
            onClick={openAIChat}
            title="AI Data Analyst"
            style={{ cursor: "pointer" }}
          >
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none">
              <path d="M12 2C6.48 2 2 6.48 2 12c0 1.85.5 3.58 1.37 5.07L2 22l4.93-1.37A9.94 9.94 0 0012 22c5.52 0 10-4.48 10-10S17.52 2 12 2z" fill="#8b5cf6" opacity="0.15" stroke="#8b5cf6" strokeWidth="1.6"/>
              <circle cx="8" cy="12" r="1.2" fill="#8b5cf6"/>
              <circle cx="12" cy="12" r="1.2" fill="#8b5cf6"/>
              <circle cx="16" cy="12" r="1.2" fill="#8b5cf6"/>
            </svg>
          </div>
          <div
            className={`icon ${showCleanModal ? "icon-active" : ""}`}
            onClick={openAutoClean}
            title="Auto Clean Data"
            style={{ cursor: "pointer" }}
          >
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none">
              <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" stroke="#f59e0b" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
              <path d="M10 11v6M14 11v6" stroke="#f59e0b" strokeWidth="1.8" strokeLinecap="round"/>
            </svg>
          </div>
          <div className="icon">＋</div>
        </div>

        {/* ── Main Canvas ── */}
        <div
          className="main"
          style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", overflow: "hidden", position: "relative" }}
        >
          {!activePage.dashboardVisible && (
            <div className="upload-zone">
              <div style={{ fontSize: 48 }}>📂</div>
              <h2>Add data to your report</h2>
              <p>Upload CSV / Excel file to generate dashboard</p>
              <button className="upload-btn" onClick={() => document.getElementById("fileInput").click()}>
                Choose File
              </button>
              {uploadedFile && (
                <p style={{ color: "#16a34a", fontWeight: 600, marginTop: 8 }}>✅ {uploadedFile}</p>
              )}
            </div>
          )}

          {activePage.dashboardVisible && (
            <div
              id="dashboardArea"
              style={{
                flex: 1,
                minHeight: 0,
                display: "flex",
                flexDirection: "column",
                padding: "6px 8px",
                boxSizing: "border-box",
                overflow: "hidden",
              }}
            >
              {/* Selection hint */}
              {activePage.selectedChartIdx !== null && (
                <div
                  className="selection-hint"
                  style={{ flexShrink: 0, marginBottom: 4, padding: "3px 10px", fontSize: 12 }}
                >
                  ✅ Chart {activePage.selectedChartIdx + 1} selected — click a visualization type on the right
                </div>
              )}

              {/* Cross-highlight banner */}
              {crossFilter && (
                <div
                  style={{
                    flexShrink: 0,
                    marginBottom: 4,
                    padding: "5px 10px",
                    fontSize: 12,
                    background: "#ecfdf5",
                    border: "1px solid #6ee7b7",
                    borderRadius: 6,
                    color: "#065f46",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <span>✨ Highlighted: <b>{crossFilter.column}</b> = <b>{crossFilter.value}</b> — related data shown bright, rest dimmed</span>
                  <button
                    onClick={clearCrossFilter}
                    style={{
                      border: "none", background: "#16a34a", color: "#fff",
                      borderRadius: 4, padding: "3px 10px", fontSize: 11,
                      cursor: "pointer", fontWeight: 600,
                    }}
                  >
                    ✕ Clear Highlight
                  </button>
                </div>
              )}

              {/* KPI row */}
              {hasKpis && (
                <div className="kpi-row" style={{ flexShrink: 0, marginBottom: 5, gap: 6 }}>
                  {activePage.kpis.total          != null && <div className="kpi-card"><div className="label">Total</div><div className="value">{fmt(activePage.kpis.total)}</div></div>}
                  {activePage.kpis.average        != null && <div className="kpi-card"><div className="label">Average</div><div className="value">{fmt(activePage.kpis.average)}</div></div>}
                  {activePage.kpis.max            != null && <div className="kpi-card"><div className="label">Maximum</div><div className="value">{fmt(activePage.kpis.max)}</div></div>}
                  {activePage.kpis.min            != null && <div className="kpi-card"><div className="label">Minimum</div><div className="value">{fmt(activePage.kpis.min)}</div></div>}
                  {activePage.kpis.total_rows     != null && <div className="kpi-card"><div className="label">Rows</div><div className="value">{fmt(activePage.kpis.total_rows)}</div></div>}
                  {activePage.kpis.total_columns  != null && <div className="kpi-card"><div className="label">Columns</div><div className="value">{fmt(activePage.kpis.total_columns)}</div></div>}
                  {activePage.kpis.unique_categories != null && <div className="kpi-card"><div className="label">Categories</div><div className="value">{fmt(activePage.kpis.unique_categories)}</div></div>}
                </div>
              )}

              {/* ── 6 charts: 3 columns × 2 rows, no scroll ── */}
              <div
                className="charts-grid"
                style={{
                  flex: 1,
                  minHeight: 0,
                  display: "grid",
                  gridTemplateColumns: "repeat(3, 1fr)",
                  gridTemplateRows: "repeat(2, 1fr)",
                  gap: "8px",
                  overflow: "hidden",
                }}
              >
                {activePage.chartDefs.map((def, i) => (
                  <div
                    key={i}
                    className={`chart-card ${activePage.selectedChartIdx === i ? "chart-selected" : ""}`}
                    title="Click a bar/slice to highlight related data across the dashboard"
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      overflow: "hidden",
                      padding: "6px 8px 6px",
                      minHeight: 0,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 3, flexShrink: 0 }}>
                      <h3 style={{
                        margin: 0,
                        fontSize: 11,
                        fontWeight: 600,
                        textTransform: "uppercase",
                        letterSpacing: "0.04em",
                        color: "#374151",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}>
                        {def.title}
                      </h3>
                      <button
                        onClick={(e) => { e.stopPropagation(); handleChartClick(i); }}
                        title="Change visualization type"
                        style={{
                          flexShrink: 0, marginLeft: 6, width: 18, height: 18,
                          border: "1px solid #e2e8f0", borderRadius: 4,
                          background: activePage.selectedChartIdx === i ? "#16a34a" : "#fff",
                          color: activePage.selectedChartIdx === i ? "#fff" : "#94a3b8",
                          fontSize: 11, cursor: "pointer", lineHeight: 1,
                          display: "flex", alignItems: "center", justifyContent: "center",
                          padding: 0,
                        }}
                      >⚙</button>
                    </div>
                    <div style={{ flex: 1, position: "relative", minHeight: 0 }}>
                      <canvas
                        id={`chart_${activePageIdx}_${i}`}
                        style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

      {/* ── Auto Clean Modal (full screen, leaves left sidebar visible) ── */}
      {showCleanModal && cleanReport && (
        <div
          className="modal-overlay"
          onClick={() => setShowCleanModal(false)}
          style={{ padding: 0, position: "absolute", inset: 0, zIndex: 50 }}
        >
          <div
            className="modal-box"
            onClick={e => e.stopPropagation()}
            style={{
              maxWidth: "100%",
              width: "100%",
              height: "100%",
              maxHeight: "100%",
              borderRadius: 0,
              margin: 0,
              display: "flex",
              flexDirection: "column",
            }}
          >
            <div className="modal-header">
              <div className="modal-title">
                🧹 Auto Clean Report
              </div>
              <button className="modal-close" onClick={() => setShowCleanModal(false)}>✕</button>
            </div>
            <div style={{ padding: "12px 16px", flex: 1, overflowY: "auto" }}>
              {/* Row counts */}
              <div style={{ display: "flex", gap: 10, marginBottom: 14 }}>
                <div className="kpi-card" style={{ flex: 1, textAlign: "center" }}>
                  <div className="label">Rows Before</div>
                  <div className="value" style={{ color: "#ef4444" }}>{cleanReport.rows_before?.toLocaleString()}</div>
                </div>
                <div className="kpi-card" style={{ flex: 1, textAlign: "center" }}>
                  <div className="label">Rows After</div>
                  <div className="value" style={{ color: "#16a34a" }}>{cleanReport.rows_after?.toLocaleString()}</div>
                </div>
                <div className="kpi-card" style={{ flex: 1, textAlign: "center" }}>
                  <div className="label">Removed</div>
                  <div className="value" style={{ color: "#f59e0b" }}>
                    {((cleanReport.rows_before || 0) - (cleanReport.rows_after || 0)).toLocaleString()}
                  </div>
                </div>
              </div>

              {/* Report steps */}
              <div style={{ maxHeight: 260, overflowY: "auto", marginBottom: 14, borderRadius: 6, border: "1px solid #e5e7eb" }}>
                {cleanReport.report?.map((r, i) => (
                  <div key={i} style={{
                    padding: "7px 12px",
                    fontSize: 12,
                    lineHeight: 1.5,
                    background: i % 2 === 0 ? "#f8fafc" : "#ffffff",
                    borderBottom: "1px solid #f1f5f9",
                  }}>
                    {r}
                  </div>
                ))}
              </div>

              {/* Action buttons */}
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  onClick={applyCleanedFile}
                  style={{
                    flex: 1, padding: "8px", border: "none", borderRadius: 6,
                    background: "#16a34a", color: "#fff", fontWeight: 600,
                    fontSize: 13, cursor: "pointer",
                  }}
                >
                  ✅ Use Cleaned Data & Generate Dashboard
                </button>
                <button
                  onClick={() => setShowCleanModal(false)}
                  style={{
                    padding: "8px 14px", border: "1px solid #e5e7eb", borderRadius: 6,
                    background: "#fff", color: "#64748b", fontSize: 13, cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
              </div>

              {/* ── Cleaned dataset dashboard preview ── */}
              {cleanReport.dashboardCharts && (
                <div style={{ marginTop: 18 }}>
                  {cleanReport.dashboardKpis && Object.keys(cleanReport.dashboardKpis).length > 0 && (
                    <div className="kpi-row" style={{ marginBottom: 8, gap: 6 }}>
                      {cleanReport.dashboardKpis.total          != null && <div className="kpi-card"><div className="label">Total</div><div className="value">{fmt(cleanReport.dashboardKpis.total)}</div></div>}
                      {cleanReport.dashboardKpis.average        != null && <div className="kpi-card"><div className="label">Average</div><div className="value">{fmt(cleanReport.dashboardKpis.average)}</div></div>}
                      {cleanReport.dashboardKpis.max            != null && <div className="kpi-card"><div className="label">Maximum</div><div className="value">{fmt(cleanReport.dashboardKpis.max)}</div></div>}
                      {cleanReport.dashboardKpis.min            != null && <div className="kpi-card"><div className="label">Minimum</div><div className="value">{fmt(cleanReport.dashboardKpis.min)}</div></div>}
                      {cleanReport.dashboardKpis.total_rows     != null && <div className="kpi-card"><div className="label">Rows</div><div className="value">{fmt(cleanReport.dashboardKpis.total_rows)}</div></div>}
                      {cleanReport.dashboardKpis.total_columns  != null && <div className="kpi-card"><div className="label">Columns</div><div className="value">{fmt(cleanReport.dashboardKpis.total_columns)}</div></div>}
                      {cleanReport.dashboardKpis.unique_categories != null && <div className="kpi-card"><div className="label">Categories</div><div className="value">{fmt(cleanReport.dashboardKpis.unique_categories)}</div></div>}
                    </div>
                  )}
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(3, 1fr)",
                      gridTemplateRows: "repeat(2, 1fr)",
                      gap: "8px",
                      height: "calc(100% - 60px)",
                      minHeight: 320,
                    }}
                  >
                    {cleanReport.dashboardCharts.map((def, i) => (
                      <div
                        key={i}
                        className="chart-card"
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          overflow: "hidden",
                          padding: "6px 8px 6px",
                          minHeight: 0,
                        }}
                      >
                        <h3 style={{
                          margin: 0,
                          marginBottom: 3,
                          fontSize: 11,
                          fontWeight: 600,
                          textTransform: "uppercase",
                          letterSpacing: "0.04em",
                          color: "#374151",
                          flexShrink: 0,
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}>
                          {def.title}
                        </h3>
                        <div style={{ flex: 1, position: "relative", minHeight: 0 }}>
                          <canvas
                            id={`cleanChart_${i}`}
                            style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
        </div>

        {/* Right Sidebar */}
        <div className="sidebar-right" style={{ flexShrink: 0, overflowY: "auto" }}>
          <h4>Visualizations</h4>
          {activePage.selectedChartIdx !== null && (
            <p className="viz-hint">Select type for Chart {activePage.selectedChartIdx + 1}</p>
          )}
          <div className="viz-grid">
            {VIZ_ICONS.map(({ title, svg }) => (
              <div key={title} className="viz-item" title={title} onClick={() => handleVizChange(title)}>
                {svg}
              </div>
            ))}
          </div>
          <h4>Datasets</h4>
          <div id="datasetList">
            {allDatasets.length === 0
              ? <p style={{ fontSize: 12, color: "#aaa" }}>No file uploaded yet.</p>
              : allDatasets.map(fname => (
                  <div
                    key={fname}
                    className={`dataset-item ${uploadedFile === fname ? "active" : ""}`}
                    onClick={() => switchDataset(fname)}
                    title={`Switch to ${fname}`}
                  >
                    <span className="dataset-name">{fname}</span>
                    <button
                      className="dataset-delete-btn"
                      onClick={e => { e.stopPropagation(); deleteDataset(fname); }}
                      title="Remove dataset"
                    >✕</button>
                  </div>
                ))
            }
          </div>
        </div>
      </div>

      {/* ── Page Tab Bar ── (bottom, like PowerPoint) */}
      <div
        className="page-tabbar"
        style={{
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          background: "#f1f5f9",
          borderTop: "1px solid #e2e8f0",
          padding: "0 8px",
          height: 32,
          gap: 2,
          userSelect: "none",
        }}
      >
        {pages.map((page, idx) => (
          <button
            key={idx}
            onClick={() => switchPage(idx)}
            style={{
              padding: "0 14px",
              height: 26,
              border: "1px solid",
              borderRadius: "4px 4px 0 0",
              cursor: "pointer",
              fontSize: 12,
              fontWeight: activePageIdx === idx ? 700 : 400,
              background: activePageIdx === idx ? "#ffffff" : "#e2e8f0",
              borderColor: activePageIdx === idx ? "#cbd5e1" : "transparent",
              color: activePageIdx === idx ? "#1e3a5f" : "#64748b",
              transition: "all 0.15s",
              outline: "none",
              whiteSpace: "nowrap",
            }}
          >
            {page.name}
          </button>
        ))}

        {/* ＋ Add Page button */}
        <button
          onClick={addPage}
          title="Add new page"
          style={{
            width: 26,
            height: 26,
            border: "1px dashed #94a3b8",
            borderRadius: 4,
            background: "transparent",
            cursor: "pointer",
            fontSize: 16,
            color: "#64748b",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            lineHeight: 1,
            outline: "none",
            marginLeft: 4,
            transition: "background 0.15s",
          }}
          onMouseEnter={e => e.currentTarget.style.background = "#e2e8f0"}
          onMouseLeave={e => e.currentTarget.style.background = "transparent"}
        >
          +
        </button>

        {/* Right side: current page indicator */}
        <span style={{ marginLeft: "auto", fontSize: 11, color: "#94a3b8" }}>
          {activePageIdx + 1} / {pages.length}
        </span>
      </div>

      {/* ── Dataset Excel Viewer Modal ── */}
      {showDataModal && (
        <div className="modal-overlay" onClick={() => setShowDataModal(false)}>
          <div className="modal-box" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" style={{ marginRight: 8 }}>
                  <rect x="2" y="3" width="20" height="18" rx="2" stroke="#2196F3" strokeWidth="1.8" fill="none"/>
                  <line x1="2" y1="9" x2="22" y2="9" stroke="#2196F3" strokeWidth="1.5"/>
                  <line x1="8" y1="3" x2="8" y2="21" stroke="#90CAF9" strokeWidth="1"/>
                  <line x1="14" y1="3" x2="14" y2="21" stroke="#90CAF9" strokeWidth="1"/>
                  <line x1="2" y1="15" x2="22" y2="15" stroke="#90CAF9" strokeWidth="1"/>
                </svg>
                {uploadedFile}
                <span className="modal-rowcount">{datasetTotal.toLocaleString()} rows × {datasetCols.length} columns</span>
              </div>
              <button className="modal-close" onClick={() => { setShowDataModal(false); setColumnDetail(null); setSelectedColumn(null); }}>✕</button>
            </div>
            <div className="modal-body">
              {columnDetail ? (
                <div className="col-detail">
                  <div className="col-detail-header">
                    <button className="back-btn" onClick={() => { setColumnDetail(null); setSelectedColumn(null); }}>← Back to Table</button>
                    <span className="col-detail-title">📌 {columnDetail.column}</span>
                    <span className="col-detail-meta">Type: <b>{columnDetail.dtype}</b> &nbsp;|&nbsp; Unique: <b>{columnDetail.unique_count}</b> &nbsp;|&nbsp; Nulls: <b>{columnDetail.null_count}</b></span>
                  </div>
                  <div className="col-values-grid">
                    <div className="col-values-head"><span>#</span><span>{columnDetail.column}</span></div>
                    <div className="col-values-body">
                      {columnDetail.values.map((v, i) => (
                        <div key={i} className={`col-value-row ${i % 2 === 0 ? "even" : ""}`}>
                          <span className="row-num">{i + 1}</span>
                          <span>{v === null ? <em style={{ color: "#aaa" }}>null</em> : String(v)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="excel-table-wrap">
                  <table className="excel-table">
                    <thead>
                      <tr>
                        <th className="row-idx-head">#</th>
                        {datasetCols.map(col => (
                          <th
                            key={col}
                            className={`col-head ${selectedColumn === col ? "col-head-active" : ""}`}
                            onClick={() => openColumnDetail(col)}
                            title={`Explore: ${col}`}
                          >
                            {col}<span className="col-arrow">▼</span>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {datasetRows.map((row, ri) => (
                        <tr key={ri} className={ri % 2 === 0 ? "row-even" : ""}>
                          <td className="row-idx">{ri + 1}</td>
                          {datasetCols.map(col => (
                            <td key={col}>{row[col] === null || row[col] === undefined ? "" : String(row[col])}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── AI Chat Panel ── */}
      {showChat && (
        <div className="chat-overlay" onClick={() => setShowChat(false)}>
          <div className="chat-panel" onClick={e => e.stopPropagation()}>
            <div className="chat-header">
              <div className="chat-header-left">
                <div className="chat-avatar">🤖</div>
                <div>
                  <div className="chat-title">AI Data Analyst</div>
                  <div className="chat-subtitle">Powered by Groq · {uploadedFile}</div>
                </div>
              </div>
              <button className="modal-close" onClick={() => setShowChat(false)}>✕</button>
            </div>

            {insights.length > 0 && (
              <div className="insights-strip">
                {insights.map((ins, i) => (
                  <div key={i} className="insight-card">
                    <span className="insight-icon">{ins.icon}</span>
                    <div>
                      <div className="insight-title">{ins.title}</div>
                      <div className="insight-text">{ins.insight}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="chat-messages">
              {chatMessages.map((msg, i) => (
                <div key={i} className={`chat-bubble ${msg.role === "user" ? "user-bubble" : "ai-bubble"}`}>
                  {msg.role === "assistant" && <span className="bubble-avatar">🤖</span>}
                  <div className="bubble-text" style={{ whiteSpace: "pre-wrap" }}>{msg.content}</div>
                </div>
              ))}
              {chatLoading && (
                <div className="chat-bubble ai-bubble">
                  <span className="bubble-avatar">🤖</span>
                  <div className="bubble-text typing-dots"><span/><span/><span/></div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            <div className="suggested-questions">
              {SUGGESTED_QUESTIONS.map((q, i) => (
                <button key={i} className="suggest-btn" onClick={() => sendChatMessage(q)}>{q}</button>
              ))}
            </div>

            <div className="chat-input-row">
              <input
                className="chat-input"
                placeholder="Ask about your data..."
                value={chatInput}
                onChange={e => setChatInput(e.target.value)}
                onKeyDown={e => e.key === "Enter" && !e.shiftKey && sendChatMessage()}
                disabled={chatLoading}
              />
              <button
                className="chat-send-btn"
                onClick={() => sendChatMessage()}
                disabled={chatLoading || !chatInput.trim()}
              >
                {chatLoading ? "..." : "➤"}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}