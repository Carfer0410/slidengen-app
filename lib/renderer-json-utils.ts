import type { GenerationRequestPayload } from "@/lib/presentation-types";

export type RendererBlock = {
  tipo?: string;
  titulo_bloque?: string | null;
  items?: string[];
  nota_docente?: string | null;
};

export type RendererSlide = {
  numero?: number;
  tipo?: string;
  titulo?: string;
  subtitulo?: string;
  mensaje_principal?: string;
  contenido?: {
    bloques?: RendererBlock[];
  };
  analogia?: string | null;
  pregunta_reflexion?: string | null;
  tiempo_sugerido_min?: number;
  color_tema?: string;
};

export type RendererJson = {
  titulo_presentacion: string;
  subtitulo?: string;
  autor?: string;
  tema_general?: string;
  duracion?: string;
  evaluacion?: {
    tipo?: string;
    instrucciones?: string;
    rubrica?: Array<{ criterio: string; puntos: number }>;
    puntos_totales?: number;
  };
  tarea?: {
    descripcion?: string;
    actividades?: string[];
  };
  slides: RendererSlide[];
};

function cleanText(value: unknown, fallback = "") {
  if (typeof value !== "string") {
    return fallback;
  }

  return value.replace(/\s+/g, " ").trim() || fallback;
}

function truncateChars(value: string, maxChars: number) {
  if (value.length <= maxChars) {
    return value;
  }

  const truncated = value.slice(0, maxChars).trim();
  const lastSpace = truncated.lastIndexOf(" ");

  if (lastSpace > Math.max(10, Math.floor(maxChars * 0.6))) {
    return truncated.slice(0, lastSpace).trim();
  }

  return truncated;
}

function completeSentence(value: string) {
  const cleaned = cleanText(value);

  if (!cleaned) {
    return "";
  }

  return /[.!?)]$/.test(cleaned) ? cleaned : `${cleaned}.`;
}

function cleanTruncatedEnding(value: string) {
  return value
    .replace(/[\s,:;(/-]+$/g, "")
    .replace(/\(\s*$/g, "")
    .trim();
}

function trimWords(value: string, maxWords: number) {
  return value.split(/\s+/).slice(0, maxWords).join(" ").trim();
}

function compactLine(value: string, maxChars: number) {
  const cleaned = cleanText(value);

  if (cleaned.length <= maxChars) {
    return cleaned;
  }

  const sentenceMatch = cleaned
    .slice(0, maxChars + 1)
    .match(/^(.{24,}?[.!?])(?:\s|$)/);

  if (sentenceMatch?.[1]) {
    return cleanTruncatedEnding(sentenceMatch[1]);
  }

  const colonIndex = cleaned.indexOf(":");

  if (colonIndex > 8 && colonIndex < maxChars - 16) {
    return completeSentence(`${cleaned.slice(0, colonIndex)}: idea clave`);
  }

  return completeSentence(cleanTruncatedEnding(truncateChars(cleaned, maxChars - 1)));
}

function compactItems(
  items: string[] | undefined,
  maxItems: number,
  maxChars: number,
) {
  return (items ?? [])
    .map((item) => compactLine(item, maxChars))
    .filter(Boolean)
    .slice(0, maxItems);
}

function isPlaceholderItem(value: string) {
  const normalized = cleanText(value).toLowerCase();

  return (
    normalized === "fundamento principal" ||
    normalized === "ejemplo práctico" ||
    normalized === "ejemplo practico" ||
    normalized === "aplicación en contexto real" ||
    normalized === "aplicacion en contexto real" ||
    normalized === "idea principal" ||
    normalized === "idea central" ||
    normalized === "ejemplo aplicado" ||
    normalized === "uso en contexto real"
  );
}

function collectLearningItems(slides: RendererSlide[], topic: string) {
  const collected = slides
    .filter((slide) => !["portada", "agenda", "receso", "tarea"].includes(cleanText(slide.tipo)))
    .flatMap((slide) =>
      slide.contenido?.bloques?.flatMap((block) => block.items ?? []) ?? [],
    )
    .map((item) => compactLine(item, 72))
    .filter((item) => item && !isPlaceholderItem(item))
    .slice(0, 12);

  if (collected.length > 0) {
    return collected;
  }

  return [
    `Conceptos clave sobre ${compactLine(topic, 40)}`,
    "Aplicaciones prácticas del tema",
    "Buenas decisiones para usarlo en contexto real",
  ];
}

function normalizeColorTheme(value: unknown) {
  switch (cleanText(value, "azul")) {
    case "azul":
    case "verde":
    case "naranja":
    case "rojo":
    case "purpura":
    case "amarillo":
    case "gris_oscuro":
      return cleanText(value, "azul");
    default:
      return "azul";
  }
}

function normalizeSlideColorTheme(slideType: string, value: unknown) {
  const normalized = normalizeColorTheme(value);

  if (slideType === "teoria" && (normalized === "azul" || normalized === "gris_oscuro")) {
    return "naranja";
  }

  return normalized;
}

function buildDeckTitle(rawValue: unknown, topic: string) {
  const source = cleanText(rawValue, topic);
  const normalized = source.toLowerCase();

  if (normalized.includes("python")) {
    return "Python desde cero";
  }

  if (normalized.includes("redes")) {
    return "Redes de computadora";
  }

  if (normalized.includes("sistema inform")) {
    return "Sistema informatico";
  }

  if (normalized.includes("programaci")) {
    return "Programacion basica";
  }

  return compactLine(source, 24) || compactLine(topic, 24) || "Presentacion";
}

function buildDeckSubtitle(rawValue: unknown, fallback: string) {
  return compactLine(cleanText(rawValue, fallback), 46);
}

function compactBlock(block: RendererBlock, slideType: string): RendererBlock | null {
  const tipo = cleanText(block.tipo, "lista");
  const tituloBloque = compactLine(cleanText(block.titulo_bloque), 36) || null;
  const notaDocente = compactLine(cleanText(block.nota_docente), 140) || null;

  if (slideType === "agenda") {
    const items = compactItems(block.items, 6, 72);
    return items.length
      ? {
          tipo: "lista",
          titulo_bloque: tituloBloque,
          items,
          nota_docente: null,
        }
      : null;
  }

  if (slideType === "teoria") {
    if (tipo === "definicion") {
      const items = compactItems(block.items, 2, 88);
      return items.length
        ? {
            tipo: "definicion",
            titulo_bloque: tituloBloque,
            items,
            nota_docente: null,
          }
        : null;
    }

    if (tipo === "comparacion") {
      const items = compactItems(block.items, 3, 54);
      return items.length
        ? {
            tipo: "lista",
            titulo_bloque: tituloBloque,
            items,
            nota_docente: null,
          }
        : null;
    }

    if (tipo === "estadistica") {
      const items = compactItems(block.items, 3, 54);
      return items.length
        ? {
          tipo: "lista",
          titulo_bloque: tituloBloque,
          items,
          nota_docente: notaDocente,
        }
      : null;
    }

    const items = compactItems(block.items, 3, 58);
    return items.length
      ? {
          tipo: "lista",
          titulo_bloque: tituloBloque,
          items,
          nota_docente: notaDocente,
        }
      : null;
  }

  if (slideType === "actividad" || slideType === "taller") {
    const items = compactItems(block.items, tipo === "pasos" ? 4 : 3, 54);
    return items.length
      ? {
          tipo: tipo === "pasos" ? "pasos" : "lista",
          titulo_bloque: tituloBloque,
          items,
          nota_docente: notaDocente,
        }
      : null;
  }

  if (slideType === "evaluacion" || slideType === "tarea" || slideType === "cierre") {
    const items = compactItems(block.items, 4, 52);
    return items.length
      ? {
          tipo: tipo === "pasos" ? "pasos" : "lista",
          titulo_bloque: tituloBloque,
          items,
          nota_docente: null,
        }
      : null;
  }

  if (slideType === "datos_curiosos") {
    const items = compactItems(block.items, 4, 46);
    return items.length
      ? {
          tipo: "lista",
          titulo_bloque: tituloBloque,
          items,
          nota_docente: notaDocente,
        }
      : null;
  }

  const items = compactItems(block.items, 4, 58);
  return items.length
    ? {
        tipo: tipo || "lista",
        titulo_bloque: tituloBloque,
        items,
        nota_docente: notaDocente,
      }
    : null;
}

function compactSlideForRenderer(slide: RendererSlide, topic: string): RendererSlide {
  const tipo = cleanText(slide.tipo, "teoria");
  const compactedBlocks =
    slide.contenido?.bloques
      ?.map((block) => compactBlock(block, tipo))
      .filter((block): block is RendererBlock => Boolean(block)) ?? [];

  let blocks = compactedBlocks;

  if (tipo === "teoria") {
    const definitionBlock = compactedBlocks.find((block) => block.tipo === "definicion");
    const supportBlock =
      compactedBlocks.find((block) => block.tipo === "comparacion") ??
      compactedBlocks.find((block) => block.tipo === "estadistica") ??
      compactedBlocks.find((block) => block.tipo === "lista");

    blocks = [definitionBlock, supportBlock].filter(
      (block): block is RendererBlock => Boolean(block),
    );

    if (blocks.length === 0) {
      blocks = [
        {
          tipo: "lista",
          titulo_bloque: "Puntos clave",
          items: ["Idea principal", "Ejemplo aplicado", "Uso en contexto real"],
          nota_docente: null,
        },
      ];
    }
  }

  if ((tipo === "actividad" || tipo === "taller") && blocks.length === 0) {
    blocks = [
      {
        tipo: "pasos",
        titulo_bloque: "Instrucciones",
        items: [
          "Identifica el concepto central",
          "Desarrolla el ejercicio en equipo",
          "Comparte tu resultado final",
        ],
        nota_docente: null,
      },
    ];
  }

  return {
    ...slide,
    tipo,
    titulo: compactLine(cleanText(slide.titulo, topic), tipo === "portada" ? 34 : 42),
    subtitulo: compactLine(cleanText(slide.subtitulo), 52),
    mensaje_principal: compactLine(cleanText(slide.mensaje_principal), 140),
    analogia:
      tipo === "teoria" || tipo === "cierre"
        ? compactLine(cleanText(slide.analogia), 120) || null
        : null,
    pregunta_reflexion:
      tipo === "cierre" || tipo === "tarea"
        ? compactLine(cleanText(slide.pregunta_reflexion), 120) || null
        : null,
    tiempo_sugerido_min:
      typeof slide.tiempo_sugerido_min === "number"
        ? Math.max(5, Math.min(30, Math.round(slide.tiempo_sugerido_min)))
        : defaultDuration(tipo),
    color_tema: normalizeSlideColorTheme(tipo, slide.color_tema),
    contenido: {
      bloques: blocks,
    },
  };
}

function inferAudienceLabel(audience: GenerationRequestPayload["audience"]) {
  switch (audience) {
    case "basic":
      return "Básico";
    case "advanced":
      return "Avanzado";
    default:
      return "Intermedio";
  }
}

function defaultDuration(tipo: string) {
  switch (tipo) {
    case "portada":
      return 10;
    case "agenda":
      return 10;
    case "actividad":
    case "taller":
      return 25;
    case "evaluacion":
      return 25;
    case "receso":
      return 20;
    case "cierre":
      return 10;
    case "tarea":
      return 10;
    case "datos_curiosos":
      return 10;
    default:
      return 15;
  }
}

function collectItems(slide: RendererSlide) {
  const items =
    slide.contenido?.bloques
      ?.flatMap((block) => block.items ?? [])
      .map((item) => cleanText(item))
      .filter(Boolean) ?? [];

  return items.slice(0, 5);
}

function buildAgendaSlide(slides: RendererSlide[], subtitle: string) {
  const theoryTitle =
    slides.find((slide) => slide.tipo === "teoria")?.titulo ?? "Conceptos base";
  const workshopTitle =
    slides.find((slide) => ["actividad", "taller"].includes(cleanText(slide.tipo)))?.titulo ??
    "Practica guiada";
  const evaluationTitle =
    slides.find((slide) => slide.tipo === "evaluacion")?.titulo ?? "Evaluacion";

  const items = [
    "08:00-08:15 · INTRO · Apertura y objetivos",
    `08:15-09:00 · TEORIA · ${compactLine(theoryTitle, 32)}`,
    "09:00-09:45 · TEORIA · Ejemplos guiados",
    `09:45-10:30 · TALLER · ${compactLine(workshopTitle, 32)}`,
    "10:30-10:45 · RECESO · Pausa activa",
    "10:45-12:20 · ACTIVIDAD · Aplicacion practica",
    `12:20-13:00 · EVAL · ${compactLine(evaluationTitle, 32)} y cierre`,
  ];

  return {
    numero: 2,
    tipo: "agenda",
    titulo: "Agenda de la jornada",
    subtitulo: subtitle,
    mensaje_principal: "La sesión avanza en bloques claros de teoría, práctica y cierre.",
    contenido: {
      bloques: [
        {
          tipo: "lista",
          titulo_bloque: "Ruta del día",
          items,
          nota_docente: null,
        },
      ],
    },
    analogia: null,
    pregunta_reflexion: null,
    tiempo_sugerido_min: 10,
    color_tema: "azul",
  } satisfies RendererSlide;
}

function ensureBlockLimits(slide: RendererSlide) {
  const bloques =
    slide.contenido?.bloques?.map((block) => ({
      ...block,
      items: compactItems(block.items, 4, 58),
    })) ?? [];

  return {
    ...slide,
    contenido: {
      bloques,
    },
  };
}

function makeCuriositySlide(source: RendererSlide, index: number) {
  const items = collectItems(source);

  return {
    ...source,
    numero: index + 1,
    tipo: "datos_curiosos",
    titulo: trimWords(cleanText(source.titulo, "Datos curiosos"), 8),
    subtitulo: trimWords(
      cleanText(source.subtitulo, "Lo que no te esperabas"),
      12,
    ),
    contenido: {
      bloques: [
        {
          tipo: "lista",
          titulo_bloque: "Hallazgos",
          items: items.length
            ? items
                .slice(0, 4)
                .map((item, itemIndex) => `Dato ${itemIndex + 1}: ${compactLine(item, 38)}`)
            : ["Dato 1: Hallazgo relevante del tema"],
          nota_docente: null,
        },
      ],
    },
    tiempo_sugerido_min: 10,
  } satisfies RendererSlide;
}

function makeBreakSlide(index: number) {
  return {
    numero: index + 1,
    tipo: "receso",
    titulo: "Receso",
    subtitulo: "Pausa breve antes de continuar",
    mensaje_principal: "Tomamos una pausa para recuperar atención y retomar con energía.",
    contenido: {
      bloques: [
        {
          tipo: "lista",
          titulo_bloque: "Pausa",
          items: ["Respira, estira y regresa con enfoque."],
          nota_docente: null,
        },
      ],
    },
    analogia: null,
    pregunta_reflexion: null,
    tiempo_sugerido_min: 20,
    color_tema: "gris_oscuro",
  } satisfies RendererSlide;
}

function makeSummarySlide(index: number, topic: string, learningItems: string[]) {
  return {
    numero: index + 1,
    tipo: "cierre",
    titulo: "Lo que aprendiste hoy",
    subtitulo: "Resumen claro de la jornada",
    mensaje_principal: `La sesión dejó aprendizajes aplicables sobre ${compactLine(topic, 42)}.`,
    contenido: {
      bloques: [
        {
          tipo: "lista",
          titulo_bloque: "Aprendizajes clave",
          items: learningItems.slice(0, 4).map((item) => compactLine(item, 48)),
          nota_docente: null,
        },
      ],
    },
    analogia: null,
    pregunta_reflexion: "¿Qué idea te llevas hoy para aplicar de inmediato?",
    tiempo_sugerido_min: 10,
    color_tema: "azul",
  } satisfies RendererSlide;
}

function makeDedicatedTaskSlide(index: number, topic: string, learningItems: string[]) {
  const focus = compactLine(topic, 36).toLowerCase();

  return {
    numero: index + 1,
    tipo: "tarea",
    titulo: "Tarea para la próxima jornada",
    subtitulo: compactLine(`Continuidad sobre ${focus}`, 52),
    mensaje_principal: `La tarea refuerza los conceptos más importantes sobre ${focus}.`,
    contenido: {
      bloques: [
        {
          tipo: "pasos",
          titulo_bloque: "Actividades",
          items: [
            `Resume con tus palabras 3 ideas clave sobre ${focus}.`,
            `Busca un ejemplo real donde se aplique ${focus}.`,
            `Lleva una duda o caso para discutir en la siguiente jornada.`,
            learningItems[0]
              ? `Relaciona el tema con: ${compactLine(learningItems[0], 34)}.`
              : "Prepara una pregunta técnica sobre el tema.",
          ].slice(0, 4).map((item) => compactLine(item, 48)),
          nota_docente: null,
        },
      ],
    },
    analogia: null,
    pregunta_reflexion: `¿Qué te gustaría comprender mejor sobre ${focus}?`,
    tiempo_sugerido_min: 10,
    color_tema: "naranja",
  } satisfies RendererSlide;
}

function makeDedicatedEvaluationSlide(index: number, topic: string, learningItems: string[]) {
  const prompts = [
    `Explica ${compactLine(topic, 28)} con un ejemplo.`,
    learningItems[0]
      ? `Describe la importancia de: ${compactLine(learningItems[0], 32)}.`
      : "Describe una aplicación práctica del tema.",
    learningItems[1]
      ? `Relaciona el tema con: ${compactLine(learningItems[1], 32)}.`
      : "Compara dos elementos clave vistos en la jornada.",
    "Propón una solución usando lo aprendido hoy.",
  ];

  return {
    numero: index + 1,
    tipo: "evaluacion",
    titulo: "Evaluación de la jornada",
    subtitulo: "Aplicación y comprensión",
    mensaje_principal: "La evaluación comprueba comprensión, análisis y aplicación.",
    contenido: {
      bloques: [
        {
          tipo: "pasos",
          titulo_bloque: "Instrucciones",
          items: prompts,
          nota_docente: null,
        },
      ],
    },
    analogia: null,
    pregunta_reflexion: null,
    tiempo_sugerido_min: 25,
    color_tema: "verde",
  } satisfies RendererSlide;
}

function ensureSpecialSlides(
  slides: RendererSlide[],
  topic: string,
  subtitle: string,
) {
  const learningItems = collectLearningItems(slides, topic);
  const next = slides.map((slide, index) => ({
    ...slide,
    numero: index + 1,
    titulo: compactLine(
      trimWords(cleanText(slide.titulo, `Slide ${index + 1}`), 8),
      42,
    ),
    subtitulo: compactLine(trimWords(cleanText(slide.subtitulo, ""), 12), 52),
    tiempo_sugerido_min:
      typeof slide.tiempo_sugerido_min === "number"
        ? slide.tiempo_sugerido_min
        : defaultDuration(slide.tipo || "teoria"),
  }));

  next[0] = {
    ...next[0],
    numero: 1,
    tipo: "portada",
    titulo: compactLine(cleanText(next[0]?.titulo, topic), 24),
    subtitulo: compactLine(cleanText(next[0]?.subtitulo, subtitle), 46),
    tiempo_sugerido_min: defaultDuration("portada"),
  };

  if (next.length > 1) {
    next[1] = buildAgendaSlide(next, subtitle);
  }

  if (next.length > 15 && !next.some((slide) => slide.tipo === "receso")) {
    const breakIndex = Math.floor(next.length / 2);
    next[breakIndex] = makeBreakSlide(breakIndex);
  }

  const requiredCuriosities = Math.max(1, Math.floor(next.length / 10));
  const currentCuriosities = next.filter(
    (slide) => slide.tipo === "datos_curiosos",
  ).length;

  for (
    let created = currentCuriosities;
    created < requiredCuriosities;
    created += 1
  ) {
    const targetIndex = Math.min(next.length - 4, 7 + created * 10);
    if (targetIndex > 1 && next[targetIndex]) {
      next[targetIndex] = makeCuriositySlide(next[targetIndex], targetIndex);
    }
  }

  if (next.length >= 3) {
    next[next.length - 2] = makeSummarySlide(
      next.length - 2,
      topic,
      learningItems,
    );
    next[next.length - 1] = makeDedicatedTaskSlide(
      next.length - 1,
      topic,
      learningItems,
    );
  }

  if (next.length >= 4) {
    const evaluationIndex = next.length - 3;
    next[evaluationIndex] = makeDedicatedEvaluationSlide(
      evaluationIndex,
      topic,
      learningItems,
    );
  }

  return next
    .map((slide) => compactSlideForRenderer(ensureBlockLimits(slide), topic))
    .map((slide, index) => ({
      ...slide,
      numero: index + 1,
    }));
}

function buildEvaluation(slides: RendererSlide[]) {
  const source =
    slides.find((slide) => slide.tipo === "evaluacion") ?? slides[slides.length - 3];
  const items = collectItems(source);

  return {
    tipo: "practica",
    instrucciones: items.join(". ") || "Aplica los conceptos principales vistos en la jornada.",
    rubrica: (items.length ? items : ["Comprensión", "Aplicación", "Claridad", "Síntesis"])
      .slice(0, 4)
      .map((criterio) => ({
        criterio,
        puntos: 25,
      })),
    puntos_totales: 100,
  };
}

function buildTask(slides: RendererSlide[]) {
  const source =
    slides.find((slide) => slide.tipo === "tarea") ?? slides[slides.length - 1];
  const items = collectItems(source);

  return {
    descripcion:
      cleanText(source.mensaje_principal) ||
      "Actividades de continuidad para la siguiente jornada.",
    actividades:
      items.length > 0
        ? items.slice(0, 4)
        : [
            "Repasar ideas clave",
            "Traer un ejemplo real",
            "Escribir una duda para resolver",
          ],
  };
}

export function looksLikeRendererJson(value: unknown): value is RendererJson {
  if (!value || typeof value !== "object") {
    return false;
  }

  const data = value as Record<string, unknown>;
  return (
    typeof data.titulo_presentacion === "string" &&
    Array.isArray(data.slides)
  );
}

export function enhanceRendererJson(
  rawValue: unknown,
  payload: Pick<GenerationRequestPayload, "topic" | "slideCount" | "purpose" | "audience">,
): RendererJson {
  const raw =
    rawValue && typeof rawValue === "object"
      ? (rawValue as Record<string, unknown>)
      : {};

  const baseSlides = Array.isArray(raw.slides)
    ? (raw.slides as RendererSlide[]).slice(0, Math.max(2, payload.slideCount))
    : [];

  while (baseSlides.length < Math.max(2, payload.slideCount)) {
    baseSlides.push({
      tipo: "teoria",
      titulo: `Concepto ${baseSlides.length + 1}`,
      subtitulo: "",
      mensaje_principal: "Idea central del tema.",
      contenido: {
        bloques: [
          {
            tipo: "lista",
            titulo_bloque: "Puntos clave",
            items: [
              "Fundamento principal",
              "Ejemplo práctico",
              "Aplicación en contexto real",
            ],
            nota_docente: null,
          },
        ],
      },
      analogia: null,
      pregunta_reflexion: null,
      tiempo_sugerido_min: 15,
      color_tema: "azul",
    });
  }

  const subtitle = cleanText(
    raw.subtitulo,
    `${inferAudienceLabel(payload.audience)} · ${payload.purpose}`,
  );
  const enhancedSlides = ensureSpecialSlides(baseSlides, payload.topic, subtitle);

  return {
    titulo_presentacion: buildDeckTitle(
      raw.titulo_presentacion ?? enhancedSlides[0]?.titulo ?? raw.tema_general,
      payload.topic,
    ),
    subtitulo: buildDeckSubtitle(
      raw.subtitulo ?? enhancedSlides[0]?.subtitulo,
      subtitle,
    ),
    autor: cleanText(raw.autor, "Claude"),
    tema_general: cleanText(raw.tema_general, payload.topic),
    duracion: buildDeckSubtitle(
      raw.duracion,
      payload.purpose || "Jornada académica",
    ),
    evaluacion: buildEvaluation(enhancedSlides),
    tarea: buildTask(enhancedSlides),
    slides: enhancedSlides.slice(0, payload.slideCount),
  };
}
