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

function toSentence(value: unknown, fallback: string) {
  if (typeof value !== "string") {
    return fallback;
  }

  const clean = value.replace(/\s+/g, " ").trim();
  return clean || fallback;
}

function toBulletList(value: unknown, index: number) {
  if (!Array.isArray(value)) {
    return [
      `Idea central ${index + 1}`,
      "Dato o argumento de soporte",
      "Implicación práctica para la audiencia",
    ];
  }

  const cleaned = value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, 5);

  while (cleaned.length < 3) {
    cleaned.push(
      cleaned.length === 0
        ? `Idea central ${index + 1}`
        : cleaned.length === 1
          ? "Dato o argumento de soporte"
          : "Implicación práctica para la audiencia",
    );
  }

  return cleaned;
}

function bulletsFromBlocks(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .flatMap((block) => {
      const typedBlock = block as RendererBlock;
      return typedBlock.items ?? [];
    })
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, 5);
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
    title: `Punto clave ${index + 1}`,
    subtitle: "Desarrollo del argumento principal",
    keyMessage: "Cada slide debe resolver una idea importante sin saturar texto.",
    bullets: [
      "Un hallazgo o argumento principal",
      "Una evidencia o ejemplo concreto",
      "Una consecuencia o recomendación útil",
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
  const slideCount = Math.min(40, Math.max(10, payload.slideCount || 10));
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

  const slideCount = Math.min(40, Math.max(10, payload.slideCount));
  const style = VISUAL_STYLE_MAP[payload.visualStyle];
  const rawSlides = Array.isArray(raw.slides) ? raw.slides : [];
  const slides: PresentationSlide[] = [];

  for (let index = 0; index < slideCount; index += 1) {
    const candidate =
      rawSlides[index] && typeof rawSlides[index] === "object"
        ? (rawSlides[index] as Record<string, unknown>)
        : {};
    const fallback = fallbackSlide(index, slideCount);

    slides.push({
      title: toSentence(candidate.title ?? candidate.titulo, fallback.title),
      subtitle: toSentence(
        candidate.subtitle ?? candidate.subtitulo,
        fallback.subtitle,
      ),
      keyMessage: toSentence(
        candidate.keyMessage ?? candidate.mensaje_principal,
        fallback.keyMessage,
      ),
      bullets: toBulletList(
        candidate.bullets ??
          bulletsFromBlocks(
            (candidate.contenido as { bloques?: RendererBlock[] } | undefined)
              ?.bloques,
          ),
        index,
      ),
      visualIdea: toSentence(
        candidate.visualIdea ?? candidate.analogia,
        fallback.visualIdea,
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
    ),
    presentationSubtitle: toSentence(
      raw.presentationSubtitle ?? raw.subtitulo,
      `Presentacion para audiencia ${payload.audience} con enfoque ${style.label.toLowerCase()}.`,
    ),
    audienceLevel: payload.audience,
    objective: toSentence(raw.objective ?? raw.tema_general, payload.purpose),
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
