import type { GenerationRequestPayload } from "@/lib/presentation-types";
import { VISUAL_STYLE_MAP, limitContextText } from "@/lib/presentation-utils";

export function buildPresentationSystemPrompt() {
  return [
    "Eres un estratega senior de contenido y storytelling para presentaciones ejecutivas.",
    "Devuelve solo JSON valido.",
    "No uses markdown, comentarios, etiquetas ni texto adicional.",
    "La respuesta debe seguir exactamente esta estructura:",
    JSON.stringify(
      {
        presentationTitle: "string",
        presentationSubtitle: "string",
        objective: "string",
        slides: [
          {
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
    "Reglas obligatorias:",
    "- Genera exactamente la cantidad de slides solicitada.",
    "- Cada slide debe tener entre 3 y 5 bullets concretos.",
    "- Mantén bullets cortos, accionables y sin redundancia.",
    "- El primer slide debe abrir el tema con contexto claro.",
    "- El ultimo slide debe cerrar con sintesis y siguientes pasos.",
    "- Escribe en espanol neutro profesional.",
    "- Integra el archivo adjunto solo si aporta valor real al tema.",
    "- No inventes cifras ni hechos especificos si no aparecen en el contexto.",
  ].join("\n");
}

export function buildPresentationUserPrompt(payload: GenerationRequestPayload) {
  const style = VISUAL_STYLE_MAP[payload.visualStyle];
  const parsedText = payload.fileContext?.extractedText
    ? limitContextText(payload.fileContext.extractedText)
    : "";

  return [
    `Tema central: ${payload.topic}`,
    `Numero exacto de slides: ${payload.slideCount}`,
    `Audiencia: ${payload.audience}`,
    `Proposito: ${payload.purpose}`,
    `Estilo visual solicitado: ${style.label}`,
    `Descripcion visual del estilo: ${style.promptDescriptor}`,
    payload.fileContext
      ? `Resumen del archivo adjunto: ${payload.fileContext.summary}`
      : "No hay archivo adjunto.",
    parsedText
      ? `Texto util del archivo adjunto:\n${parsedText}`
      : "No hay texto extraido del archivo.",
    "Prioriza claridad, secuencia narrativa y utilidad practica.",
  ].join("\n\n");
}
