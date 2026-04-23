import PptxGenJS from "pptxgenjs";

import type { PresentationPlan, PresentationSlide } from "@/lib/presentation-types";
import { VISUAL_STYLE_MAP, slugifyFilename } from "@/lib/presentation-utils";

type DeckPalette = {
  background: string;
  accent: string;
  text: string;
  muted: string;
  surface: string;
  border: string;
};

function toPptColor(color: string) {
  return color.replace("#", "");
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function getHeadlineFontSize(text: string, maxSize: number, minSize: number) {
  const length = text.trim().length;

  if (length > 95) {
    return minSize;
  }
  if (length > 78) {
    return clamp(maxSize - 4, minSize, maxSize);
  }
  if (length > 62) {
    return clamp(maxSize - 3, minSize, maxSize);
  }
  if (length > 46) {
    return clamp(maxSize - 2, minSize, maxSize);
  }
  if (length > 34) {
    return clamp(maxSize - 1, minSize, maxSize);
  }

  return maxSize;
}

function getSupportFontSize(text: string, maxSize: number, minSize: number) {
  const length = text.trim().length;

  if (length > 360) {
    return minSize;
  }
  if (length > 280) {
    return clamp(maxSize - 4, minSize, maxSize);
  }
  if (length > 220) {
    return clamp(maxSize - 3, minSize, maxSize);
  }
  if (length > 160) {
    return clamp(maxSize - 2, minSize, maxSize);
  }
  if (length > 95) {
    return clamp(maxSize - 1, minSize, maxSize);
  }

  return maxSize;
}

function buildBulletText(bullets: string[]) {
  return bullets.map((bullet) => `• ${bullet}`).join("\n");
}

function getBulletLayout(bullets: string[]) {
  const totalChars = bullets.reduce((sum, bullet) => sum + bullet.length, 0);
  const longest = bullets.reduce((max, bullet) => Math.max(max, bullet.length), 0);

  if (bullets.length >= 8 || totalChars > 900 || longest > 170) {
    return { fontSize: 10.5, paraSpaceAfter: 3 };
  }

  if (bullets.length >= 7 || totalChars > 760 || longest > 145) {
    return { fontSize: 11.5, paraSpaceAfter: 4 };
  }

  if (bullets.length >= 6 || totalChars > 620 || longest > 125) {
    return { fontSize: 12.5, paraSpaceAfter: 5 };
  }

  if (bullets.length >= 5 || totalChars > 500 || longest > 105) {
    return { fontSize: 13.5, paraSpaceAfter: 6 };
  }

  if (bullets.length >= 4 || totalChars > 360 || longest > 82) {
    return { fontSize: 14.5, paraSpaceAfter: 8 };
  }

  return { fontSize: 15.5, paraSpaceAfter: 10 };
}

function getBulletColumns(bullets: string[]) {
  const totalChars = bullets.reduce((sum, bullet) => sum + bullet.length, 0);

  if (bullets.length < 7 && totalChars < 780) {
    return [bullets];
  }

  const midpoint = Math.ceil(bullets.length / 2);
  return [bullets.slice(0, midpoint), bullets.slice(midpoint)];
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
    x: 12.08,
    y: 0,
    w: 1.25,
    h: 7.5,
    line: { color: toPptColor(accent), transparency: 100 },
    fill: { color: toPptColor(accent), transparency: 92 },
  });
}

function addTextFit(
  slide: PptxGenJS.Slide,
  text: string,
  options: Record<string, unknown>,
) {
  slide.addText(text, {
    margin: 0,
    fit: "shrink",
    shrinkText: true,
    valign: "top",
    ...options,
  });
}

function addBulletCard(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  bullets: string[],
  palette: DeckPalette,
  x: number,
  y: number,
  w: number,
  h: number,
  fillTransparency = 8,
) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w,
    h,
    rectRadius: 0.05,
    line: { color: toPptColor(palette.border), transparency: 28, pt: 1 },
    fill: { color: toPptColor(palette.surface), transparency: fillTransparency },
  });

  const columns = getBulletColumns(bullets);
  const layout = getBulletLayout(bullets);

  if (columns.length === 1) {
    addTextFit(slide, buildBulletText(columns[0] ?? []), {
      x: x + 0.28,
      y: y + 0.28,
      w: w - 0.56,
      h: h - 0.42,
      color: toPptColor(palette.text),
      fontFace: "Aptos",
      fontSize: layout.fontSize,
      breakLine: false,
      paraSpaceAfter: layout.paraSpaceAfter,
    });
    return;
  }

  const gutter = 0.36;
  const columnWidth = (w - gutter - 0.56) / 2;

  addTextFit(slide, buildBulletText(columns[0] ?? []), {
    x: x + 0.28,
    y: y + 0.28,
    w: columnWidth,
    h: h - 0.42,
    color: toPptColor(palette.text),
    fontFace: "Aptos",
    fontSize: layout.fontSize,
    breakLine: false,
    paraSpaceAfter: layout.paraSpaceAfter,
  });
  addTextFit(slide, buildBulletText(columns[1] ?? []), {
    x: x + 0.28 + columnWidth + gutter,
    y: y + 0.28,
    w: columnWidth,
    h: h - 0.42,
    color: toPptColor(palette.text),
    fontFace: "Aptos",
    fontSize: layout.fontSize,
    breakLine: false,
    paraSpaceAfter: layout.paraSpaceAfter,
  });
}

function addCoverSlide(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  plan: PresentationPlan,
  data: PresentationSlide,
  palette: DeckPalette,
) {
  addBackground(pptx, slide, palette.background, palette.accent);

  slide.addShape(pptx.ShapeType.ellipse, {
    x: 8.85,
    y: 0.95,
    w: 3.15,
    h: 3.15,
    line: { color: toPptColor(palette.accent), transparency: 100 },
    fill: { color: toPptColor(palette.accent), transparency: 80 },
  });
  slide.addShape(pptx.ShapeType.ellipse, {
    x: 9.6,
    y: 3.8,
    w: 2.25,
    h: 2.25,
    line: { color: toPptColor(palette.surface), transparency: 100 },
    fill: { color: toPptColor(palette.surface), transparency: 10 },
  });

  addTextFit(slide, plan.presentationTitle, {
    x: 0.88,
    y: 0.95,
    w: 7.95,
    h: 1.5,
    color: toPptColor(palette.text),
    fontFace: "Aptos Display",
    fontSize: getHeadlineFontSize(plan.presentationTitle, 28, 20),
    bold: true,
  });
  addTextFit(slide, plan.presentationSubtitle, {
    x: 0.92,
    y: 2.28,
    w: 7.4,
    h: 0.62,
    color: toPptColor(palette.muted),
    fontFace: "Aptos",
    fontSize: 15,
  });

  if (data.keyMessage.trim()) {
    addTextFit(slide, data.keyMessage, {
      x: 0.92,
      y: 3.08,
      w: 7.15,
      h: 0.88,
      color: toPptColor(palette.text),
      fontFace: "Aptos",
      fontSize: getSupportFontSize(data.keyMessage, 18, 14),
      bold: true,
    });
  }

  if (data.bullets.length > 0) {
    addBulletCard(pptx, slide, data.bullets, palette, 0.9, 4.2, 7.55, 2.1, 10);
  }

  if (plan.objective.trim()) {
    slide.addShape(pptx.ShapeType.roundRect, {
      x: 8.08,
      y: 5.1,
      w: 3.8,
      h: 1.1,
      rectRadius: 0.06,
      line: { color: toPptColor(palette.border), transparency: 20, pt: 1 },
      fill: { color: toPptColor(palette.surface), transparency: 10 },
    });
    addTextFit(slide, plan.objective, {
      x: 8.33,
      y: 5.34,
      w: 3.3,
      h: 0.66,
      color: toPptColor(palette.text),
      fontFace: "Aptos",
      fontSize: getSupportFontSize(plan.objective, 13.5, 11),
      italic: true,
      align: "right",
    });
  }
}

function addContentSlide(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  data: PresentationSlide,
  index: number,
  palette: DeckPalette,
) {
  addBackground(pptx, slide, palette.background, palette.accent);

  addTextFit(slide, `${String(index + 1).padStart(2, "0")}`, {
    x: 0.82,
    y: 0.52,
    w: 0.72,
    h: 0.28,
    color: toPptColor(palette.accent),
    fontFace: "Aptos",
    fontSize: 12,
    bold: true,
  });
  addTextFit(slide, data.title, {
    x: 0.82,
    y: 0.82,
    w: 10.55,
    h: 0.72,
    color: toPptColor(palette.text),
    fontFace: "Aptos Display",
    fontSize: getHeadlineFontSize(data.title, 23, 17),
    bold: true,
  });

  const subtitleHeight = data.subtitle.trim() ? 0.42 : 0;

  if (data.subtitle.trim()) {
    addTextFit(slide, data.subtitle, {
      x: 0.84,
      y: 1.48,
      w: 10.45,
      h: 0.42,
      color: toPptColor(palette.muted),
      fontFace: "Aptos",
      fontSize: 13,
    });
  }

  const hasKeyMessage = Boolean(data.keyMessage.trim());
  const keyBoxY = subtitleHeight > 0 ? 2.02 : 1.72;
  const contentY = hasKeyMessage ? keyBoxY + 0.88 : 2.05;
  const contentH = hasKeyMessage ? 3.92 : 4.7;

  if (hasKeyMessage) {
    slide.addShape(pptx.ShapeType.roundRect, {
      x: 0.82,
      y: keyBoxY,
      w: 10.55,
      h: 0.68,
      rectRadius: 0.04,
      line: { color: toPptColor(palette.accent), transparency: 40, pt: 1 },
      fill: { color: toPptColor(palette.accent), transparency: 86 },
    });
    addTextFit(slide, data.keyMessage, {
      x: 1.05,
      y: keyBoxY + 0.17,
      w: 10.05,
      h: 0.28,
      color: toPptColor(palette.text),
      fontFace: "Aptos",
      fontSize: getSupportFontSize(data.keyMessage, 14, 11.5),
      bold: true,
    });
  }

  addBulletCard(
    pptx,
    slide,
    data.bullets.length > 0 ? data.bullets : [data.keyMessage],
    palette,
    0.82,
    contentY,
    10.55,
    contentH,
  );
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
    } else {
      addContentSlide(pptx, slide, slideData, index, palette);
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
