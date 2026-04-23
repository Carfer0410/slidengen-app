import type {
  AudienceLevel,
  CostEstimate,
  GenerationRequestPayload,
  PresentationPlan,
  PresentationSlide,
  VisualStyleId,
} from "@/lib/presentation-types";
import type { RendererBlock } from "@/lib/renderer-json-utils";

type VisualStyleTemplate = {
  id: VisualStyleId;
  label: string;
  description: string;
  background: string;
  accent: string;
  text: string;
  surface: string;
  muted: string;
  border: string;
  promptDescriptor: string;
};

const ESTIMATED_HAIKU_INPUT_USD_PER_MILLION = 1;
const ESTIMATED_HAIKU_OUTPUT_USD_PER_MILLION = 5;
const MAX_FILE_CONTEXT_CHARS = 7000;
const MIN_SLIDES = 10;
const MAX_SLIDES = 50;

export const VISUAL_STYLE_OPTIONS: VisualStyleTemplate[] = [
  {
    id: "DARK_TECH",
    label: "Corporativo Oscuro",
    description: "Contraste alto, sensación ejecutiva y acento cian.",
    background: "#0A1628",
    accent: "#00B4D8",
    text: "#FFFFFF",
    surface: "#10233F",
    muted: "#C7D5E0",
    border: "#214A74",
    promptDescriptor:
      "corporativo oscuro, fondo azul noche, acento cian y contraste premium",
  },
  {
    id: "ACADEMIC_LIGHT",
    label: "Académico Claro",
    description: "Sobrio, limpio y fácil de leer para contextos formativos.",
    background: "#F0F4F8",
    accent: "#1E5FA8",
    text: "#0A1628",
    surface: "#FFFFFF",
    muted: "#5B7086",
    border: "#C9D7E4",
    promptDescriptor:
      "académico claro, fondo suave, azul institucional y tono pedagógico",
  },
  {
    id: "MODERN_TECH",
    label: "Tech Moderno",
    description: "Energía de producto digital con acento naranja.",
    background: "#1A1A2E",
    accent: "#F5A623",
    text: "#FFFFFF",
    surface: "#23233D",
    muted: "#CED4F2",
    border: "#3E4168",
    promptDescriptor:
      "tech moderno, fondo profundo, acento naranja y estética de producto",
  },
  {
    id: "MINIMAL",
    label: "Minimalista",
    description: "Mucho aire, pocas distracciones y jerarquía clara.",
    background: "#FFFFFF",
    accent: "#334155",
    text: "#0D0D0D",
    surface: "#F8FAFC",
    muted: "#5B6470",
    border: "#D8E1EA",
    promptDescriptor:
      "minimalista, fondo blanco, gris pizarra y diseño muy limpio",
  },
];

export const VISUAL_STYLE_MAP = Object.fromEntries(
  VISUAL_STYLE_OPTIONS.map((style) => [style.id, style]),
) as Record<VisualStyleId, VisualStyleTemplate>;

function trimAtWordBoundary(value: string, maxChars: number) {
  if (value.length <= maxChars) {
    return value;
  }

  const sliced = value.slice(0, maxChars).trim();
  const lastSpace = sliced.lastIndexOf(" ");

  if (lastSpace > Math.max(20, Math.floor(maxChars * 0.65))) {
    return sliced.slice(0, lastSpace).trim();
  }

  return sliced;
}

function toSentence(value: unknown, fallback: string, maxChars = 220) {
  if (typeof value !== "string") {
    return fallback;
  }

  const clean = value.replace(/\s+/g, " ").trim();
  if (!clean) {
    return fallback;
  }

  const limited = trimAtWordBoundary(clean, maxChars);
  return limited || fallback;
}

function toBulletList(value: unknown) {
  return normalizeLooseBulletList(value);
}

function looksLikeStructuredLabel(value: string) {
  const normalized = value.trim();

  return (
    /^\d{1,2}:\d{2}/.test(normalized) ||
    /^\d+[\).:-]/.test(normalized) ||
    /^(paso|pregunta|criterio|respuesta|caso|equipo|tiempo|entrega|bloque)\b/i.test(
      normalized,
    ) ||
    /^[A-ZÁÉÍÓÚÜÑ0-9 /:+.-]{4,28}$/.test(normalized)
  );
}

function sanitizeLooseListEntry(value: unknown) {
  if (typeof value !== "string" && typeof value !== "number") {
    return "";
  }

  return String(value)
    .replace(/[â€œâ€]/g, '"')
    .replace(/[â€˜â€™]/g, "'")
    .replace(/\u00A0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function looksLikeLooseFragment(value: string) {
  const normalized = value.replace(/^["']+|["']+$/g, "").trim();

  if (!normalized) {
    return true;
  }

  if (looksLikeStructuredLabel(normalized)) {
    return false;
  }

  if (/^[0-9]+$/.test(normalized)) {
    return true;
  }

  return normalized.length <= 18 && normalized.split(/\s+/).length <= 2;
}

function sanitizeLooseListEntrySafe(value: unknown) {
  return sanitizeLooseListEntry(value)
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .trim();
}

function cleanMergedBullet(value: string) {
  return trimAtWordBoundary(
    value
      .replace(/\s+([,.;:!?])/g, "$1")
      .replace(/\(\s+/g, "(")
      .replace(/\s+\)/g, ")")
      .replace(/"{2,}/g, '"')
      .replace(/'{2,}/g, "'")
      .replace(/\s+/g, " ")
      .trim(),
    220,
  );
}

function shouldAppendLooseFragment(previous: string, current: string) {
  if (!previous) {
    return false;
  }

  if (
    previous.endsWith(":") ||
    previous.endsWith("/") ||
    previous.endsWith("-") ||
    /["']$/.test(previous)
  ) {
    return true;
  }

  const quoteCount = (previous.match(/["']/g) ?? []).length;
  if (quoteCount % 2 === 1) {
    return true;
  }

  if (looksLikeLooseFragment(current)) {
    return true;
  }

  return /^[a-zÃ¡Ã©Ã­Ã³ÃºÃ±]/i.test(current) && previous.split(/\s+/).length <= 4;
}

export function normalizeLooseBulletList(value: unknown, maxItems = 8) {
  if (!Array.isArray(value)) {
    return [] as string[];
  }

  const cleanedEntries = value
    .map((item) => sanitizeLooseListEntrySafe(item))
    .filter(Boolean);

  if (cleanedEntries.length === 0) {
    return [] as string[];
  }

  const fragmented =
    cleanedEntries.length >= 6 &&
    cleanedEntries.filter((item) => looksLikeLooseFragment(item)).length >= 3;

  if (!fragmented) {
    return cleanedEntries.map((item) => cleanMergedBullet(item)).slice(0, maxItems);
  }

  const merged: string[] = [];
  let buffer = "";

  for (const entry of cleanedEntries) {
    if (!buffer) {
      buffer = entry;
      continue;
    }

    if (shouldAppendLooseFragment(buffer, entry)) {
      buffer = `${buffer} ${entry}`.replace(/\s+/g, " ").trim();
      continue;
    }

    merged.push(cleanMergedBullet(buffer));
    buffer = entry;
  }

  if (buffer) {
    merged.push(cleanMergedBullet(buffer));
  }

  return merged.filter(Boolean).slice(0, maxItems);
}

function bulletsFromBlocks(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .flatMap((block) => {
      const typedBlock = block as RendererBlock;
      const title = trimAtWordBoundary(
        (typedBlock.titulo_bloque ?? "").replace(/\s+/g, " ").trim(),
        80,
      );
      const items = normalizeLooseBulletList(typedBlock.items ?? [], 12).map((item) =>
        trimAtWordBoundary(item, 160),
      );

      if (!title && items.length === 0) {
        return [];
      }

      if (title) {
        if (items.length === 0) {
          return [title];
        }

        if (typedBlock.tipo === "tabla" && items.length >= 4) {
          return items;
        }

        if (items.length >= 4) {
          return [
            trimAtWordBoundary(`${title}: ${items[0] ?? ""}`, 220),
            ...items.slice(1),
          ];
        }

        return [trimAtWordBoundary(`${title}: ${items.join(" · ")}`, 220)];
      }

      if (
        (items.length <= 2 &&
          (looksLikeStructuredLabel(items[0] ?? "") ||
            items.every((item) => item.length <= 72))) ||
        (items.length === 3 && looksLikeStructuredLabel(items[0] ?? ""))
      ) {
        return [trimAtWordBoundary(items.join(" · "), 220)];
      }

      return items;
    })
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, 8);
}

function fallbackSlide(index: number, totalSlides: number): PresentationSlide {
  if (index === 0) {
    return {
      title: "Panorama inicial",
      subtitle: "Contexto y enfoque de la conversación",
      keyMessage: "La presentación abre con el contexto y la meta principal.",
      bullets: [
        "Definir el problema u oportunidad",
        "Alinear a la audiencia con el objetivo",
        "Marcar el recorrido de la presentación",
      ],
      visualIdea: "Portada con mensaje principal y foco visual limpio",
      speakerNotes:
        "Introduce el tema, por qué importa y qué puede esperar la audiencia.",
    };
  }

  if (index === totalSlides - 1) {
    return {
      title: "Cierre y siguientes pasos",
      subtitle: "Síntesis final y acción recomendada",
      keyMessage: "La presentación termina con una conclusión accionable.",
      bullets: [
        "Resumir los hallazgos principales",
        "Proponer la decisión o acción siguiente",
        "Cerrar con una idea memorable",
      ],
      visualIdea: "Slide de cierre con resumen ejecutivo y llamada a la acción",
      speakerNotes:
        "Recapitula los puntos clave y deja claro el próximo paso sugerido.",
    };
  }

  return {
    title: "Desarrollo del tema",
    subtitle: "Concepto, ejemplo y aplicación",
    keyMessage:
      "Cada slide debe explicar una idea útil con contexto, ejemplo y valor práctico.",
    bullets: [
      "Concepto principal del apartado",
      "Ejemplo o evidencia relevante",
      "Aplicación práctica para la audiencia",
    ],
    visualIdea: "Composición con titular fuerte y apoyo visual simple",
    speakerNotes:
      "Explica la idea central con ejemplos y enlázala con el siguiente slide.",
  };
}

export function estimateGenerationCost(
  payload: Pick<
    GenerationRequestPayload,
    "topic" | "slideCount" | "purpose" | "audience" | "visualStyle"
  > & {
    parsedTextLength?: number;
  },
): CostEstimate {
  const slideCount = Math.min(
    MAX_SLIDES,
    Math.max(MIN_SLIDES, payload.slideCount || MIN_SLIDES),
  );
  const topicLength = payload.topic.trim().length;
  const purposeLength = payload.purpose.trim().length;
  const fileChars = payload.parsedTextLength ?? 0;

  const audienceMultiplier: Record<AudienceLevel, number> = {
    basic: 0.9,
    intermediate: 1,
    advanced: 1.15,
  };

  const styleComplexity =
    payload.visualStyle === "MINIMAL"
      ? 0.95
      : payload.visualStyle === "ACADEMIC_LIGHT"
        ? 1
        : 1.08;

  const inputTokens = Math.round(
    (550 +
      topicLength / 3 +
      purposeLength / 3 +
      fileChars / 4 +
      slideCount * 45) *
      audienceMultiplier[payload.audience] *
      styleComplexity,
  );

  const outputTokens = Math.round(
    (slideCount * 180 + 260) * audienceMultiplier[payload.audience],
  );

  const estimatedUsd =
    (inputTokens / 1_000_000) * ESTIMATED_HAIKU_INPUT_USD_PER_MILLION +
    (outputTokens / 1_000_000) * ESTIMATED_HAIKU_OUTPUT_USD_PER_MILLION;

  const estimatedSeconds = Math.round(
    18 + slideCount * 1.6 + outputTokens / 200 + fileChars / 3500,
  );

  return {
    inputTokens,
    outputTokens,
    estimatedUsd,
    estimatedSeconds,
  };
}

export function limitContextText(text: string) {
  const clean = text.replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();
  return clean.slice(0, MAX_FILE_CONTEXT_CHARS);
}

export function extractJsonObject(rawText: string) {
  const start = rawText.indexOf("{");
  const end = rawText.lastIndexOf("}");

  if (start === -1 || end === -1 || end <= start) {
    throw new Error("Claude no devolvio un objeto JSON valido.");
  }

  return JSON.parse(rawText.slice(start, end + 1));
}

export function normalizePresentationPlan(
  rawValue: unknown,
  payload: GenerationRequestPayload,
): PresentationPlan {
  const raw =
    rawValue && typeof rawValue === "object"
      ? (rawValue as Record<string, unknown>)
      : {};

  const slideCount = Math.min(
    MAX_SLIDES,
    Math.max(MIN_SLIDES, payload.slideCount),
  );
  const style = VISUAL_STYLE_MAP[payload.visualStyle];
  const rawSlides = Array.isArray(raw.slides)
    ? raw.slides
        .filter(
          (slide): slide is Record<string, unknown> =>
            Boolean(slide) && typeof slide === "object",
        )
        .slice(0, slideCount)
    : [];
  const sourceSlides = rawSlides.length > 0 ? rawSlides : [{}];
  const slides: PresentationSlide[] = [];

  for (let index = 0; index < sourceSlides.length; index += 1) {
    const candidate = sourceSlides[index]!;
    const fallback = fallbackSlide(index, sourceSlides.length);
    const normalizedBullets = toBulletList(
      candidate.bullets ??
        bulletsFromBlocks(
          (candidate.contenido as { bloques?: RendererBlock[] } | undefined)
            ?.bloques,
        ),
    );

    slides.push({
      kind:
        typeof candidate.type === "string"
          ? candidate.type
          : typeof candidate.tipo === "string"
            ? candidate.tipo
            : undefined,
      title: toSentence(candidate.title ?? candidate.titulo, fallback.title, 110),
      subtitle: toSentence(
        candidate.subtitle ?? candidate.subtitulo,
        fallback.subtitle,
        160,
      ),
      keyMessage: toSentence(
        candidate.keyMessage ?? candidate.mensaje_principal,
        fallback.keyMessage,
        260,
      ),
      bullets: normalizedBullets,
      visualIdea: toSentence(
        candidate.visualIdea ?? candidate.analogia,
        fallback.visualIdea,
        220,
      ),
      speakerNotes: toSentence(
        candidate.speakerNotes ??
          candidate.pregunta_reflexion ??
          (
            (candidate.contenido as { bloques?: RendererBlock[] } | undefined)
              ?.bloques ?? []
          )
            .map((block) => block.nota_docente)
            .find((note) => typeof note === "string" && note.trim()),
        fallback.speakerNotes,
        600,
      ),
    });
  }

  const sourceSummary = payload.fileContext?.summary
    ? payload.fileContext.summary
    : "Sin archivo de apoyo adjunto.";

  return {
    presentationTitle: toSentence(
      raw.presentationTitle ?? raw.titulo_presentacion,
      payload.topic,
      120,
    ),
    presentationSubtitle: toSentence(
      raw.presentationSubtitle ?? raw.subtitulo,
      `Presentacion para audiencia ${payload.audience} con enfoque ${style.label.toLowerCase()}.`,
      180,
    ),
    audienceLevel: payload.audience,
    objective: toSentence(raw.objective ?? raw.tema_general, payload.purpose, 220),
    visualStyle: payload.visualStyle,
    sourceSummary,
    slides,
  };
}

export function slugifyFilename(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}
