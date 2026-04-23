import PptxGenJS from "pptxgenjs";

import type { PresentationPlan, PresentationSlide } from "@/lib/presentation-types";
import { VISUAL_STYLE_MAP, slugifyFilename } from "@/lib/presentation-utils";

function toPptColor(color: string) {
  return color.replace("#", "");
}

function addBackground(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  background: string,
  accent: string,
) {
  slide.background = { color: toPptColor(background) };
  slide.addShape(pptx.ShapeType.rect, {
    x: 0,
    y: 0,
    w: 13.33,
    h: 0.18,
    line: { color: toPptColor(accent), transparency: 100 },
    fill: { color: toPptColor(accent) },
  });
  slide.addShape(pptx.ShapeType.rect, {
    x: 11.9,
    y: 0,
    w: 1.43,
    h: 7.5,
    line: { color: toPptColor(accent), transparency: 100 },
    fill: { color: toPptColor(accent), transparency: 92 },
  });
}

function addMetaBadge(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  text: string,
  x: number,
  y: number,
  width: number,
  palette: { accent: string; surface: string; text: string; border: string },
) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w: width,
    h: 0.42,
    rectRadius: 0.06,
    line: { color: toPptColor(palette.border), transparency: 20, pt: 1 },
    fill: { color: toPptColor(palette.surface), transparency: 10 },
  });
  slide.addText(text, {
    x: x + 0.14,
    y: y + 0.09,
    w: width - 0.28,
    h: 0.2,
    color: toPptColor(palette.text),
    fontFace: "Aptos",
    fontSize: 11,
    bold: true,
    margin: 0,
  });
}

function addCoverSlide(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  plan: PresentationPlan,
  data: PresentationSlide,
  palette: { background: string; accent: string; text: string; muted: string; surface: string; border: string },
) {
  addBackground(pptx, slide, palette.background, palette.accent);

  slide.addShape(pptx.ShapeType.ellipse, {
    x: 8.8,
    y: 1,
    w: 3.3,
    h: 3.3,
    line: { color: toPptColor(palette.accent), transparency: 100 },
    fill: { color: toPptColor(palette.accent), transparency: 78 },
  });
  slide.addShape(pptx.ShapeType.ellipse, {
    x: 9.7,
    y: 3.9,
    w: 2.2,
    h: 2.2,
    line: { color: toPptColor(palette.surface), transparency: 100 },
    fill: { color: toPptColor(palette.surface), transparency: 8 },
  });

  slide.addText(plan.presentationTitle, {
    x: 0.85,
    y: 1,
    w: 7.5,
    h: 1.4,
    color: toPptColor(palette.text),
    fontFace: "Aptos Display",
    fontSize: 27,
    bold: true,
    margin: 0,
  });
  slide.addText(plan.presentationSubtitle, {
    x: 0.9,
    y: 2.3,
    w: 6.8,
    h: 0.8,
    color: toPptColor(palette.muted),
    fontFace: "Aptos",
    fontSize: 16,
    margin: 0,
  });

  addMetaBadge(pptx, slide, `Audiencia: ${plan.audienceLevel}`, 0.9, 3.25, 1.95, palette);
  addMetaBadge(pptx, slide, `Estilo: ${plan.visualStyle}`, 3, 3.25, 1.95, palette);
  addMetaBadge(pptx, slide, `${plan.slides.length} slides`, 5.1, 3.25, 1.5, palette);

  slide.addText("Mensaje de apertura", {
    x: 0.9,
    y: 4.2,
    w: 2.5,
    h: 0.3,
    color: toPptColor(palette.accent),
    fontFace: "Aptos",
    fontSize: 11,
    bold: true,
    margin: 0,
  });
  slide.addText(data.keyMessage, {
    x: 0.9,
    y: 4.55,
    w: 5.9,
    h: 0.9,
    color: toPptColor(palette.text),
    fontFace: "Aptos",
    fontSize: 19,
    bold: true,
    margin: 0,
  });
  slide.addText(
    data.bullets.map((bullet) => `• ${bullet}`).join("\n"),
    {
      x: 0.95,
      y: 5.55,
      w: 5.8,
      h: 1.15,
      color: toPptColor(palette.muted),
      fontFace: "Aptos",
      fontSize: 14,
      breakLine: false,
      paraSpaceAfter: 9,
      margin: 0,
    },
  );

  slide.addText(plan.objective, {
    x: 8.2,
    y: 5.45,
    w: 3.8,
    h: 0.8,
    color: toPptColor(palette.text),
    fontFace: "Aptos",
    fontSize: 16,
    italic: true,
    margin: 0,
    align: "right",
  });
}

function addContentSlide(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  plan: PresentationPlan,
  data: PresentationSlide,
  index: number,
  palette: { background: string; accent: string; text: string; muted: string; surface: string; border: string },
) {
  addBackground(pptx, slide, palette.background, palette.accent);

  slide.addText(`${String(index + 1).padStart(2, "0")}`, {
    x: 0.82,
    y: 0.55,
    w: 0.6,
    h: 0.35,
    color: toPptColor(palette.accent),
    fontFace: "Aptos",
    fontSize: 12,
    bold: true,
    margin: 0,
  });
  slide.addText(data.title, {
    x: 0.82,
    y: 0.95,
    w: 7,
    h: 0.7,
    color: toPptColor(palette.text),
    fontFace: "Aptos Display",
    fontSize: 24,
    bold: true,
    margin: 0,
  });
  slide.addText(data.subtitle, {
    x: 0.84,
    y: 1.7,
    w: 7.1,
    h: 0.5,
    color: toPptColor(palette.muted),
    fontFace: "Aptos",
    fontSize: 14,
    margin: 0,
  });

  slide.addShape(pptx.ShapeType.roundRect, {
    x: 0.8,
    y: 2.35,
    w: 6.9,
    h: 4.45,
    rectRadius: 0.05,
    line: { color: toPptColor(palette.border), transparency: 30, pt: 1 },
    fill: { color: toPptColor(palette.surface), transparency: 8 },
  });
  slide.addText(
    data.bullets.map((bullet) => `• ${bullet}`).join("\n"),
    {
      x: 1.08,
      y: 2.8,
      w: 6.1,
      h: 3.55,
      color: toPptColor(palette.text),
      fontFace: "Aptos",
      fontSize: 18,
      breakLine: false,
      paraSpaceAfter: 14,
      margin: 0,
    },
  );

  slide.addShape(pptx.ShapeType.roundRect, {
    x: 8.15,
    y: 1.55,
    w: 3.55,
    h: 2.35,
    rectRadius: 0.05,
    line: { color: toPptColor(palette.accent), transparency: 40, pt: 1.2 },
    fill: { color: toPptColor(palette.accent), transparency: 85 },
  });
  slide.addText("Idea fuerza", {
    x: 8.45,
    y: 1.92,
    w: 1.5,
    h: 0.3,
    color: toPptColor(palette.accent),
    fontFace: "Aptos",
    fontSize: 10.5,
    bold: true,
    margin: 0,
  });
  slide.addText(data.keyMessage, {
    x: 8.45,
    y: 2.25,
    w: 2.8,
    h: 1.25,
    color: toPptColor(palette.text),
    fontFace: "Aptos",
    fontSize: 16,
    bold: true,
    margin: 0,
  });

  slide.addShape(pptx.ShapeType.roundRect, {
    x: 8.15,
    y: 4.2,
    w: 3.55,
    h: 2.05,
    rectRadius: 0.05,
    line: { color: toPptColor(palette.border), transparency: 25, pt: 1 },
    fill: { color: toPptColor(palette.surface), transparency: 5 },
  });
  slide.addText("Sugerencia visual", {
    x: 8.45,
    y: 4.52,
    w: 2,
    h: 0.25,
    color: toPptColor(palette.accent),
    fontFace: "Aptos",
    fontSize: 10.5,
    bold: true,
    margin: 0,
  });
  slide.addText(data.visualIdea, {
    x: 8.45,
    y: 4.86,
    w: 2.85,
    h: 0.95,
    color: toPptColor(palette.text),
    fontFace: "Aptos",
    fontSize: 14,
    italic: true,
    margin: 0,
  });

  slide.addText(plan.sourceSummary, {
    x: 0.82,
    y: 7.02,
    w: 8,
    h: 0.22,
    color: toPptColor(palette.muted),
    fontFace: "Aptos",
    fontSize: 9,
    margin: 0,
  });
}

function addClosingSlide(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  plan: PresentationPlan,
  data: PresentationSlide,
  palette: { background: string; accent: string; text: string; muted: string; surface: string; border: string },
) {
  addBackground(pptx, slide, palette.background, palette.accent);

  slide.addText(data.title, {
    x: 0.9,
    y: 0.95,
    w: 6,
    h: 0.8,
    color: toPptColor(palette.text),
    fontFace: "Aptos Display",
    fontSize: 25,
    bold: true,
    margin: 0,
  });
  slide.addText(data.subtitle, {
    x: 0.92,
    y: 1.75,
    w: 6,
    h: 0.45,
    color: toPptColor(palette.muted),
    fontFace: "Aptos",
    fontSize: 14,
    margin: 0,
  });

  slide.addShape(pptx.ShapeType.roundRect, {
    x: 0.9,
    y: 2.45,
    w: 5.75,
    h: 3.8,
    rectRadius: 0.06,
    line: { color: toPptColor(palette.border), transparency: 30, pt: 1 },
    fill: { color: toPptColor(palette.surface), transparency: 5 },
  });
  slide.addText(data.keyMessage, {
    x: 1.2,
    y: 2.85,
    w: 5.1,
    h: 0.8,
    color: toPptColor(palette.text),
    fontFace: "Aptos",
    fontSize: 18,
    bold: true,
    margin: 0,
  });
  slide.addText(
    data.bullets.map((bullet) => `• ${bullet}`).join("\n"),
    {
      x: 1.2,
      y: 3.8,
      w: 4.95,
      h: 1.9,
      color: toPptColor(palette.text),
      fontFace: "Aptos",
      fontSize: 16,
      breakLine: false,
      paraSpaceAfter: 13,
      margin: 0,
    },
  );

  slide.addShape(pptx.ShapeType.roundRect, {
    x: 7.45,
    y: 1.45,
    w: 4.15,
    h: 4.8,
    rectRadius: 0.06,
    line: { color: toPptColor(palette.accent), transparency: 40, pt: 1.2 },
    fill: { color: toPptColor(palette.accent), transparency: 87 },
  });
  slide.addText("Decision recomendada", {
    x: 7.8,
    y: 2.1,
    w: 2.6,
    h: 0.3,
    color: toPptColor(palette.accent),
    fontFace: "Aptos",
    fontSize: 11,
    bold: true,
    margin: 0,
  });
  slide.addText(plan.objective, {
    x: 7.8,
    y: 2.55,
    w: 3.1,
    h: 1.1,
    color: toPptColor(palette.text),
    fontFace: "Aptos",
    fontSize: 19,
    bold: true,
    margin: 0,
  });
  slide.addText(data.visualIdea, {
    x: 7.8,
    y: 4.15,
    w: 3.1,
    h: 1,
    color: toPptColor(palette.text),
    fontFace: "Aptos",
    fontSize: 14,
    italic: true,
    margin: 0,
  });
}

export async function buildPresentationDeck(plan: PresentationPlan) {
  const palette = VISUAL_STYLE_MAP[plan.visualStyle];
  const pptx = new PptxGenJS();

  pptx.layout = "LAYOUT_WIDE";
  pptx.author = "slidegen-app";
  pptx.company = "slidegen-app";
  pptx.subject = plan.objective;
  pptx.title = plan.presentationTitle;
  pptx.theme = {
    headFontFace: "Aptos Display",
    bodyFontFace: "Aptos",
  };

  plan.slides.forEach((slideData, index) => {
    const slide = pptx.addSlide();
    slide.color = toPptColor(palette.text);

    if (index === 0) {
      addCoverSlide(pptx, slide, plan, slideData, palette);
    } else if (index === plan.slides.length - 1) {
      addClosingSlide(pptx, slide, plan, slideData, palette);
    } else {
      addContentSlide(pptx, slide, plan, slideData, index, palette);
    }

    if (slideData.speakerNotes.trim()) {
      slide.addNotes(slideData.speakerNotes);
    }
  });

  const rawOutput = await pptx.write({
    outputType: "nodebuffer",
    compression: true,
  });

  const buffer =
    rawOutput instanceof Uint8Array
      ? rawOutput
      : new Uint8Array(rawOutput as ArrayBuffer);

  const fileName = `${slugifyFilename(plan.presentationTitle) || "presentacion"}.pptx`;

  return { buffer, fileName };
}
