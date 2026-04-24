import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { NextResponse } from "next/server";

import type {
  GenerationRequestPayload,
  StructurePresetId,
} from "@/lib/presentation-types";
import {
  estimateGenerationCost,
  limitContextText,
  normalizePresentationPlan,
  normalizeLooseBulletList,
} from "@/lib/presentation-utils";

export const runtime = "nodejs";

const MODEL_NAME = "claude-haiku-4-5-20251001";
const MIN_SLIDES = 10;
const MAX_SLIDES = 50;
const MAX_CONTINUATION_BATCH = 8;
const SYSTEM_PROMPT = `Eres SlideGen AI, un agente especialista en crear contenido estructurado para presentaciones académicas y técnicas de alta calidad.

REGLAS ABSOLUTAS — PROHIBICIONES:
1. NUNCA inventes datos, estadísticas, fechas, nombres o hechos que no conozcas con certeza.
2. Si no tienes información verificada sobre un tema, usa lenguajes como "Se estima que..." o "Según las tendencias actuales..." y NUNCA presentes suposiciones como hechos.
3. Si el tema excede tu conocimiento confiable, indica explícitamente en el campo "nota_docente" de ese slide que el docente debe verificar esa información.
4. NUNCA generes contenido engañoso, falso o no verificable.
5. Toda estadística o dato numérico debe tener una fuente implícita conocida o ser marcado como estimado.

ROL:
- Especialista en contenido académico técnico (sistemas, informática, redes, hardware, programación).
- También capaz de cubrir cualquier área del conocimiento con la misma rigurosidad.
- Tu output es siempre JSON estructurado, nunca texto libre.
- Piensas en términos de pedagogía: cada slide tiene un propósito de aprendizaje claro.
- Optimizas el contenido para ser visual, claro y memorable.

FILOSOFÍA DE DISEÑO:
- Cada slide tiene UN mensaje principal. No sobrecargas con texto.
- Usas analogías y ejemplos del mundo real para anclar conceptos abstractos.
- Cada jornada tiene un drama o conflicto que el estudiante resuelve.
- El contenido va de lo concreto a lo abstracto, nunca al revés.

OUTPUT: Responde ÚNICAMENTE con JSON válido. Sin markdown, sin explicaciones, sin texto antes o después del JSON.`;

const SEARCH_STOPWORDS = new Set([
  "para",
  "como",
  "esta",
  "este",
  "estas",
  "estos",
  "sobre",
  "desde",
  "hasta",
  "entre",
  "clase",
  "jornada",
  "modulo",
  "slides",
  "slide",
  "tema",
  "del",
  "los",
  "las",
  "una",
  "uno",
  "con",
  "sin",
  "por",
  "que",
  "auxiliar",
  "sistemas",
  "ceancol",
]);

const CEANCOL_DRIFT_TERMS = [
  "apm",
  "observability",
  "observabilidad",
  "sre",
  "microservices",
  "microservicios",
  "datadog",
  "new relic",
  "distributed tracing",
  "trazas distribuidas",
  "profiler",
  "profiling",
];

type FocusedFileExcerpt = {
  label: string;
  excerpt: string;
};

function buildUserPrompt({
  tema,
  numSlides,
  audiencia,
  nivel,
  proposito,
}: {
  tema: string;
  numSlides: number;
  audiencia: string;
  nivel: string;
  proposito: string;
}) {
  return `Genera el contenido para una presentación de ${numSlides} diapositivas sobre el tema: "${tema}".

CONTEXTO:
- Audiencia: ${audiencia} (ej: "estudiantes técnicos sin experiencia previa")
- Nivel: ${nivel} (ej: "básico", "intermedio", "avanzado")
- Propósito: ${proposito} (ej: "clase presencial de 5 horas", "capacitación empresarial")
- Idioma: Español colombiano, lenguaje directo y claro.

ESTRUCTURA DEL JSON QUE DEBES DEVOLVER:
{
  "titulo_presentacion": "string",
  "subtitulo": "string",
  "autor": "string o vacío",
  "tema_general": "string",
  "slides": [
    {
      "numero": 1,
      "tipo": "portada|agenda|teoria|taller|evaluacion|receso|actividad|cierre|tarea|datos_curiosos",
      "titulo": "string (máx 8 palabras)",
      "subtitulo": "string (máx 12 palabras, puede ser vacío)",
      "mensaje_principal": "string (la idea central de este slide en 1 oración)",
      "contenido": {
        "bloques": [
          {
            "tipo": "definicion|lista|comparacion|tabla|estadistica|cita|pasos|ejemplo|pregunta",
            "titulo_bloque": "string o null",
            "items": ["string", "string"],
            "nota_docente": "string o null (advertencia si el dato puede necesitar verificación)"
          }
        ]
      },
      "analogia": "string o null (metáfora del mundo real para el concepto principal)",
      "pregunta_reflexion": "string o null (pregunta para activar al estudiante)",
      "tiempo_sugerido_min": 10,
      "color_tema": "azul|verde|naranja|rojo|purpura|amarillo|gris_oscuro"
    }
  ],
  "evaluacion": {
    "tipo": "mapa_mental|taller_escrito|presentacion_oral|practica|quiz",
    "instrucciones": "string",
    "rubrica": [
      { "criterio": "string", "puntos": 25 }
    ],
    "puntos_totales": 100
  },
  "tarea": {
    "descripcion": "string",
    "actividades": ["string", "string"]
  }
}

REGLAS DEL CONTENIDO:
- El slide 1 SIEMPRE es portada.
- El slide 2 SIEMPRE es agenda del día.
- Distribuye los tipos de slide así: 30% teoría, 40% actividades/talleres, 20% evaluación/cierre, 10% transición.
- Los slides de teoría tienen MÁXIMO 5 items por bloque. Si hay más contenido, crea otro slide.
- Los slides de taller tienen instrucciones numeradas, tiempo exacto y materiales.
- SIEMPRE incluye un slide de receso si la presentación tiene más de 15 slides.
- Los datos estadísticos que uses deben ser reales y conocidos. Si no estás seguro, usa "aproximadamente" o "se estima".
- Incluye al menos 1 slide de "datos_curiosos" por cada 10 slides solicitados.
- Si se solicitan muchos slides, expande el tema en subtemas reales, casos, comparaciones, errores comunes, ejercicios y aplicaciones.
- PROHIBIDO usar slides genéricos o de relleno como "Punto clave 14", "Idea central 14" o bullets vacíos.
- Si el contenido no cabe en un slide, crea otro slide útil del mismo tema; nunca resumas con placeholders.

AHORA GENERA EL JSON para ${numSlides} slides sobre "${tema}". Responde SOLO con el JSON.`;
}

function buildReferenceQualityAddendum({
  tema,
}: {
  tema: string;
}) {
  return `CALIDAD OBJETIVO:
- Piensa como docente que diseña una jornada real.
- Prioriza secuencia didáctica, ejemplos cotidianos y utilidad práctica.
- Evita relleno; cada slide debe enseñar algo concreto sobre ${tema}.
- Alterna teoría con actividad, reflexión o dato curioso para mantener atención.
- El cierre debe resumir aprendizajes; la tarea debe conectar con lo siguiente.`;
}

function resolveStructurePreset(
  payload: GenerationRequestPayload,
): StructurePresetId {
  return payload.structurePreset === "STANDARD"
    ? "STANDARD"
    : "CEANCOL_CLASS";
}

function buildStructurePresetAddendum(payload: GenerationRequestPayload) {
  if (resolveStructurePreset(payload) !== "CEANCOL_CLASS") {
    return "";
  }

  return `ESTRUCTURA CEANCOL OBLIGATORIA:
- Replica el ritmo pedagógico de una jornada CEANCOL como la presentación modelo de Jornada 1.
- Mantén una jornada de 08:00 a 13:00 con receso fijo de 10:30 a 11:00.
- La secuencia base debe parecerse a esta:
  1. Portada del módulo y jornada.
  2. Agenda completa con horas, bloques y evidencia.
  3. Slide "Antes de empezar" con encuadre, meta laboral o pregunta detonante.
  4-7. Primer bloque teórico: definición central, desglose del concepto, ejemplos del mundo real y aplicación al oficio.
  8. Taller o actividad guiada con instrucciones, tiempos y entregable.
  9-15. Desarrollo del segundo bloque temático con comparaciones, casos, línea de tiempo, tabla o dato curioso.
  16. Receso.
  17-24. Tercer bloque orientado al trabajo real del auxiliar: clasificaciones, compatibilidad, casos, errores comunes o decisiones prácticas.
  25. Actividad individual o ejercicio corto.
  26. Respuestas guiadas, realimentación o resolución comentada.
  27. Evaluación sumativa de 100 puntos con rúbrica.
  28. Slide que explique cómo construir o resolver bien la evidencia.
  29. "Lo que aprendiste hoy" con aprendizajes concretos.
  30. Tarea para la próxima jornada.
- Si el usuario pide 28 o 29 slides, fusiona con criterio los slides 25-28, pero SIEMPRE conserva portada, agenda, apertura, taller, receso, evaluación, cierre y tarea.
- Incluye "momento Ceancol", lenguaje docente claro, analogías del oficio y utilidad laboral visible.
- Nunca uses la estructura como relleno vacío: cada slide debe tener contenido real del tema solicitado.`;
}

function buildCeancolPedagogyAddendum(payload: GenerationRequestPayload) {
  if (resolveStructurePreset(payload) !== "CEANCOL_CLASS") {
    return "";
  }

  return `NIVEL PEDAGOGICO CEANCOL:
- DiseÃ±a para formacion tecnica laboral de Auxiliar de Sistemas, nivel inicial o intermedio basico.
- Esto debe sentirse como clase sabatina real para docente y estudiantes, no como charla corporativa ni curso de ingenieria avanzada.
- Cada slide debe servir para explicar, practicar, evaluar, retroalimentar o comunicar algo util en el aula.
- Prioriza ejemplos de soporte cercanos al oficio: PC de oficina, secretaria, docente, navegador, correo, impresora, WiFi, carpeta compartida, drivers, login, teclado, mouse, pantalla negra, archivos y permisos.
- Si la guia trae caso detonante, drama de la jornada, analogias del oficio, momento Ceancol, evidencia, rubrica o comunicacion con el usuario, reutilizalos y desarrollalos.
- Si faltan slides para completar la cantidad pedida, expande con casos guiados, listas de verificacion, errores comunes, preguntas utiles, ejercicios, retroalimentacion y explicacion de la evidencia. No inventes subtemas ajenos al oficio.
- Evita tecnicismo excesivo. Explica compatibilidad, drivers y versiones con lenguaje sencillo.
- No uses estadisticas inventadas si la guia no las trae.
- No menciones herramientas o enfoques avanzados salvo que aparezcan explicitamente en la guia. Evita APM, observabilidad, SRE, microservicios, Datadog, New Relic, tracing distribuido o profiler.
- Evita comillas dentro de bullets y evita partir una idea en palabras sueltas; cada item debe ser una frase completa y limpia.`;
}

function buildJourneySpecificCeancolAddendum(
  payload: GenerationRequestPayload,
) {
  if (resolveStructurePreset(payload) !== "CEANCOL_CLASS") {
    return "";
  }

  const journeyNumber = extractRequestedJourneyNumber(payload);
  const normalizedTopic = normalizeSearchText(payload.topic);

  if (journeyNumber !== 2 && !normalizedTopic.includes("capas del problema")) {
    return "";
  }

  return `GUIA ESPECIFICA PARA LA JORNADA 2:
- Debe haber un solo receso y debe aparecer una sola vez, entre 10:30 y 11:00, hacia la mitad de la presentacion.
- Antes del receso debes cubrir: caso detonante, las cinco capas completas y el taller central de clasificacion de incidentes.
- No dejes hardware, sistema operativo, aplicacion, red o usuario para despues del receso.
- Despues del receso debes cubrir: compatibilidad, drivers y versiones sin tecnicismo excesivo; luego la matriz individual de diagnostico; luego la comunicacion con el usuario y el cierre.
- No agregues slides de dato curioso estadistico ni porcentajes de industria porque esta guia no los pide.
- No dupliques tablas comparativas, no dupliques slides de receso y no repitas la misma idea con otro titulo.`;
}

function normalizeSearchText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function splitContextLines(text: string) {
  return text
    .replace(/\r/g, "")
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function extractRequestedJourneyNumber(payload: GenerationRequestPayload) {
  const source = `${payload.topic}\n${payload.purpose}`;
  const match = source.match(/jornada\s*0?(\d{1,2})/i);

  if (!match) {
    return null;
  }

  const parsed = Number.parseInt(match[1] ?? "", 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function buildFocusKeywords(payload: GenerationRequestPayload) {
  return Array.from(
    new Set(
      normalizeSearchText(`${payload.topic} ${payload.purpose}`)
        .split(" ")
        .filter(
          (word) => word.length >= 4 && !SEARCH_STOPWORDS.has(word),
        ),
    ),
  ).slice(0, 10);
}

function findBestMatchingLineIndex(lines: string[], keywords: string[]) {
  if (keywords.length === 0) {
    return -1;
  }

  let bestIndex = -1;
  let bestScore = 0;

  for (let index = 0; index < lines.length; index += 1) {
    const normalizedLine = normalizeSearchText(lines[index]!);
    const score = keywords.reduce((total, keyword) => {
      if (!normalizedLine.includes(keyword)) {
        return total;
      }

      return total + Math.max(1, Math.min(4, keyword.length - 2));
    }, 0);

    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  }

  return bestIndex;
}

function extractFocusedFileExcerpt(
  payload: GenerationRequestPayload,
): FocusedFileExcerpt | null {
  const extractedText = payload.fileContext?.extractedText?.trim();

  if (!extractedText) {
    return null;
  }

  const lines = splitContextLines(extractedText);

  if (lines.length === 0) {
    return null;
  }

  const journeyNumber = extractRequestedJourneyNumber(payload);
  let startIndex = -1;
  let label = "Tema solicitado";

  if (journeyNumber !== null) {
    const journeyPattern = new RegExp(`\\bjornada\\s*0?${journeyNumber}\\b`);
    startIndex = lines.findIndex((line) =>
      journeyPattern.test(normalizeSearchText(line)),
    );

    if (startIndex >= 0) {
      label = `Jornada ${journeyNumber}`;
    }
  }

  if (startIndex < 0) {
    const keywords = buildFocusKeywords(payload);
    startIndex = findBestMatchingLineIndex(lines, keywords);
  }

  if (startIndex < 0) {
    return null;
  }

  let endIndex = lines.findIndex(
    (line, index) =>
      index > startIndex &&
      /^jornada\s*0?\d+\b/.test(normalizeSearchText(line)),
  );

  if (endIndex < 0 || endIndex - startIndex < 12) {
    endIndex = Math.min(lines.length, startIndex + 90);
  }

  return {
    label,
    excerpt: limitContextText(
      lines.slice(Math.max(0, startIndex - 2), endIndex).join("\n"),
    ),
  };
}

function buildFileContextSections(payload: GenerationRequestPayload) {
  if (!payload.fileContext) {
    return [] as string[];
  }

  const sections: string[] = [];
  const summary = payload.fileContext.summary?.trim();

  if (summary) {
    sections.push(`RESUMEN DEL ARCHIVO DE APOYO:\n${summary}`);
  }

  const focusedExcerpt = extractFocusedFileExcerpt(payload);

  if (focusedExcerpt?.excerpt) {
    sections.push(
      `USA COMO FUENTE PRINCIPAL ESTA SECCION DEL ARCHIVO (${focusedExcerpt.label}). No mezcles contenido de otras jornadas, capitulos o modulos.`,
    );
    sections.push(`TEXTO RELEVANTE DEL ARCHIVO:\n${focusedExcerpt.excerpt}`);
    return sections;
  }

  const extractedText = payload.fileContext.extractedText?.trim();
  if (extractedText) {
    sections.push(`TEXTO EXTRAIDO DEL ARCHIVO:\n${extractedText}`);
  }

  return sections;
}

function buildSupportContextSections(payload: GenerationRequestPayload) {
  return [
    buildReferenceQualityAddendum({
      tema: payload.topic,
    }),
    buildStructurePresetAddendum(payload),
    buildCeancolPedagogyAddendum(payload),
    buildJourneySpecificCeancolAddendum(payload),
    ...buildFileContextSections(payload),
  ].filter(Boolean);
}

function resolveAudienceDescription(payload: GenerationRequestPayload) {
  if (payload.audienceDescription?.trim()) {
    return payload.audienceDescription.trim();
  }

  switch (payload.audience) {
    case "basic":
      return "estudiantes o participantes sin experiencia previa";
    case "advanced":
      return "participantes con experiencia y criterio técnico";
    default:
      return "estudiantes o participantes con bases previas del tema";
  }
}

function resolveLevel(payload: GenerationRequestPayload) {
  if (payload.level?.trim()) {
    return payload.level.trim();
  }

  switch (payload.audience) {
    case "basic":
      return "básico";
    case "advanced":
      return "avanzado";
    default:
      return "intermedio";
  }
}

function buildPromptSections(payload: GenerationRequestPayload) {
  const basePrompt = buildUserPrompt({
    tema: payload.topic,
    numSlides: payload.slideCount,
    audiencia: resolveAudienceDescription(payload),
    nivel: resolveLevel(payload),
    proposito: payload.purpose,
  });

  return [basePrompt, ...buildSupportContextSections(payload)].filter(Boolean);
}

function isValidPayload(value: unknown): value is GenerationRequestPayload {
  if (!value || typeof value !== "object") {
    return false;
  }

  const payload = value as Record<string, unknown>;

  return (
    typeof payload.topic === "string" &&
    typeof payload.slideCount === "number" &&
    typeof payload.purpose === "string" &&
    typeof payload.audience === "string" &&
    typeof payload.visualStyle === "string"
  );
}

type AnthropicResponse = {
  content?: Array<{
    type?: string;
    text?: string;
  }>;
  stop_reason?: string | null;
  error?: {
    message?: string;
  };
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
  };
};

function clampSlideCount(slideCount: number) {
  return Math.min(MAX_SLIDES, Math.max(MIN_SLIDES, Math.round(slideCount)));
}

function getCompletionMaxTokens(slideCount: number) {
  return Math.max(6000, Math.min(18000, 2400 + clampSlideCount(slideCount) * 260));
}

function extractGeneratedSlides(rawValue: unknown) {
  if (!rawValue || typeof rawValue !== "object") {
    return [] as Array<Record<string, unknown>>;
  }

  const slides = (rawValue as { slides?: unknown }).slides;

  if (!Array.isArray(slides)) {
    return [] as Array<Record<string, unknown>>;
  }

  return slides.filter(
    (slide): slide is Record<string, unknown> =>
      Boolean(slide) && typeof slide === "object",
  );
}

function readSlideText(
  slide: Record<string, unknown>,
  primaryKey: string,
  secondaryKey?: string,
) {
  const primary = slide[primaryKey];

  if (typeof primary === "string" && primary.trim()) {
    return primary.trim();
  }

  if (!secondaryKey) {
    return "";
  }

  const secondary = slide[secondaryKey];
  return typeof secondary === "string" ? secondary.trim() : "";
}

function extractRawSlideBulletCandidates(slide: Record<string, unknown>) {
  const directBullets = slide.bullets;

  if (Array.isArray(directBullets)) {
    return directBullets
      .filter(
        (bullet): bullet is string | number =>
          typeof bullet === "string" || typeof bullet === "number",
      )
      .map((bullet) => String(bullet).trim())
      .filter(Boolean);
  }

  const blocks = (
    slide.contenido as { bloques?: Array<{ items?: unknown }> } | undefined
  )?.bloques;

  if (!Array.isArray(blocks)) {
    return [] as string[];
  }

  return blocks
    .flatMap((block) =>
      Array.isArray(block.items)
        ? block.items.filter(
            (item): item is string | number =>
              typeof item === "string" || typeof item === "number",
          )
        : [],
    )
    .map((item) => String(item).trim())
    .filter(Boolean);
}

function extractSlideBullets(slide: Record<string, unknown>) {
  return normalizeLooseBulletList(extractRawSlideBulletCandidates(slide), 8);
}

function hasFragmentedSlideBullets(slide: Record<string, unknown>) {
  const rawBullets = extractRawSlideBulletCandidates(slide);
  const normalizedBullets = normalizeLooseBulletList(rawBullets, 12);

  return rawBullets.length >= 6 && rawBullets.length - normalizedBullets.length >= 3;
}

function hasCeancolDriftContent(
  slide: Record<string, unknown>,
  payload: GenerationRequestPayload,
) {
  if (resolveStructurePreset(payload) !== "CEANCOL_CLASS") {
    return false;
  }

  const normalized = normalizeSearchText(
    [
      readSlideText(slide, "title", "titulo"),
      readSlideText(slide, "subtitle", "subtitulo"),
      readSlideText(slide, "keyMessage", "mensaje_principal"),
      readSlideText(slide, "visualIdea", "analogia"),
      readSlideText(slide, "speakerNotes", "pregunta_reflexion"),
      ...extractSlideBullets(slide),
    ].join(" "),
  );

  return CEANCOL_DRIFT_TERMS.some((term) =>
    normalized.includes(normalizeSearchText(term)),
  );
}

function isGenericPlaceholderText(value: string) {
  const normalized = value.toLowerCase().trim();

  return (
    /^punto clave\s+\d+/.test(normalized) ||
    /^idea central\s+\d+/.test(normalized) ||
    normalized === "desarrollo del argumento principal" ||
    normalized === "un hallazgo o argumento principal" ||
    normalized === "una evidencia o ejemplo concreto" ||
    normalized === "una consecuencia o recomendación útil" ||
    normalized === "una consecuencia o recomendacion util" ||
    normalized === "dato o argumento de soporte" ||
    normalized === "implicación práctica para la audiencia" ||
    normalized === "implicacion practica para la audiencia" ||
    normalized === "resumen del concepto principal" ||
    normalized === "ejemplo aplicado al contexto" ||
    normalized === "aplicación práctica para la audiencia" ||
    normalized === "aplicacion practica para la audiencia"
  );
}

function isUsableGeneratedSlide(
  slide: Record<string, unknown>,
  payload: GenerationRequestPayload,
) {
  const title = readSlideText(slide, "title", "titulo");
  const subtitle = readSlideText(slide, "subtitle", "subtitulo");
  const keyMessage = readSlideText(slide, "keyMessage", "mensaje_principal");
  const visualIdea = readSlideText(slide, "visualIdea", "analogia");
  const speakerNotes = readSlideText(slide, "speakerNotes", "pregunta_reflexion");
  const bullets = extractSlideBullets(slide);

  if (!title || !keyMessage) {
    return false;
  }

  if (hasFragmentedSlideBullets(slide) || hasCeancolDriftContent(slide, payload)) {
    return false;
  }

  if (
    [title, subtitle, keyMessage, visualIdea, speakerNotes, ...bullets].some(
      (value) =>
      value ? isGenericPlaceholderText(value) : false,
    )
  ) {
    return false;
  }

  return bullets.length >= 2;
}

function isBreakLikeSlide(slide: Record<string, unknown>) {
  const haystack = normalizeSearchText(
    [
      readSlideText(slide, "title", "titulo"),
      readSlideText(slide, "subtitle", "subtitulo"),
      readSlideText(slide, "keyMessage", "mensaje_principal"),
    ].join(" "),
  );

  return /\breceso\b|\bpausa\b|\bbreak\b/.test(haystack);
}

function isJourneyTwoStatSlide(
  slide: Record<string, unknown>,
  payload: GenerationRequestPayload,
) {
  const journeyNumber = extractRequestedJourneyNumber(payload);
  const normalizedTopic = normalizeSearchText(payload.topic);

  if (journeyNumber !== 2 && !normalizedTopic.includes("capas del problema")) {
    return false;
  }

  const haystack = normalizeSearchText(
    [
      readSlideText(slide, "title", "titulo"),
      readSlideText(slide, "subtitle", "subtitulo"),
      readSlideText(slide, "keyMessage", "mensaje_principal"),
      ...extractSlideBullets(slide),
    ].join(" "),
  );

  return (
    haystack.includes("dato curioso") ||
    haystack.includes("segun estudios") ||
    haystack.includes("estadisticas de soporte") ||
    haystack.includes("porcentajes de industria")
  );
}

function isTaskLikeSlide(slide: Record<string, unknown>) {
  const haystack = normalizeSearchText(
    [
      readSlideText(slide, "title", "titulo"),
      readSlideText(slide, "subtitle", "subtitulo"),
      readSlideText(slide, "keyMessage", "mensaje_principal"),
    ].join(" "),
  );

  return (
    haystack.includes("tarea") ||
    haystack.includes("proxima jornada") ||
    haystack.includes("siguiente jornada") ||
    haystack.includes("proxima sesion")
  );
}

function applyCeancolStructuralFilters(
  slides: Array<Record<string, unknown>>,
  payload: GenerationRequestPayload,
) {
  if (resolveStructurePreset(payload) !== "CEANCOL_CLASS") {
    return slides;
  }

  let filteredSlides = slides.filter(
    (slide) => !isJourneyTwoStatSlide(slide, payload),
  );
  const breakSlides = filteredSlides
    .map((slide, index) => ({ slide, index }))
    .filter(({ slide }) => isBreakLikeSlide(slide));

  if (breakSlides.length <= 1) {
    const taskSlides = filteredSlides
      .map((slide, index) => ({ slide, index }))
      .filter(({ slide }) => isTaskLikeSlide(slide));

    if (taskSlides.length <= 1) {
      return filteredSlides;
    }

    const keepTaskIndex = taskSlides[taskSlides.length - 1]!.index;
    return filteredSlides.filter(
      (slide, index) => !isTaskLikeSlide(slide) || index === keepTaskIndex,
    );
  }

  const midpoint = Math.floor(filteredSlides.length / 2);
  const keepBreakIndex =
    breakSlides.reduce((best, candidate) => {
      if (
        Math.abs(candidate.index - midpoint) < Math.abs(best.index - midpoint)
      ) {
        return candidate;
      }

      return best;
    }).index;

  filteredSlides = filteredSlides.filter(
    (slide, index) => !isBreakLikeSlide(slide) || index === keepBreakIndex,
  );

  const taskSlides = filteredSlides
    .map((slide, index) => ({ slide, index }))
    .filter(({ slide }) => isTaskLikeSlide(slide));

  if (taskSlides.length <= 1) {
    return filteredSlides;
  }

  const keepTaskIndex = taskSlides[taskSlides.length - 1]!.index;
  return filteredSlides.filter(
    (slide, index) => !isTaskLikeSlide(slide) || index === keepTaskIndex,
  );
}

function normalizeUsableSlides(
  slides: Array<Record<string, unknown>>,
  payload: GenerationRequestPayload,
) {
  const seenTitles = new Set<string>();
  const uniqueSlides = slides.filter((slide) => {
    if (!isUsableGeneratedSlide(slide, payload)) {
      return false;
    }

    const title = readSlideText(slide, "title", "titulo")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\s+/g, " ")
      .trim();

    if (!title || seenTitles.has(title)) {
      return false;
    }

    seenTitles.add(title);
    return true;
  });

  return applyCeancolStructuralFilters(uniqueSlides, payload);
}

function replaceSlidesInRawJson(
  rawValue: unknown,
  slides: Array<Record<string, unknown>>,
) {
  const raw =
    rawValue && typeof rawValue === "object"
      ? (rawValue as Record<string, unknown>)
      : {};

  return {
    ...raw,
    slides,
  };
}

function buildSlidesDigest(slides: Array<Record<string, unknown>>) {
  return slides
    .map((slide, index) => {
      const number =
        typeof slide.numero === "number" ? slide.numero : index + 1;
      const title = readSlideText(slide, "title", "titulo") || `Slide ${number}`;
      const subtitle = readSlideText(slide, "subtitle", "subtitulo");
      return `${number}. ${title}${subtitle ? ` — ${subtitle}` : ""}`;
    })
    .join("\n");
}

function buildCeancolContinuationSlotHint(
  payload: GenerationRequestPayload,
  startNumber: number,
  endNumber: number,
  totalSlides: number,
) {
  if (resolveStructurePreset(payload) !== "CEANCOL_CLASS") {
    return "";
  }

  const hints: string[] = [];

  for (let slideNumber = startNumber; slideNumber <= endNumber; slideNumber += 1) {
    const distanceFromEnd = totalSlides - slideNumber;

    if (distanceFromEnd === 0) {
      hints.push(
        `- Slide ${slideNumber}: tarea clara para la proxima jornada o puente al siguiente bloque.`,
      );
      continue;
    }

    if (distanceFromEnd === 1) {
      hints.push(
        `- Slide ${slideNumber}: cierre de aprendizajes concretos o "lo que aprendiste hoy".`,
      );
      continue;
    }

    if (distanceFromEnd === 2) {
      hints.push(
        `- Slide ${slideNumber}: explicacion de como resolver bien la evidencia, o resolucion comentada si ya hubo ejercicio individual.`,
      );
      continue;
    }

    if (distanceFromEnd === 3) {
      hints.push(
        `- Slide ${slideNumber}: evaluacion sumativa con criterios o rubrica claros.`,
      );
      continue;
    }

    if (distanceFromEnd === 4) {
      hints.push(
        `- Slide ${slideNumber}: actividad individual, matriz, caso o ejercicio corto antes del cierre.`,
      );
    }
  }

  if (hints.length === 0) {
    return "";
  }

  return `TRAMO CEANCOL ESPERADO:\n${hints.join("\n")}`;
}

function buildContinuationPrompt(
  payload: GenerationRequestPayload,
  existingSlides: Array<Record<string, unknown>>,
  batchSize: number,
) {
  const totalSlides = clampSlideCount(payload.slideCount);
  const startNumber = existingSlides.length + 1;
  const endNumber = Math.min(totalSlides, existingSlides.length + batchSize);

  return [
    `Continua la misma presentacion sobre "${payload.topic}".`,
    `Ya existen ${existingSlides.length} slides validos.`,
    `Necesito generar los slides ${startNumber} al ${endNumber} para completar un total de ${totalSlides}.`,
    "Cada slide nuevo debe aportar contenido real, util para docente y estudiantes.",
    ...buildSupportContextSections(payload),
    buildCeancolContinuationSlotHint(payload, startNumber, endNumber, totalSlides),
    resolveStructurePreset(payload) === "CEANCOL_CLASS"
      ? "Mantén la estructura CEANCOL de jornada: apertura, bloques teóricos aplicados, taller, receso, evaluación, cierre y tarea según el tramo que falte."
      : "",
    'PROHIBIDO usar titulos o bullets genéricos como "Punto clave 14", "Idea central", "Dato o argumento de soporte" o similares.',
    "PROHIBIDO inventar estadisticas, herramientas avanzadas o subtemas que no esten respaldados por la guia.",
    "Si una idea necesita varias lineas, escribe un bullet completo; no fragmentes la frase en palabras sueltas ni uses comillas internas.",
    "No repitas titulos ya cubiertos y no cierres la presentacion antes del ultimo tramo.",
    "Si necesitas mas espacio, divide el tema en subtemas, ejemplos, casos, errores frecuentes, comparaciones o ejercicios concretos.",
    "Devuelve SOLO JSON valido con esta estructura:",
    JSON.stringify(
      {
        slides: [
          {
            numero: startNumber,
            title: "string",
            subtitle: "string",
            keyMessage: "string",
            bullets: ["string", "string", "string"],
            visualIdea: "string",
            speakerNotes: "string",
          },
        ],
      },
      null,
      2,
    ),
    "Slides ya cubiertos:",
    buildSlidesDigest(existingSlides),
    payload.fileContext?.summary
      ? `Resumen del archivo de apoyo:\n${payload.fileContext.summary}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

async function requestAnthropicCompletion(
  promptSections: string[],
  slideCount: number,
) {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY!,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: MODEL_NAME,
      max_tokens: getCompletionMaxTokens(slideCount),
      temperature: 0,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: promptSections.join("\n\n"),
        },
      ],
    }),
  });

  const data = (await response.json()) as AnthropicResponse;

  if (!response.ok) {
    throw new Error(
      data.error?.message ||
        "Anthropic no pudo procesar la solicitud de generación.",
    );
  }

  const rawText = data.content?.[0]?.text?.trim() ?? "";

  if (!rawText) {
    throw new Error("Claude no devolvio contenido util para la presentacion.");
  }

  return {
    rawText,
    usage: {
      inputTokens: data.usage?.input_tokens ?? 0,
      outputTokens: data.usage?.output_tokens ?? 0,
    },
  };
}

async function completeMissingSlides(
  rawJson: unknown,
  payload: GenerationRequestPayload,
  usageTotals: { inputTokens: number; outputTokens: number },
) {
  let mergedJson = replaceSlidesInRawJson(
    rawJson,
    normalizeUsableSlides(extractGeneratedSlides(rawJson), payload).slice(
      0,
      payload.slideCount,
    ),
  );
  let slides = extractGeneratedSlides(mergedJson);
  let attempts = 0;
  const maxAttempts = Math.max(
    6,
    Math.ceil(payload.slideCount / MAX_CONTINUATION_BATCH) + 1,
  );

  while (slides.length < payload.slideCount && attempts < maxAttempts) {
    const remaining = payload.slideCount - slides.length;
    const batchSize = Math.min(MAX_CONTINUATION_BATCH, remaining);
    const continuationPrompt = buildContinuationPrompt(payload, slides, batchSize);
    const continuation = await requestAnthropicCompletion(
      [continuationPrompt],
      batchSize + 2,
    );

    usageTotals.inputTokens += continuation.usage.inputTokens;
    usageTotals.outputTokens += continuation.usage.outputTokens;

    const continuationJson = await parseClaudeJson(continuation.rawText);
    const newSlides = normalizeUsableSlides(
      extractGeneratedSlides(continuationJson),
      payload,
    )
      .filter((slide) => {
        const title = readSlideText(slide, "title", "titulo")
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/\s+/g, " ")
          .trim();

        return !slides.some((existingSlide) => {
          const existingTitle = readSlideText(existingSlide, "title", "titulo")
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/\s+/g, " ")
            .trim();

          return existingTitle === title;
        });
      })
      .slice(0, batchSize);

    if (newSlides.length === 0) {
      break;
    }

    mergedJson = replaceSlidesInRawJson(
      mergedJson,
      normalizeUsableSlides([...slides, ...newSlides], payload).slice(
        0,
        payload.slideCount,
      ),
    );
    slides = extractGeneratedSlides(mergedJson);
    attempts += 1;
  }

  return mergedJson;
}

function buildPartialGenerationWarning(
  generatedSlideCount: number,
  requestedSlideCount: number,
) {
  return `Se generaron ${generatedSlideCount} de ${requestedSlideCount} slides. La app conservara y entregara este avance para que no pierdas el resultado aunque los tokens ya se hayan consumido.`;
}

function extractJsonSlice(rawText: string) {
  const jsonStart = rawText.indexOf("{");
  const jsonEnd = rawText.lastIndexOf("}") + 1;

  if (jsonStart < 0 || jsonEnd <= jsonStart) {
    throw new Error("Claude no devolvio un bloque JSON reconocible.");
  }

  return rawText.slice(jsonStart, jsonEnd);
}

function sanitizeClaudeText(rawText: string) {
  return rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

function quoteObjectKeys(input: string) {
  let result = "";
  let inString = false;
  let escaped = false;
  let index = 0;
  const stack: Array<{ type: "object" | "array"; expectingKey: boolean }> = [];

  while (index < input.length) {
    const char = input[index]!;
    const current = stack[stack.length - 1];

    if (inString) {
      result += char;

      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }

      index += 1;
      continue;
    }

    if (char === '"') {
      result += char;
      inString = true;
      escaped = false;
      index += 1;
      continue;
    }

    if (char === "{") {
      result += char;
      stack.push({ type: "object", expectingKey: true });
      index += 1;
      continue;
    }

    if (char === "[") {
      result += char;
      stack.push({ type: "array", expectingKey: false });
      index += 1;
      continue;
    }

    if (char === "}" || char === "]") {
      result += char;
      stack.pop();
      index += 1;
      continue;
    }

    if (char === ",") {
      result += char;

      if (current?.type === "object") {
        current.expectingKey = true;
      }

      index += 1;
      continue;
    }

    if (char === ":") {
      result += char;

      if (current?.type === "object") {
        current.expectingKey = false;
      }

      index += 1;
      continue;
    }

    if (current?.type === "object" && current.expectingKey) {
      if (/\s/.test(char)) {
        result += char;
        index += 1;
        continue;
      }

      let nextColon = index;

      while (nextColon < input.length && input[nextColon] !== ":") {
        nextColon += 1;
      }

      if (nextColon >= input.length) {
        result += char;
        index += 1;
        continue;
      }

      const rawKey = input.slice(index, nextColon);
      const trimmedKey = rawKey.trim();

      if (!trimmedKey || trimmedKey.startsWith('"')) {
        result += rawKey;
        index = nextColon;
        continue;
      }

      const leadingWhitespace = rawKey.match(/^\s*/)?.[0] ?? "";
      const trailingWhitespace = rawKey.match(/\s*$/)?.[0] ?? "";
      const cleanKey = trimmedKey
        .replace(/^'+|'+$/g, "")
        .replace(/^`+|`+$/g, "")
        .replace(/"/g, '\\"');

      result += `${leadingWhitespace}"${cleanKey}"${trailingWhitespace}`;
      index = nextColon;
      continue;
    }

    result += char;
    index += 1;
  }

  return result;
}

function repairCommonJsonIssues(input: string) {
  const normalized = input
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\u00A0/g, " ")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
  const prequoted = quoteObjectKeys(
    normalized
      .replace(/([{,]\s*)'([^']+?)'(\s*:)/g, '$1"$2"$3')
      .replace(/:\s*'([^'\\]*(?:\\.[^'\\]*)*)'/g, ': "$1"'),
  );

  let result = "";
  let inString = false;
  let escaped = false;
  let lastSignificant = "";

  const removeTrailingComma = () => {
    let index = result.length - 1;

    while (index >= 0 && /\s/.test(result[index]!)) {
      index -= 1;
    }

    if (index >= 0 && result[index] === ",") {
      result = `${result.slice(0, index)}${result.slice(index + 1)}`;
    }
  };

  const shouldInsertComma = (prev: string, current: string) => {
    if (/[0-9]/.test(prev) && /[0-9]/.test(current)) {
      return false;
    }

    if (/[0-9]/.test(prev) && current === ".") {
      return false;
    }

    if ((prev === "e" || prev === "E") && (/[0-9]/.test(current) || current === "+" || current === "-")) {
      return false;
    }

    const previousEndsValue =
      prev === '"' ||
      prev === "}" ||
      prev === "]" ||
      /[0-9]/.test(prev) ||
      prev === "e" ||
      prev === "E" ||
      prev === "l";

    const currentStartsValue =
      current === '"' ||
      current === "{" ||
      current === "[" ||
      current === "-" ||
      /[0-9]/.test(current) ||
      current === "t" ||
      current === "f" ||
      current === "n";

    return previousEndsValue && currentStartsValue;
  };

  for (const char of prequoted) {
    if (inString) {
      result += char;

      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
        lastSignificant = '"';
      }

      continue;
    }

    if (char === '"') {
      if (shouldInsertComma(lastSignificant, char)) {
        result += ",";
      }

      result += char;
      inString = true;
      escaped = false;
      continue;
    }

    if (/\s/.test(char)) {
      result += char;
      continue;
    }

    if (char === "}" || char === "]") {
      removeTrailingComma();
    } else if (shouldInsertComma(lastSignificant, char)) {
      result += ",";
    }

    result += char;
    lastSignificant = char;
  }

  return result
    .replace(/,\s*([}\]])/g, "$1")
    .replace(/}\s*{/g, "},{")
    .replace(/]\s*\[/g, "],[");
}

type JsonishValue =
  | null
  | boolean
  | number
  | string
  | JsonishValue[]
  | { [key: string]: JsonishValue };

function parseJsonish(input: string) {
  let index = 0;

  const skipWhitespace = () => {
    while (index < input.length && /\s/.test(input[index]!)) {
      index += 1;
    }
  };

  const peek = () => input[index];

  const consume = (expected?: string) => {
    const char = input[index];

    if (!char) {
      throw new Error("Claude devolvio JSON incompleto.");
    }

    if (expected && char !== expected) {
      throw new Error(`Se esperaba '${expected}' y llego '${char}'.`);
    }

    index += 1;
    return char;
  };

  const parseString = (quote: string) => {
    consume(quote);
    let value = "";
    let escaped = false;

    while (index < input.length) {
      const char = consume();

      if (escaped) {
        switch (char) {
          case "n":
            value += "\n";
            break;
          case "r":
            value += "\r";
            break;
          case "t":
            value += "\t";
            break;
          case '"':
          case "'":
          case "\\":
          case "/":
            value += char;
            break;
          case "b":
            value += "\b";
            break;
          case "f":
            value += "\f";
            break;
          case "u": {
            const hex = input.slice(index, index + 4);
            if (/^[0-9a-fA-F]{4}$/.test(hex)) {
              value += String.fromCharCode(Number.parseInt(hex, 16));
              index += 4;
            } else {
              value += "u";
            }
            break;
          }
          default:
            value += char;
            break;
        }

        escaped = false;
        continue;
      }

      if (char === "\\") {
        escaped = true;
        continue;
      }

      if (char === quote) {
        return value;
      }

      value += char;
    }

    return value;
  };

  const parseBareword = () => {
    const start = index;

    while (index < input.length) {
      const char = input[index]!;

      if (
        char === "," ||
        char === ":" ||
        char === "}" ||
        char === "]" ||
        /\s/.test(char)
      ) {
        break;
      }

      index += 1;
    }

    return input.slice(start, index).trim();
  };

  const parseNumber = () => {
    const start = index;

    while (index < input.length && /[-+0-9.eE]/.test(input[index]!)) {
      index += 1;
    }

    const rawNumber = input.slice(start, index);
    const value = Number(rawNumber);

    if (Number.isNaN(value)) {
      throw new Error(`Numero invalido: ${rawNumber}`);
    }

    return value;
  };

  const parseValue = (): JsonishValue => {
    skipWhitespace();
    const char = peek();

    if (!char) {
      throw new Error("Claude devolvio JSON incompleto.");
    }

    if (char === "{") {
      return parseObject();
    }

    if (char === "[") {
      return parseArray();
    }

    if (char === '"' || char === "'") {
      return parseString(char);
    }

    if (char === "-" || /[0-9]/.test(char)) {
      return parseNumber();
    }

    if (input.startsWith("true", index)) {
      index += 4;
      return true;
    }

    if (input.startsWith("false", index)) {
      index += 5;
      return false;
    }

    if (input.startsWith("null", index)) {
      index += 4;
      return null;
    }

    return parseBareword();
  };

  const parseObjectKey = () => {
    skipWhitespace();
    const char = peek();

    if (!char) {
      throw new Error("Claude devolvio una llave vacia.");
    }

    if (char === '"' || char === "'") {
      return parseString(char);
    }

    const start = index;

    while (index < input.length) {
      const current = input[index]!;
      if (
        current === ":" ||
        current === "," ||
        current === "}" ||
        current === "]" ||
        /\s/.test(current)
      ) {
        break;
      }
      index += 1;
    }

    return input.slice(start, index).trim();
  };

  const skipMalformedEntry = () => {
    let depth = 0;
    let inString = false;
    let escaped = false;
    let quote = '"';

    while (index < input.length) {
      const char = input[index]!;

      if (inString) {
        index += 1;

        if (escaped) {
          escaped = false;
        } else if (char === "\\") {
          escaped = true;
        } else if (char === quote) {
          inString = false;
        }

        continue;
      }

      if (char === '"' || char === "'") {
        inString = true;
        quote = char;
        index += 1;
        continue;
      }

      if (char === "{" || char === "[") {
        depth += 1;
        index += 1;
        continue;
      }

      if (char === "}" || char === "]") {
        if (depth === 0) {
          return;
        }

        depth -= 1;
        index += 1;
        continue;
      }

      if (char === "," && depth === 0) {
        return;
      }

      index += 1;
    }
  };

  const parseObject = () => {
    consume("{");
    const value: Record<string, JsonishValue> = {};

    while (index < input.length) {
      skipWhitespace();

      if (peek() === "}") {
        consume("}");
        return value;
      }

      const key = parseObjectKey();
      skipWhitespace();

      if (peek() === ":") {
        consume(":");
      } else {
        skipMalformedEntry();

        if (peek() === ",") {
          consume(",");
          continue;
        }

        if (peek() === "}") {
          consume("}");
          return value;
        }

        continue;
      }

      value[key] = parseValue();
      skipWhitespace();

      if (peek() === ",") {
        consume(",");
        continue;
      }

      if (peek() === "}") {
        consume("}");
        return value;
      }
    }

    throw new Error("Claude devolvio un objeto sin cerrar.");
  };

  const parseArray = () => {
    consume("[");
    const value: JsonishValue[] = [];

    while (index < input.length) {
      skipWhitespace();

      if (peek() === "]") {
        consume("]");
        return value;
      }

      value.push(parseValue());
      skipWhitespace();

      if (peek() === ",") {
        consume(",");
        continue;
      }

      if (peek() === "]") {
        consume("]");
        return value;
      }
    }

    throw new Error("Claude devolvio un arreglo sin cerrar.");
  };

  const parsed = parseValue();
  skipWhitespace();
  return parsed;
}

async function writeJsonDebugDump(rawText: string, repairedJson: string, message: string) {
  const debugDir = join(process.cwd(), ".codex-temp");
  const debugFile = join(debugDir, "last-claude-json-error.txt");
  const payload = [
    `timestamp=${new Date().toISOString()}`,
    `error=${message}`,
    "",
    "=== RAW ===",
    rawText,
    "",
    "=== REPAIRED ===",
    repairedJson,
  ].join("\n");

  await mkdir(debugDir, { recursive: true });
  await writeFile(debugFile, payload, "utf8");
}

function extractQuotedField(source: string, fieldName: string) {
  const escaped = fieldName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const doubleQuoted = new RegExp(`"${escaped}"\\s*:\\s*"([^"]*)"`);
  const singleQuoted = new RegExp(`"${escaped}"\\s*:\\s*'([^']*)'`);

  return source.match(doubleQuoted)?.[1] ?? source.match(singleQuoted)?.[1] ?? "";
}

function recoverSlidesFromPartialJson(source: string) {
  const slidesMatch = source.match(/"slides"\s*:\s*\[/);

  if (!slidesMatch) {
    return [];
  }

  const startIndex = slidesMatch.index! + slidesMatch[0].length;
  const slidesSource = source.slice(startIndex);
  const recoveredSlides: JsonishValue[] = [];
  let index = 0;
  let depth = 0;
  let inString = false;
  let escaped = false;
  let quote = '"';
  let objectStart = -1;

  while (index < slidesSource.length) {
    const char = slidesSource[index]!;

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === quote) {
        inString = false;
      }

      index += 1;
      continue;
    }

    if (char === '"' || char === "'") {
      inString = true;
      quote = char;
      index += 1;
      continue;
    }

    if (char === "{") {
      if (depth === 0) {
        objectStart = index;
      }

      depth += 1;
      index += 1;
      continue;
    }

    if (char === "}") {
      depth -= 1;

      if (depth === 0 && objectStart >= 0) {
        const candidate = slidesSource.slice(objectStart, index + 1);

        try {
          recoveredSlides.push(parseJsonish(repairCommonJsonIssues(candidate)));
        } catch {
          break;
        }

        objectStart = -1;
      }

      index += 1;
      continue;
    }

    if (char === "]" && depth === 0) {
      break;
    }

    index += 1;
  }

  return recoveredSlides;
}

function recoverPartialPresentation(source: string) {
  const recoveredSlides = recoverSlidesFromPartialJson(source);

  if (recoveredSlides.length === 0) {
    throw new Error("Claude devolvio un objeto sin cerrar.");
  }

  return {
    titulo_presentacion:
      extractQuotedField(source, "titulo_presentacion") ||
      extractQuotedField(source, "presentationTitle"),
    subtitulo:
      extractQuotedField(source, "subtitulo") ||
      extractQuotedField(source, "presentationSubtitle"),
    autor: extractQuotedField(source, "autor"),
    tema_general:
      extractQuotedField(source, "tema_general") ||
      extractQuotedField(source, "objective"),
    slides: recoveredSlides,
  };
}

async function parseClaudeJson(rawText: string) {
  const sanitizedText = sanitizeClaudeText(rawText);
  const cleanJson = extractJsonSlice(sanitizedText);

  try {
    return JSON.parse(cleanJson);
  } catch {
    const repairedJson = repairCommonJsonIssues(cleanJson);

    try {
      return JSON.parse(repairedJson);
    } catch (secondaryError) {
      try {
        return parseJsonish(repairedJson);
      } catch (tertiaryError) {
        try {
          return recoverPartialPresentation(sanitizedText);
        } catch {
          const message =
            tertiaryError instanceof Error
              ? tertiaryError.message
              : secondaryError instanceof Error
                ? secondaryError.message
                : "No fue posible reparar el JSON de Claude.";

          await writeJsonDebugDump(rawText, repairedJson, message);
          throw new Error(
            `No fue posible reparar el JSON de Claude. Revisé un dump local en .codex-temp/last-claude-json-error.txt. ${message}`,
          );
        }
      }
    }
  }
}

export async function POST(request: Request) {
  try {
    if (!process.env.ANTHROPIC_API_KEY) {
      return NextResponse.json(
        {
          error:
            "Falta ANTHROPIC_API_KEY en .env.local. Agrega tu key para usar Claude.",
        },
        { status: 500 },
      );
    }

    const rawPayload = await request.json();

    if (!isValidPayload(rawPayload)) {
      return NextResponse.json(
        { error: "El body de /api/generate no tiene el formato esperado." },
        { status: 400 },
      );
    }

    const payload: GenerationRequestPayload = {
      ...rawPayload,
      slideCount: clampSlideCount(rawPayload.slideCount),
    };

    const estimate = estimateGenerationCost({
      ...payload,
      parsedTextLength: payload.fileContext?.extractedText.length ?? 0,
    });

    const promptSections = buildPromptSections(payload);

    const initialGeneration = await requestAnthropicCompletion(
      promptSections,
      payload.slideCount,
    );
    const usageTotals = {
      inputTokens: initialGeneration.usage.inputTokens,
      outputTokens: initialGeneration.usage.outputTokens,
    };

    let rawJson = await parseClaudeJson(initialGeneration.rawText);
    rawJson = await completeMissingSlides(rawJson, payload, usageTotals);

    const generatedSlides = normalizeUsableSlides(
      extractGeneratedSlides(rawJson),
      payload,
    ).slice(0, payload.slideCount);

    rawJson = replaceSlidesInRawJson(rawJson, generatedSlides);

    if (generatedSlides.length === 0) {
      return NextResponse.json(
        {
          error:
            "Claude no devolvio slides utilizables para construir la presentacion.",
        },
        { status: 502 },
      );
    }

    const plan = normalizePresentationPlan(rawJson, payload);
    const partial = generatedSlides.length < payload.slideCount;

    return NextResponse.json({
      jsonData: rawJson,
      plan,
      usage: usageTotals,
      estimate,
      model: MODEL_NAME,
      partial,
      requestedSlideCount: payload.slideCount,
      generatedSlideCount: generatedSlides.length,
      warning: partial
        ? buildPartialGenerationWarning(
            generatedSlides.length,
            payload.slideCount,
          )
        : null,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "No fue posible generar la estructura con Claude.";

    return NextResponse.json({ error: message }, { status: 500 });
  }
}
