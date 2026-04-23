// ═══════════════════════════════════════════════════════════════════
// SLIDEGEN — MOTOR VISUAL COMPLETO
// Archivo: lib/pptx-renderer.js
// Este archivo toma el JSON de Claude y produce slides hermosas.
// La calidad visual está AQUÍ, no en el prompt de IA.
// ═══════════════════════════════════════════════════════════════════

const pptxgen = require("pptxgenjs");

// ─── PALETAS POR ESTILO ─────────────────────────────────────────────
const PALETAS = {
  DARK_TECH: {
    bg_oscuro:   "0A1628",
    bg_medio:    "0F2044",
    bg_claro:    "F0F4F8",
    acento1:     "00B4D8",
    acento2:     "F5A623",
    acento3:     "00A86B",
    alerta:      "E63946",
    texto_claro: "FFFFFF",
    texto_gris:  "94A3B8",
    texto_dark:  "0A1628",
    card_bg:     "1A3A6B",
    borde:       "1E5FA8",
  },
  ACADEMIC_LIGHT: {
    bg_oscuro:   "1A3A6B",
    bg_medio:    "EFF6FF",
    bg_claro:    "F0F4F8",
    acento1:     "1E5FA8",
    acento2:     "F59E0B",
    acento3:     "059669",
    alerta:      "DC2626",
    texto_claro: "FFFFFF",
    texto_gris:  "64748B",
    texto_dark:  "0F172A",
    card_bg:     "FFFFFF",
    borde:       "CBD5E1",
  },
  MODERN_TECH: {
    bg_oscuro:   "1A1A2E",
    bg_medio:    "16213E",
    bg_claro:    "F8FAFC",
    acento1:     "F5A623",
    acento2:     "00B4D8",
    acento3:     "00A86B",
    alerta:      "E63946",
    texto_claro: "FFFFFF",
    texto_gris:  "94A3B8",
    texto_dark:  "1A1A2E",
    card_bg:     "0F2044",
    borde:       "2D3561",
  },
  MINIMAL: {
    bg_oscuro:   "0F172A",
    bg_medio:    "F8FAFC",
    bg_claro:    "FFFFFF",
    acento1:     "334155",
    acento2:     "0891B2",
    acento3:     "059669",
    alerta:      "DC2626",
    texto_claro: "FFFFFF",
    texto_gris:  "94A3B8",
    texto_dark:  "0F172A",
    card_bg:     "FFFFFF",
    borde:       "E2E8F0",
  },
};

// ─── COLOR POR TIPO DE SLIDE ────────────────────────────────────────
const COLOR_TEMA_MAP = {
  azul:       "acento1",
  naranja:    "acento2",
  verde:      "acento3",
  rojo:       "alerta",
  purpura:    "6B21A8",
  amarillo:   "F5A623",
  gris_oscuro:"bg_oscuro",
};

// ─── HELPERS ────────────────────────────────────────────────────────
const ms = () => ({
  type:"outer", blur:8, offset:3, angle:135, color:"000000", opacity:0.12
});

function getColor(paleta, key) {
  return paleta[key] || key;
}

function headerBar(slide, paleta, titulo, subtitulo, colorKey) {
  const col = paleta[colorKey] || colorKey || paleta.acento1;
  slide.addShape("rect", {
    x:0, y:0, w:10, h:1.05,
    fill:{ color: col }, line:{type:"none"}
  });
  slide.addText(titulo.toUpperCase(), {
    x:0.4, y:0, w:8.5, h:1.05,
    fontSize:22, bold:true, color:paleta.texto_claro,
    fontFace:"Arial Black", valign:"middle", margin:0
  });
  if (subtitulo) {
    slide.addText(subtitulo, {
      x:0.4, y:0, w:9.2, h:1.05,
      fontSize:11, color:"FFFFFF", italic:true,
      valign:"bottom", align:"right", margin:{bottom:8}
    });
  }
}

function accentStripe(slide, paleta, colorKey) {
  const col = paleta[colorKey] || paleta.acento1;
  slide.addShape("rect", {
    x:0, y:0, w:10, h:0.07,
    fill:{ color: col }, line:{type:"none"}
  });
}

// ─── TARJETA GENÉRICA ───────────────────────────────────────────────
function addCard(slide, { x, y, w, h, headerText, headerColor, bodyLines, paleta, dark }) {
  const bg = dark ? paleta.card_bg : "FFFFFF";
  const textColor = dark ? paleta.texto_claro : paleta.texto_dark;
  const borderColor = dark ? paleta.borde : paleta.borde;

  slide.addShape("rect", {
    x, y, w, h,
    fill:{ color: bg },
    line:{ color: borderColor, pt:0.8 },
    shadow: ms()
  });
  if (headerText) {
    slide.addShape("rect", {
      x, y, w, h:0.5,
      fill:{ color: headerColor || paleta.acento1 },
      line:{type:"none"}
    });
    slide.addText(headerText, {
      x, y, w, h:0.5,
      fontSize:12, bold:true, color:paleta.texto_claro,
      align:"center", valign:"middle", margin:0
    });
  }
  if (bodyLines && bodyLines.length > 0) {
    const startY = headerText ? y + 0.58 : y + 0.12;
    const lineH = (h - (headerText ? 0.62 : 0.2)) / Math.max(bodyLines.length, 1);
    bodyLines.forEach((line, i) => {
      slide.addText(line, {
        x: x + 0.12, y: startY + i * lineH,
        w: w - 0.24, h: Math.min(lineH, 0.55),
        fontSize:11, color:textColor,
        valign:"middle", margin:0
      });
    });
  }
}

// ─── LISTA CON ÍCONOS NUMERADOS ─────────────────────────────────────
function addNumberedList(slide, { items, x, y, w, paleta, colorKey, dark, fontSize }) {
  const col = paleta[colorKey] || paleta.acento1;
  const textColor = dark ? paleta.texto_claro : paleta.texto_dark;
  const rowH = Math.min(0.72, 4.0 / Math.max(items.length, 1));
  items.forEach((item, i) => {
    const ry = y + i * rowH;
    const bg = dark
      ? (i % 2 === 0 ? paleta.bg_medio : paleta.card_bg)
      : (i % 2 === 0 ? "FFFFFF" : "F8FAFF");
    slide.addShape("rect", {
      x, y:ry, w, h:rowH - 0.04,
      fill:{ color: bg },
      line:{ color: paleta.borde, pt:0.5 }
    });
    slide.addShape("rect", { x, y:ry, w:0.06, h:rowH - 0.04, fill:{ color: col }, line:{type:"none"} });
    slide.addShape("oval", {
      x: x + 0.12, y: ry + (rowH - 0.04 - 0.38) / 2,
      w: 0.38, h: 0.38,
      fill:{ color: col }, line:{type:"none"}
    });
    slide.addText(String(i + 1), {
      x: x + 0.12, y: ry + (rowH - 0.04 - 0.38) / 2,
      w: 0.38, h: 0.38,
      fontSize:12, bold:true, color:paleta.texto_claro,
      align:"center", valign:"middle", margin:0
    });
    slide.addText(item, {
      x: x + 0.62, y: ry, w: w - 0.72, h: rowH - 0.04,
      fontSize: fontSize || 12, color:textColor,
      valign:"middle", margin:0
    });
  });
}

// ─── GRID DE TARJETAS ───────────────────────────────────────────────
function addCardGrid(slide, { cards, startY, paleta, dark, cols }) {
  const numCols = cols || (cards.length <= 2 ? 2 : cards.length <= 4 ? 2 : 3);
  const cardW = (9.2 / numCols) - 0.15;
  const cardH = cards.length <= 4 ? 1.82 : 1.45;
  const colors = [paleta.acento1, paleta.acento2, paleta.acento3, paleta.alerta, "6B21A8", "0891B2"];
  cards.forEach((card, i) => {
    const col = i % numCols;
    const row = Math.floor(i / numCols);
    const x = 0.4 + col * (cardW + 0.15);
    const y = startY + row * (cardH + 0.15);
    const headerColor = card.color || colors[i % colors.length];
    addCard(slide, {
      x, y, w:cardW, h:cardH,
      headerText: card.titulo,
      headerColor,
      bodyLines: card.items || [card.descripcion],
      paleta, dark
    });
  });
}

// ─── STAT CALLOUTS ─────────────────────────────────────────────────
function addStatCallouts(slide, { stats, y, paleta, dark }) {
  const w = 9.2 / stats.length - 0.15;
  stats.forEach((st, i) => {
    const x = 0.4 + i * (w + 0.15);
    const bg = dark ? paleta.bg_medio : paleta.bg_claro;
    const borderColor = [paleta.acento1, paleta.acento2, paleta.acento3][i % 3];
    slide.addShape("rect", {
      x, y, w, h:1.75,
      fill:{ color: bg },
      line:{ color: borderColor, pt:1.5 },
      shadow: ms()
    });
    slide.addShape("rect", { x, y, w, h:0.06, fill:{ color: borderColor }, line:{type:"none"} });
    slide.addText(st.numero, {
      x, y: y + 0.15, w, h:0.8,
      fontSize:44, bold:true, fontFace:"Arial Black",
      color: borderColor, align:"center", margin:0
    });
    slide.addText(st.unidad, {
      x, y: y + 0.92, w, h:0.35,
      fontSize:13, bold:true, color: dark ? paleta.acento1 : paleta.acento1,
      align:"center", margin:0
    });
    slide.addText(st.descripcion, {
      x: x + 0.1, y: y + 1.28, w: w - 0.2, h:0.4,
      fontSize:11, color: dark ? paleta.texto_gris : "555555",
      align:"center", margin:0
    });
  });
}

// ═══════════════════════════════════════════════════════════════════
// RENDERIZADORES POR TIPO DE SLIDE
// ═══════════════════════════════════════════════════════════════════

function renderPortada(slide, data, paleta) {
  slide.background = { color: paleta.bg_oscuro };

  slide.addShape("rect", { x:0, y:0, w:0.12, h:5.625, fill:{ color: paleta.acento1 }, line:{type:"none"} });
  slide.addShape("rect", { x:0.18, y:0, w:0.05, h:5.625, fill:{ color: paleta.acento1, transparency:60 }, line:{type:"none"} });
  slide.addShape("rect", { x:7.3, y:0, w:2.7, h:5.625, fill:{ color: paleta.bg_medio }, line:{type:"none"} });
  slide.addShape("rect", { x:7.3, y:0, w:0.06, h:5.625, fill:{ color: paleta.acento1 }, line:{type:"none"} });
  slide.addShape("oval", { x:7.8, y:-0.5, w:2.8, h:2.8, fill:{ color: paleta.borde, transparency:70 }, line:{type:"none"} });
  slide.addShape("oval", { x:8.5, y:3.8, w:1.8, h:1.8, fill:{ color: paleta.acento1, transparency:80 }, line:{type:"none"} });

  slide.addShape("rect", { x:0.45, y:0.55, w:3.2, h:0.38, fill:{ color: paleta.acento1 }, line:{type:"none"} });
  slide.addText("MÓDULO · JORNADA", {
    x:0.45, y:0.55, w:3.2, h:0.38,
    fontSize:9, bold:true, color:paleta.texto_dark,
    align:"center", valign:"middle", charSpacing:2, margin:0
  });

  slide.addText(data.titulo_presentacion || "TÍTULO DE LA PRESENTACIÓN", {
    x:0.42, y:1.1, w:6.6, h:3.0,
    fontSize:54, bold:true, color:paleta.texto_claro,
    fontFace:"Arial Black", margin:0
  });

  if (data.subtitulo) {
    slide.addText(data.subtitulo, {
      x:0.42, y:3.18, w:6.6, h:0.5,
      fontSize:15, color:paleta.texto_gris, italic:true, margin:0
    });
  }

  slide.addShape("rect", { x:0.42, y:3.82, w:3.5, h:0.05, fill:{ color: paleta.acento2 }, line:{type:"none"} });

  slide.addText([
    { text:(data.autor || "Docente"), options:{ bold:true, color:paleta.texto_claro }},
    { text:"\n"+new Date().getFullYear(), options:{ color:paleta.texto_gris }}
  ], { x:0.42, y:4.0, w:6, h:0.7, fontSize:13, margin:0 });

  slide.addText([
    { text:"⏱ DURACIÓN\n", options:{ bold:true, fontSize:14, color:paleta.acento2 }},
    { text:(data.duracion || "5 horas")+"\n\n", options:{ fontSize:11, color:paleta.texto_gris }},
    { text:"EVALUACIÓN\n", options:{ bold:true, fontSize:11, color:paleta.acento1 }},
    { text:(data.evaluacion?.tipo || "Actividad práctica"), options:{ fontSize:10, color:paleta.texto_gris }},
  ], { x:7.45, y:1.5, w:2.3, h:3.5, fontSize:11, align:"center", valign:"top", margin:0 });
}

function renderAgenda(slide, data, paleta) {
  slide.background = { color: paleta.bg_claro };
  slide.addShape("rect", { x:0, y:0, w:10, h:1.05, fill:{ color: paleta.bg_oscuro }, line:{type:"none"} });
  slide.addText("AGENDA DE HOY", {
    x:0.4, y:0, w:9, h:1.05,
    fontSize:26, bold:true, color:paleta.texto_claro,
    fontFace:"Arial Black", valign:"middle", margin:0
  });

  const bloques = data.contenido?.bloques?.[0]?.items || [];
  const tipoColors = {
    "INTRO":    paleta.acento1,
    "TEORÍA":   paleta.bg_oscuro,
    "TALLER":   paleta.acento1,
    "RECESO":   "9CA3AF",
    "EVAL":     paleta.acento3,
    "ACTIVIDAD":paleta.acento2,
  };

  bloques.forEach((bloque, i) => {
    const y = 1.22 + i * 0.6;
    const isEven = i % 2 === 0;
    slide.addShape("rect", {
      x:0.35, y, w:9.3, h:0.54,
      fill:{ color: isEven ? "FFFFFF" : "F0F7FF" },
      line:{ color: paleta.borde, pt:0.5 }, shadow: ms()
    });
    const tipo = bloque.split("·")[0]?.trim().toUpperCase() || "BLOQUE";
    const col = tipoColors[tipo] || paleta.acento1;
    slide.addShape("rect", { x:0.35, y, w:0.07, h:0.54, fill:{ color: col }, line:{type:"none"} });
    slide.addText(bloque, {
      x:0.52, y, w:8.9, h:0.54,
      fontSize:12, color:paleta.texto_dark,
      valign:"middle", margin:{left:8}
    });
  });
}

function renderTeoria(slide, data, paleta, dark) {
  const bg = dark ? paleta.bg_oscuro : paleta.bg_claro;
  slide.background = { color: bg };

  const colorKey = data.color_tema || "azul";
  const col = paleta[COLOR_TEMA_MAP[colorKey]] || paleta[colorKey] || paleta.acento1;

  headerBar(slide, paleta, data.titulo, data.subtitulo, col);

  const bloques = data.contenido?.bloques || [];
  let currentY = 1.2;

  bloques.forEach((bloque) => {
    if (!bloque) return;

    if (bloque.tipo === "estadistica" && bloque.items?.length > 0) {
      const stats = bloque.items.map(s => {
        const parts = s.split(":");
        return { numero: parts[0]?.trim() || s, unidad: parts[1]?.trim() || "", descripcion: parts[2]?.trim() || "" };
      });
      addStatCallouts(slide, { stats: stats.slice(0, 4), y: currentY, paleta, dark });
      currentY += 2.1;

    } else if (bloque.tipo === "comparacion" && bloque.items?.length > 0) {
      const cards = bloque.items.map((item, i) => ({
        titulo: item.split(":")[0] || item,
        items: [item.split(":")[1] || ""],
        color: [paleta.acento1, paleta.acento2, paleta.acento3, paleta.alerta][i % 4]
      }));
      addCardGrid(slide, { cards, startY: currentY, paleta, dark });
      currentY += Math.ceil(cards.length / 2) * 2.0;

    } else if (bloque.tipo === "lista" || bloque.tipo === "pasos") {
      if (bloque.titulo_bloque) {
        slide.addShape("rect", {
          x:0.35, y:currentY, w:9.3, h:0.45,
          fill:{ color: col, transparency:15 }, line:{type:"none"}
        });
        slide.addText(bloque.titulo_bloque, {
          x:0.5, y:currentY, w:9, h:0.45,
          fontSize:13, bold:true, color: dark ? paleta.texto_claro : paleta.texto_dark,
          valign:"middle", margin:0
        });
        currentY += 0.5;
      }
      const items = (bloque.items || []).slice(0, 7);
      addNumberedList(slide, {
        items, x:0.35, y:currentY, w:9.3, paleta,
        colorKey: col, dark, fontSize:12
      });
      currentY += items.length * 0.72 + 0.2;

    } else if (bloque.tipo === "definicion") {
      slide.addShape("rect", {
        x:0.35, y:currentY, w:9.3, h:0.88,
        fill:{ color: paleta.bg_oscuro }, line:{type:"none"}, shadow: ms()
      });
      slide.addText([
        { text:(bloque.titulo_bloque ? bloque.titulo_bloque + ": " : ""), options:{ bold:true, color:paleta.acento1 }},
        { text:(bloque.items?.[0] || ""), options:{ color:paleta.texto_claro }}
      ], {
        x:0.5, y:currentY, w:9.1, h:0.88,
        fontSize:14, valign:"middle", margin:{left:12}
      });
      currentY += 1.0;
      if (bloque.items?.length > 1) {
        const rest = bloque.items.slice(1);
        addNumberedList(slide, { items:rest, x:0.35, y:currentY, w:9.3, paleta, colorKey:col, dark, fontSize:12 });
        currentY += rest.length * 0.72 + 0.2;
      }

    } else if (bloque.tipo === "tabla" && bloque.items?.length > 0) {
      const rows = bloque.items.map(row => row.split("|").map(cell => cell.trim()));
      if (rows.length > 0) {
        const tableData = rows.map((row, ri) => row.map(cell => ({
          text: cell,
          options: {
            bold: ri === 0,
            color: ri === 0 ? paleta.texto_claro : (dark ? paleta.texto_claro : paleta.texto_dark),
            fill: { color: ri === 0 ? col : (ri % 2 === 0 ? (dark ? paleta.bg_medio : "F8FAFF") : (dark ? paleta.card_bg : "FFFFFF")) },
            align: ri === 0 ? "center" : "left",
          }
        })));
        slide.addTable(tableData, {
          x:0.35, y:currentY, w:9.3,
          fontSize:11,
          border:{ pt:0.5, color:paleta.borde }
        });
        currentY += rows.length * 0.5 + 0.3;
      }

    } else if (bloque.tipo === "cita") {
      slide.addShape("rect", {
        x:0.35, y:currentY, w:9.3, h:1.2,
        fill:{ color: col, transparency:88 }, line:{ color:col, pt:1.5 }
      });
      slide.addText([
        { text:"❝  ", options:{ color:col, fontSize:18 }},
        { text:(bloque.items?.[0] || ""), options:{ color:dark ? paleta.texto_claro : paleta.texto_dark, italic:true, fontSize:13 }},
        { text:"\n— "+(bloque.titulo_bloque || ""), options:{ color:paleta.texto_gris, fontSize:11 }}
      ], {
        x:0.52, y:currentY, w:9.0, h:1.2,
        valign:"middle", margin:{left:10}
      });
      currentY += 1.35;

    } else if (bloque.tipo === "ejemplo" && bloque.items?.length > 0) {
      const cards = bloque.items.slice(0, 6).map((item, i) => {
        const parts = item.split("=");
        return { titulo: parts[0]?.trim() || item, descripcion: parts[1]?.trim() || "", color: [paleta.acento1, paleta.acento2, paleta.acento3][i % 3] };
      });
      addCardGrid(slide, { cards, startY: currentY, paleta, dark });
      currentY += Math.ceil(cards.length / 3) * 2.0;
    }

    if (bloque.nota_docente) {
      slide.addShape("rect", {
        x:0.35, y:Math.min(currentY, 5.1), w:9.3, h:0.38,
        fill:{ color: "FEFCE8" }, line:{ color:"F5C400", pt:0.8 }
      });
      slide.addText("⚠️  Nota docente: "+bloque.nota_docente, {
        x:0.5, y:Math.min(currentY, 5.1), w:9.1, h:0.38,
        fontSize:10, color:"78450A", valign:"middle", margin:0
      });
    }
  });

  if (data.analogia) {
    const noteY = 5.0;
    slide.addShape("rect", {
      x:0.35, y:noteY, w:9.3, h:0.45,
      fill:{ color: paleta.acento2, transparency:20 }, line:{ color:paleta.acento2, pt:0.8 }
    });
    slide.addText("🏭  "+data.analogia, {
      x:0.5, y:noteY, w:9.1, h:0.45,
      fontSize:11, color: dark ? paleta.texto_claro : paleta.texto_dark,
      valign:"middle", italic:true, margin:0
    });
  }
}

function renderTaller(slide, data, paleta) {
  slide.background = { color: paleta.bg_claro };
  slide.addShape("rect", { x:0, y:0, w:10, h:1.05, fill:{ color: paleta.acento1 }, line:{type:"none"} });
  slide.addText("🛠️  "+data.titulo.toUpperCase(), {
    x:0.4, y:0, w:9, h:1.05,
    fontSize:24, bold:true, color:paleta.texto_claro,
    fontFace:"Arial Black", valign:"middle", margin:0
  });
  if (data.subtitulo) {
    slide.addText(data.subtitulo, {
      x:0.4, y:0, w:9.2, h:1.05,
      fontSize:11, color:"B2EBF2", valign:"bottom", align:"right", margin:{bottom:8}
    });
  }

  const instrucciones = data.contenido?.bloques?.[0]?.items || [];
  const lateral = data.contenido?.bloques?.[1]?.items || [];

  const mainW = lateral.length > 0 ? 5.8 : 9.3;

  slide.addShape("rect", { x:0.35, y:1.18, w:mainW, h:4.2, fill:{ color:"FFFFFF" }, line:{ color:paleta.borde, pt:1 }, shadow:ms() });
  slide.addShape("rect", { x:0.35, y:1.18, w:mainW, h:0.5, fill:{ color:paleta.acento1 }, line:{type:"none"} });
  slide.addText("📋 INSTRUCCIONES", {
    x:0.35, y:1.18, w:mainW, h:0.5,
    fontSize:13, bold:true, color:paleta.texto_claro,
    align:"center", valign:"middle", margin:0
  });

  instrucciones.forEach((paso, i) => {
    slide.addShape("oval", {
      x:0.52, y:1.83 + i * 0.7, w:0.38, h:0.38,
      fill:{ color:paleta.acento1 }, line:{type:"none"}
    });
    slide.addText(String(i+1), {
      x:0.52, y:1.83 + i * 0.7, w:0.38, h:0.38,
      fontSize:13, bold:true, color:paleta.texto_claro,
      align:"center", valign:"middle", margin:0
    });
    slide.addText(paso, {
      x:1.02, y:1.82 + i * 0.7, w:mainW - 0.76, h:0.62,
      fontSize:12, color:paleta.texto_dark, valign:"middle", margin:0
    });
  });

  if (lateral.length > 0) {
    const lx = 6.28;
    slide.addShape("rect", {
      x:lx, y:1.18, w:3.37, h:4.2,
      fill:{ color:paleta.bg_oscuro }, line:{type:"none"}, shadow:ms()
    });
    slide.addShape("rect", {
      x:lx, y:1.18, w:3.37, h:0.5,
      fill:{ color:paleta.acento2 }, line:{type:"none"}
    });
    slide.addText("🎯 "+ (data.contenido?.bloques?.[1]?.titulo_bloque || "SISTEMAS"), {
      x:lx, y:1.18, w:3.37, h:0.5,
      fontSize:11, bold:true, color:paleta.texto_dark,
      align:"center", valign:"middle", charSpacing:0.5, margin:0
    });
    lateral.forEach((item, i) => {
      slide.addShape("rect", {
        x:lx+0.1, y:1.83 + i * 0.6, w:3.17, h:0.54,
        fill:{ color: i%2===0 ? paleta.card_bg : paleta.bg_medio }, line:{type:"none"}
      });
      slide.addText(item, {
        x:lx+0.18, y:1.83 + i * 0.6, w:3.0, h:0.54,
        fontSize:11, color:paleta.texto_claro, valign:"middle", margin:{left:8}
      });
    });
  }

  if (data.tiempo_sugerido_min) {
    slide.addShape("rect", {
      x:0.35, y:5.28, w:9.3, h:0.28,
      fill:{ color:paleta.acento1, transparency:20 }, line:{ color:paleta.acento1, pt:0.5 }
    });
    slide.addText(`⏱ Tiempo estimado: ${data.tiempo_sugerido_min} minutos`, {
      x:0.45, y:5.28, w:5, h:0.28,
      fontSize:11, bold:true, color:paleta.acento1, valign:"middle", margin:0
    });
  }
}

function renderEvaluacion(slide, data, paleta, evaluacion) {
  slide.background = { color: paleta.bg_claro };
  slide.addShape("rect", { x:0, y:0, w:10, h:1.1, fill:{ color:paleta.acento3 }, line:{type:"none"} });
  slide.addText("⭐  EVALUACIÓN — "+data.titulo.toUpperCase(), {
    x:0.4, y:0, w:9.2, h:1.1,
    fontSize:22, bold:true, color:paleta.texto_claro,
    fontFace:"Arial Black", valign:"middle", margin:0
  });

  slide.addShape("rect", { x:0.3, y:1.2, w:5.7, h:4.2, fill:{ color:"FFFFFF" }, line:{ color:paleta.borde, pt:1 }, shadow:ms() });
  slide.addShape("rect", { x:0.3, y:1.2, w:5.7, h:0.52, fill:{ color:paleta.acento3 }, line:{type:"none"} });
  slide.addText("📋 INSTRUCCIONES", {
    x:0.3, y:1.2, w:5.7, h:0.52,
    fontSize:13, bold:true, color:paleta.texto_claro, align:"center", valign:"middle", margin:0
  });

  const instrucciones = data.contenido?.bloques?.[0]?.items || evaluacion?.instrucciones?.split(".").filter(Boolean) || [];
  instrucciones.slice(0, 5).forEach((paso, i) => {
    slide.addShape("oval", { x:0.47, y:1.85+i*0.68, w:0.38, h:0.38, fill:{ color:paleta.acento3 }, line:{type:"none"} });
    slide.addText(String(i+1), { x:0.47, y:1.85+i*0.68, w:0.38, h:0.38, fontSize:12, bold:true, color:paleta.texto_claro, align:"center", valign:"middle", margin:0 });
    slide.addText(paso.trim(), { x:0.95, y:1.85+i*0.68, w:4.9, h:0.58, fontSize:11.5, color:paleta.texto_dark, valign:"middle", margin:0 });
  });

  slide.addShape("rect", { x:6.05, y:1.2, w:3.65, h:4.2, fill:{ color:"FFFFFF" }, line:{ color:paleta.borde, pt:1 }, shadow:ms() });
  slide.addShape("rect", { x:6.05, y:1.2, w:3.65, h:0.52, fill:{ color:paleta.bg_oscuro }, line:{type:"none"} });
  slide.addText("📊 RÚBRICA", {
    x:6.05, y:1.2, w:3.65, h:0.52,
    fontSize:13, bold:true, color:paleta.texto_claro, align:"center", valign:"middle", margin:0
  });

  const rubrica = evaluacion?.rubrica || data.contenido?.bloques?.[1]?.items?.map((item, i) => ({
    criterio: item.split(":")[0], puntos: parseInt(item.split(":")[1]) || 25
  })) || [];

  rubrica.slice(0, 5).forEach((r, i) => {
    slide.addShape("rect", {
      x:6.05, y:1.82+i*0.68, w:3.65, h:0.62,
      fill:{ color: i%2===0 ? paleta.bg_claro : "FFFFFF" }, line:{ color:paleta.borde, pt:0.5 }
    });
    slide.addText(r.criterio, {
      x:6.15, y:1.85+i*0.68, w:2.65, h:0.56,
      fontSize:10.5, color:paleta.texto_dark, valign:"middle", margin:0
    });
    slide.addShape("oval", { x:8.85, y:1.87+i*0.68, w:0.65, h:0.5, fill:{ color:paleta.acento3 }, line:{type:"none"} });
    slide.addText(String(r.puntos), {
      x:8.85, y:1.87+i*0.68, w:0.65, h:0.5,
      fontSize:14, bold:true, color:paleta.texto_claro, align:"center", valign:"middle", margin:0
    });
  });

  slide.addShape("rect", { x:6.05, y:4.7, w:3.65, h:0.5, fill:{ color:paleta.acento3 }, line:{type:"none"} });
  slide.addText("TOTAL: 100 puntos", {
    x:6.05, y:4.7, w:3.65, h:0.5,
    fontSize:14, bold:true, color:paleta.texto_claro, align:"center", valign:"middle", margin:0
  });
}

function renderReceso(slide, data, paleta) {
  slide.background = { color: paleta.bg_oscuro };
  slide.addShape("oval", { x:2, y:0.5, w:6, h:6, fill:{ color:paleta.bg_medio }, line:{type:"none"} });
  slide.addText("☕", { x:1, y:0.8, w:8, h:2.0, fontSize:90, align:"center", margin:0 });
  slide.addText("RECESO", {
    x:1, y:2.7, w:8, h:1.0,
    fontSize:62, bold:true, color:paleta.texto_claro,
    fontFace:"Arial Black", align:"center", margin:0
  });
  slide.addText(data.subtitulo || "10:30 a.m. — 11:00 a.m.", {
    x:1, y:3.7, w:8, h:0.6,
    fontSize:22, color:paleta.acento2, align:"center", margin:0
  });
  slide.addText("30 minutos · Regresamos puntuales", {
    x:1, y:4.3, w:8, h:0.45,
    fontSize:14, color:paleta.texto_gris, align:"center", italic:true, margin:0
  });
}

function renderDatosCuriosos(slide, data, paleta) {
  slide.background = { color: paleta.bg_oscuro };
  accentStripe(slide, paleta, "acento2");
  slide.addText("🤯  "+data.titulo.toUpperCase(), {
    x:0.5, y:0.2, w:9, h:0.72,
    fontSize:26, bold:true, color:paleta.texto_claro, fontFace:"Arial Black", margin:0
  });
  slide.addText(data.subtitulo || "Cosas que no te esperabas", {
    x:0.5, y:0.9, w:9, h:0.4,
    fontSize:13, color:paleta.acento2, italic:true, margin:0
  });

  const items = data.contenido?.bloques?.[0]?.items || [];
  items.slice(0, 4).forEach((dato, i) => {
    const col = i < 2 ? 0 : 1;
    const row = i % 2;
    const x = 0.3 + col * 4.88;
    const y = 1.48 + row * 2.05;
    const colors = [paleta.acento1, paleta.acento2, paleta.acento3, "6B21A8"];
    const parts = dato.split(":");
    slide.addShape("rect", {
      x, y, w:4.62, h:1.88,
      fill:{ color:colors[i], transparency:88 }, line:{ color:colors[i], pt:1.5 }
    });
    slide.addShape("rect", { x, y, w:4.62, h:0.06, fill:{ color:colors[i] }, line:{type:"none"} });
    slide.addText("#0"+(i+1), {
      x:x+0.15, y:y+0.1, w:4.3, h:0.28,
      fontSize:9, bold:true, color:paleta.texto_gris, charSpacing:2, margin:0
    });
    slide.addText(parts[0]?.trim() || dato, {
      x:x+0.15, y:y+0.38, w:4.3, h:0.42,
      fontSize:13, bold:true, color:paleta.texto_claro, margin:0
    });
    slide.addText(parts[1]?.trim() || "", {
      x:x+0.15, y:y+0.82, w:4.3, h:0.95,
      fontSize:11, color:paleta.texto_gris, margin:0
    });
  });
}

function renderCierre(slide, data, paleta) {
  slide.background = { color: paleta.bg_oscuro };
  accentStripe(slide, paleta, "acento1");
  slide.addText("LO QUE APRENDISTE HOY", {
    x:0.5, y:0.2, w:9, h:0.72,
    fontSize:28, bold:true, color:paleta.texto_claro, fontFace:"Arial Black", margin:0
  });
  slide.addText(data.subtitulo || "Resumen de la jornada", {
    x:0.5, y:0.9, w:9, h:0.4,
    fontSize:13, color:paleta.acento1, italic:true, margin:0
  });

  const logros = data.contenido?.bloques?.[0]?.items || [];
  logros.slice(0, 6).forEach((logro, i) => {
    slide.addShape("rect", {
      x:0.35, y:1.42+i*0.67, w:9.3, h:0.62,
      fill:{ color:paleta.bg_medio }, line:{ color:paleta.borde, pt:0.5 }
    });
    slide.addShape("oval", { x:0.45, y:1.48+i*0.67, w:0.46, h:0.46, fill:{ color:paleta.acento1 }, line:{type:"none"} });
    slide.addText(String(i+1).padStart(2,"0"), {
      x:0.45, y:1.48+i*0.67, w:0.46, h:0.46,
      fontSize:11, bold:true, color:paleta.texto_claro, align:"center", valign:"middle", margin:0
    });
    slide.addText("✅  "+logro, {
      x:1.05, y:1.48+i*0.67, w:8.5, h:0.46,
      fontSize:12.5, color:paleta.texto_claro, valign:"middle", margin:0
    });
  });

  if (data.pregunta_reflexion) {
    slide.addShape("rect", {
      x:0.35, y:5.22, w:9.3, h:0.3,
      fill:{ color:paleta.acento1, transparency:88 }, line:{ color:paleta.acento1, pt:0.5 }
    });
    slide.addText("⭐  "+data.pregunta_reflexion, {
      x:0.48, y:5.22, w:9.1, h:0.3,
      fontSize:10.5, color:paleta.texto_claro, valign:"middle", bold:true, margin:0
    });
  }
}

function renderTarea(slide, data, paleta, tarea) {
  slide.background = { color: paleta.bg_claro };
  slide.addShape("rect", { x:0, y:0, w:10, h:1.08, fill:{ color:paleta.acento2 }, line:{type:"none"} });
  slide.addText("📚  TAREA PARA LA PRÓXIMA JORNADA", {
    x:0.4, y:0, w:9.2, h:1.08,
    fontSize:24, bold:true, color:paleta.texto_dark, fontFace:"Arial Black", valign:"middle", margin:0
  });

  const actividades = tarea?.actividades || data.contenido?.bloques?.[0]?.items || [];
  slide.addShape("rect", { x:0.3, y:1.18, w:6.0, h:4.2, fill:{ color:"FFFFFF" }, line:{ color:paleta.borde, pt:1.5 }, shadow:ms() });
  slide.addShape("rect", { x:0.3, y:1.18, w:6.0, h:0.52, fill:{ color:paleta.acento2 }, line:{type:"none"} });
  slide.addText("✏️  ACTIVIDADES", { x:0.3, y:1.18, w:6.0, h:0.52, fontSize:14, bold:true, color:paleta.texto_dark, align:"center", valign:"middle", margin:0 });

  actividades.slice(0, 4).forEach((t, i) => {
    slide.addShape("oval", { x:0.48, y:1.85+i*0.88, w:0.42, h:0.42, fill:{ color:paleta.acento2 }, line:{type:"none"} });
    slide.addText(String(i+1), { x:0.48, y:1.85+i*0.88, w:0.42, h:0.42, fontSize:13, bold:true, color:paleta.texto_dark, align:"center", valign:"middle", margin:0 });
    slide.addText(t, { x:1.0, y:1.85+i*0.88, w:5.12, h:0.78, fontSize:12, color:paleta.texto_dark, valign:"middle", margin:0 });
  });

  slide.addShape("rect", { x:6.45, y:1.18, w:3.25, h:4.2, fill:{ color:paleta.bg_oscuro }, line:{ color:paleta.acento1, pt:1.5 }, shadow:ms() });
  slide.addShape("rect", { x:6.45, y:1.18, w:3.25, h:0.52, fill:{ color:paleta.acento1 }, line:{type:"none"} });
  slide.addText("📅 PRÓXIMA JORNADA", { x:6.45, y:1.18, w:3.25, h:0.52, fontSize:12, bold:true, color:paleta.texto_claro, align:"center", valign:"middle", margin:0 });
  slide.addText(data.pregunta_reflexion || "¡Nos vemos la próxima sesión!", {
    x:6.55, y:1.82, w:3.05, h:3.4,
    fontSize:14, color:paleta.texto_claro, align:"center", valign:"middle", margin:0
  });
}

// ═══════════════════════════════════════════════════════════════════
// FUNCIÓN PRINCIPAL DE EXPORTACIÓN
// ═══════════════════════════════════════════════════════════════════

async function buildPptx(jsonData, estilo = "DARK_TECH") {
  const paleta = PALETAS[estilo] || PALETAS.DARK_TECH;
  const pres = new pptxgen();
  pres.layout = "LAYOUT_16x9";
  pres.title = jsonData.titulo_presentacion || "Presentación";
  pres.author = jsonData.autor || "SlideGen AI";

  for (const slideData of jsonData.slides) {
    const slide = pres.addSlide();
    const dark = ["portada","teoria","datos_curiosos","cierre","receso"].includes(slideData.tipo);

    switch (slideData.tipo) {
      case "portada":
        renderPortada(slide, jsonData, paleta);
        break;
      case "agenda":
        renderAgenda(slide, slideData, paleta);
        break;
      case "teoria":
        renderTeoria(slide, slideData, paleta, true);
        break;
      case "taller":
      case "actividad":
        renderTaller(slide, slideData, paleta);
        break;
      case "evaluacion":
        renderEvaluacion(slide, slideData, paleta, jsonData.evaluacion);
        break;
      case "receso":
        renderReceso(slide, slideData, paleta);
        break;
      case "datos_curiosos":
        renderDatosCuriosos(slide, slideData, paleta);
        break;
      case "cierre":
        renderCierre(slide, slideData, paleta);
        break;
      case "tarea":
        renderTarea(slide, slideData, paleta, jsonData.tarea);
        break;
      default:
        renderTeoria(slide, slideData, paleta, false);
    }
  }

  const buffer = await pres.write({ outputType: "nodebuffer" });
  return buffer;
}

module.exports = { buildPptx, PALETAS };
