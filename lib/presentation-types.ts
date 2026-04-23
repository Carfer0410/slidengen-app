export type AudienceLevel = "basic" | "intermediate" | "advanced";

export type VisualStyleId =
  | "DARK_TECH"
  | "ACADEMIC_LIGHT"
  | "MODERN_TECH"
  | "MINIMAL";

export type ParsedFileStatus = "parsed" | "preview_only";

export interface ParsedFileContext {
  fileName: string;
  mimeType: string;
  summary: string;
  extractedText: string;
  status: ParsedFileStatus;
  documentPrompt?: string;
}

export interface PresentationSlide {
  title: string;
  subtitle: string;
  keyMessage: string;
  bullets: string[];
  visualIdea: string;
  speakerNotes: string;
}

export interface PresentationPlan {
  presentationTitle: string;
  presentationSubtitle: string;
  audienceLevel: AudienceLevel;
  objective: string;
  visualStyle: VisualStyleId;
  sourceSummary: string;
  slides: PresentationSlide[];
}

export interface GenerationRequestPayload {
  topic: string;
  slideCount: number;
  audience: AudienceLevel;
  purpose: string;
  audienceDescription?: string;
  level?: string;
  visualStyle: VisualStyleId;
  fileContext?: ParsedFileContext | null;
}

export interface CostEstimate {
  inputTokens: number;
  outputTokens: number;
  estimatedUsd: number;
  estimatedSeconds: number;
}
