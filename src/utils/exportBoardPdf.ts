import { jsPDF } from "jspdf";
import type { BoardStep, KnowledgeSource, StudyLesson } from "../types";

function sanitizePdfText(input: string): string {
  return String(input || "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, "-")
    .replace(/→/g, "->")
    .replace(/⇒/g, "=>")
    .replace(/←/g, "<-")
    .replace(/≈/g, "~=")
    .replace(/≠/g, "!=")
    .replace(/≤/g, "<=")
    .replace(/≥/g, ">=")
    .replace(/±/g, "+/-")
    .replace(/×/g, "x")
    .replace(/÷/g, "/")
    .replace(/√/g, "sqrt")
    .replace(/∝/g, "~")
    .replace(/∞/g, "infinity")
    .replace(/°/g, " deg")
    .replace(/½/g, "1/2")
    .replace(/¼/g, "1/4")
    .replace(/¾/g, "3/4")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/⁰/g, "^0")
    .replace(/¹/g, "^1")
    .replace(/⁴/g, "^4")
    .replace(/⁵/g, "^5")
    .replace(/ⁿ/g, "^n")
    .replace(/₀/g, "_0")
    .replace(/₁/g, "_1")
    .replace(/₂/g, "_2")
    .replace(/₃/g, "_3")
    .replace(/⁺/g, "+")
    .replace(/⁻/g, "-")
    .replace(/ω/g, "w")
    .replace(/Ω/g, "Ohm")
    .replace(/π/g, "pi")
    .replace(/Δ/g, "Delta ")
    .replace(/θ/g, "theta")
    .replace(/α/g, "alpha")
    .replace(/β/g, "beta")
    .replace(/λ/g, "lambda")
    .replace(/μ/g, "mu")
    .replace(/σ/g, "sigma")
    .replace(/∑/g, "Sum ")
    .replace(/∀/g, "for all ")
    .replace(/∈/g, " in ")
    .replace(/ℤ/g, "Z")
    .replace(/∧/g, " AND ")
    .replace(/•/g, "*")
    .replace(/·/g, " | ")
    .replace(/[^\x20-\x7E\n\r\t]/g, "");
}

function slugifyFilename(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || "lumen-study-sheet";
}

export function exportLessonToPdf(
  lesson: StudyLesson,
  subjectName: string,
  sources: KnowledgeSource[] = []
): string {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageW = doc.internal.pageSize.getWidth(); // 210
  const pageH = doc.internal.pageSize.getHeight(); // 297
  const marginX = 18;
  const contentW = pageW - marginX * 2; // 174
  const bottomLimit = pageH - 20;

  let y = 20;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      doc.addPage();
      y = 20;
    }
  };

  // Document Header
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(29, 78, 216); // Cobalt #1D4ED8
  doc.text(
    sanitizePdfText(`LUMEN STUDY SHEET  |  ${subjectName.toUpperCase()}`),
    marginX,
    y
  );
  y += 6.5;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.setTextColor(28, 25, 23); // Charcoal #1C1917
  const titleLines = doc.splitTextToSize(sanitizePdfText(lesson.title), contentW);
  doc.text(titleLines, marginX, y);
  y += titleLines.length * 8 + 1;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(107, 100, 92);
  const dateStr = new Date().toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  doc.text(sanitizePdfText(`Prepared for offline study  |  ${dateStr}`), marginX, y);
  y += 4;

  doc.setDrawColor(29, 78, 216);
  doc.setLineWidth(0.6);
  doc.line(marginX, y, pageW - marginX, y);
  y += 9;

  const steps: BoardStep[] =
    lesson.boardSteps && lesson.boardSteps.length > 0
      ? lesson.boardSteps
      : [
          {
            type: "heading",
            text: lesson.title,
            voice: "",
          },
          {
            type: "bullet",
            items: lesson.rawNotes
              .split(/\n+/)
              .map((l) => l.trim())
              .filter(Boolean),
            voice: "",
          },
        ];

  for (const step of steps) {
    if (step.type === "heading") {
      const hLines = doc.splitTextToSize(sanitizePdfText(step.text), contentW);
      const needed = (step.tag ? 5 : 0) + hLines.length * 6.5 + 6;
      ensureSpace(needed);

      if (step.tag) {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8.5);
        doc.setTextColor(107, 100, 92);
        doc.text(sanitizePdfText(step.tag.toUpperCase()), marginX, y);
        y += 4.5;
      }

      doc.setFont("helvetica", "bold");
      doc.setFontSize(14.5);
      doc.setTextColor(29, 78, 216);
      doc.text(hLines, marginX, y);
      y += hLines.length * 6.2;

      doc.setDrawColor(217, 72, 43); // Vermilion underline
      doc.setLineWidth(0.45);
      doc.line(marginX, y, marginX + Math.min(72, contentW), y);
      y += 6.5;
    } else if (step.type === "bullet") {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10.8);
      doc.setTextColor(28, 25, 23);

      for (const item of step.items || []) {
        const lines = doc.splitTextToSize(sanitizePdfText(item), contentW - 8);
        ensureSpace(lines.length * 5.2 + 3);
        doc.setFillColor(29, 78, 216);
        doc.circle(marginX + 2, y - 1.2, 0.9, "F");
        doc.text(lines, marginX + 6.5, y);
        y += lines.length * 5.2 + 2.5;
      }
      y += 2;
    } else if (step.type === "formula") {
      const eqLines = doc.splitTextToSize(sanitizePdfText(step.equation), contentW - 12);
      const noteLines = step.keyNote
        ? doc.splitTextToSize(sanitizePdfText(step.keyNote), contentW - 12)
        : [];
      const boxH = 11 + eqLines.length * 5.5 + (noteLines.length ? noteLines.length * 4.8 + 2 : 0);

      ensureSpace(boxH + 5);
      doc.setFillColor(244, 247, 254);
      doc.setDrawColor(29, 78, 216);
      doc.setLineWidth(0.35);
      doc.roundedRect(marginX, y, contentW, boxH, 2.5, 2.5, "FD");

      let innerY = y + 5.5;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(29, 78, 216);
      doc.text(sanitizePdfText((step.label || "KEY RULE").toUpperCase()), marginX + 5, innerY);
      innerY += 5.5;

      doc.setFont("courier", "bold");
      doc.setFontSize(11);
      doc.setTextColor(28, 25, 23);
      doc.text(eqLines, marginX + 5, innerY);
      innerY += eqLines.length * 5.5;

      if (noteLines.length) {
        doc.setFont("helvetica", "italic");
        doc.setFontSize(9.5);
        doc.setTextColor(87, 83, 78);
        doc.text(noteLines, marginX + 5, innerY + 1);
      }

      y += boxH + 6;
    } else if (step.type === "worked-example") {
      const givenLines = doc.splitTextToSize(
        sanitizePdfText(`Given: ${step.given}`),
        contentW - 10
      );
      const stepLinesList = (step.steps || []).map((st, idx) =>
        doc.splitTextToSize(sanitizePdfText(`${idx + 1}. ${st}`), contentW - 14)
      );
      const ansLines = doc.splitTextToSize(
        sanitizePdfText(`Answer: ${step.answer}`),
        contentW - 10
      );

      const totalStepsH = stepLinesList.reduce((acc, l) => acc + l.length * 5 + 1.5, 0);
      const boxH =
        12 +
        givenLines.length * 5 +
        totalStepsH +
        ansLines.length * 5.5 +
        6;

      ensureSpace(boxH + 5);
      doc.setFillColor(255, 252, 245);
      doc.setDrawColor(217, 72, 43);
      doc.setLineWidth(0.35);
      doc.roundedRect(marginX, y, contentW, boxH, 2.5, 2.5, "FD");

      let innerY = y + 5.5;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.setTextColor(217, 72, 43);
      doc.text(
        sanitizePdfText(`WORKED EXAMPLE: ${step.title}`),
        marginX + 5,
        innerY
      );
      innerY += 5.5;

      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(28, 25, 23);
      doc.text(givenLines, marginX + 5, innerY);
      innerY += givenLines.length * 5 + 1.5;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(9.8);
      for (const sLines of stepLinesList) {
        doc.text(sLines, marginX + 8, innerY);
        innerY += sLines.length * 5 + 1.5;
      }

      doc.setDrawColor(227, 221, 209);
      doc.line(marginX + 5, innerY, marginX + contentW - 5, innerY);
      innerY += 4.5;

      doc.setFont("helvetica", "bold");
      doc.setFontSize(10.5);
      doc.setTextColor(217, 72, 43);
      doc.text(ansLines, marginX + 5, innerY);

      y += boxH + 6;
    } else if (step.type === "diagram") {
      if (step.kind === "graph" && step.curvePoints?.points?.length) {
        const boxH = 56;
        ensureSpace(boxH + 6);
        doc.setFillColor(252, 250, 247);
        doc.setDrawColor(227, 221, 209);
        doc.setLineWidth(0.35);
        doc.roundedRect(marginX, y, contentW, boxH, 2.5, 2.5, "FD");

        doc.setFont("helvetica", "bold");
        doc.setFontSize(10.5);
        doc.setTextColor(29, 78, 216);
        doc.text(sanitizePdfText(step.title), marginX + 5, y + 6.5);

        if (step.caption) {
          doc.setFont("helvetica", "normal");
          doc.setFontSize(8.5);
          doc.setTextColor(107, 100, 92);
          doc.text(sanitizePdfText(step.caption), marginX + 5, y + 11.5);
        }

        const pts = step.curvePoints.points;
        const minX = Math.min(...pts.map((p) => p[0]));
        const maxX = Math.max(...pts.map((p) => p[0])) || 1;
        const minY = Math.min(...pts.map((p) => p[1]), -10);
        const maxY = Math.max(...pts.map((p) => p[1]), 10);

        const gx0 = marginX + 16;
        const gxW = contentW - 28;
        const gyTop = y + 16;
        const gyH = 32;

        const mapX = (vx: number) => gx0 + ((vx - minX) / (maxX - minX || 1)) * gxW;
        const mapY = (vy: number) => gyTop + gyH - ((vy - minY) / (maxY - minY || 1)) * gyH;
        const zeroY = mapY(0);

        // Axes
        doc.setDrawColor(168, 159, 145);
        doc.setLineWidth(0.3);
        doc.line(gx0, gyTop, gx0, gyTop + gyH);
        doc.line(gx0, zeroY, gx0 + gxW, zeroY);

        doc.setFont("courier", "normal");
        doc.setFontSize(7.5);
        doc.setTextColor(107, 100, 92);
        doc.text(sanitizePdfText(step.curvePoints.yLabel), marginX + 5, gyTop + 3);
        doc.text(sanitizePdfText(step.curvePoints.xLabel), gx0 + gxW - 14, zeroY + 4);

        // Curve polyline
        doc.setDrawColor(29, 78, 216);
        doc.setLineWidth(0.75);
        for (let i = 0; i < pts.length - 1; i++) {
          doc.line(
            mapX(pts[i][0]),
            mapY(pts[i][1]),
            mapX(pts[i + 1][0]),
            mapY(pts[i + 1][1])
          );
        }

        const peak = pts.reduce((b, c) => (c[1] > b[1] ? c : b), pts[0]);
        doc.setFillColor(217, 72, 43);
        doc.circle(mapX(peak[0]), mapY(peak[1]), 1.3, "F");
        if (step.curvePoints.highlightLabel) {
          doc.setFont("helvetica", "bold");
          doc.setFontSize(8);
          doc.setTextColor(217, 72, 43);
          doc.text(
            sanitizePdfText(step.curvePoints.highlightLabel),
            mapX(peak[0]) + 2.5,
            mapY(peak[1]) - 1.5
          );
        }

        y += boxH + 6;
      } else if (step.nodes && step.nodes.length > 0) {
        const nodes = step.nodes;
        const cols = Math.min(4, nodes.length);
        const gap = 5;
        const nodeW = (contentW - 10 - gap * (cols - 1)) / cols;
        const rows = Math.ceil(nodes.length / cols);
        const nodeH = 19;
        const boxH = 16 + rows * nodeH + (rows - 1) * 4;

        ensureSpace(boxH + 6);
        doc.setFillColor(252, 250, 247);
        doc.setDrawColor(227, 221, 209);
        doc.setLineWidth(0.35);
        doc.roundedRect(marginX, y, contentW, boxH, 2.5, 2.5, "FD");

        doc.setFont("helvetica", "bold");
        doc.setFontSize(10.5);
        doc.setTextColor(29, 78, 216);
        doc.text(sanitizePdfText(step.title), marginX + 5, y + 6.5);

        if (step.caption) {
          doc.setFont("helvetica", "normal");
          doc.setFontSize(8.5);
          doc.setTextColor(107, 100, 92);
          doc.text(sanitizePdfText(step.caption), marginX + 5, y + 11);
        }

        nodes.forEach((node, nIdx) => {
          const r = Math.floor(nIdx / cols);
          const c = nIdx % cols;
          const nx = marginX + 5 + c * (nodeW + gap);
          const ny = y + 14 + r * (nodeH + 4);

          doc.setFillColor(255, 255, 255);
          doc.setDrawColor(29, 78, 216);
          doc.setLineWidth(0.3);
          doc.roundedRect(nx, ny, nodeW, nodeH, 1.8, 1.8, "FD");

          doc.setFont("helvetica", "bold");
          doc.setFontSize(8.8);
          doc.setTextColor(29, 78, 216);
          const lblLines = doc.splitTextToSize(sanitizePdfText(node.label), nodeW - 4);
          doc.text(lblLines.slice(0, 2), nx + 2.5, ny + 5.5);

          if (node.detail) {
            doc.setFont("helvetica", "normal");
            doc.setFontSize(7.8);
            doc.setTextColor(68, 64, 60);
            const detLines = doc.splitTextToSize(sanitizePdfText(node.detail), nodeW - 4);
            doc.text(detLines.slice(0, 2), nx + 2.5, ny + 11.5);
          }

          if (c < cols - 1 && nIdx < nodes.length - 1) {
            const ax1 = nx + nodeW + 0.8;
            const ax2 = nx + nodeW + gap - 0.8;
            const ay = ny + nodeH / 2;
            doc.setDrawColor(29, 78, 216);
            doc.setLineWidth(0.4);
            doc.line(ax1, ay, ax2, ay);
            doc.line(ax2 - 1.2, ay - 1.1, ax2, ay);
            doc.line(ax2 - 1.2, ay + 1.1, ax2, ay);
          }
        });

        y += boxH + 6;
      }
    } else if (step.type === "table") {
      const headers = step.headers || [];
      const rows = step.rows || [];
      const colCount = Math.max(1, headers.length);
      const colW = contentW / colCount;

      const headerH = 8.5;
      ensureSpace(headerH + 14);

      doc.setFillColor(242, 236, 225);
      doc.setDrawColor(214, 207, 194);
      doc.setLineWidth(0.3);
      doc.rect(marginX, y, contentW, headerH, "FD");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.setTextColor(29, 78, 216);
      headers.forEach((h, i) => {
        const hTxt = doc.splitTextToSize(sanitizePdfText(h), colW - 4);
        doc.text(hTxt[0] || "", marginX + i * colW + 2.5, y + 5.7);
      });
      y += headerH;

      for (const row of rows) {
        const cellWrapped = row.map((cell) =>
          doc.splitTextToSize(sanitizePdfText(cell), colW - 4)
        );
        const maxLines = Math.max(1, ...cellWrapped.map((l) => l.length));
        const rowH = maxLines * 4.5 + 4;
        ensureSpace(rowH + 2);

        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(227, 221, 209);
        doc.rect(marginX, y, contentW, rowH, "FD");

        cellWrapped.forEach((lines, cIdx) => {
          doc.setFont("helvetica", cIdx === 0 ? "bold" : "normal");
          doc.setFontSize(8.8);
          doc.setTextColor(28, 25, 23);
          doc.text(lines, marginX + cIdx * colW + 2.5, y + 5);
        });

        y += rowH;
      }
      y += 6;
    } else if (step.type === "callout") {
      const cLines = doc.splitTextToSize(sanitizePdfText(step.text), contentW - 10);
      const boxH = 11 + cLines.length * 5.2;
      ensureSpace(boxH + 5);

      doc.setFillColor(254, 249, 231);
      doc.setDrawColor(217, 119, 6);
      doc.setLineWidth(0.35);
      doc.roundedRect(marginX, y, contentW, boxH, 2.5, 2.5, "FD");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(180, 83, 9);
      doc.text(
        sanitizePdfText((step.title || "TAKEAWAY").toUpperCase()),
        marginX + 5,
        y + 5.5
      );

      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.setTextColor(28, 25, 23);
      doc.text(cLines, marginX + 5, y + 10.5);

      y += boxH + 6;
    } else if (step.type === "question") {
      const promptLines = doc.splitTextToSize(sanitizePdfText(step.prompt), contentW - 10);
      const optLinesList = (step.options || []).map((opt, idx) =>
        doc.splitTextToSize(
          sanitizePdfText(`${String.fromCharCode(65 + idx)}. ${opt}`),
          contentW - 14
        )
      );
      const ansLetter = String.fromCharCode(65 + (step.correctIndex ?? 0));
      const ansText = sanitizePdfText(
        `Answer: ${ansLetter}. ${step.options?.[step.correctIndex] || ""} - ${step.explanation}`
      );
      const ansLines = doc.splitTextToSize(ansText, contentW - 10);

      const optsH = optLinesList.reduce((acc, l) => acc + l.length * 4.6 + 1.2, 0);
      const boxH =
        13 + promptLines.length * 5 + optsH + 4 + ansLines.length * 4.6 + 4;

      ensureSpace(boxH + 6);
      doc.setFillColor(248, 250, 255);
      doc.setDrawColor(29, 78, 216);
      doc.setLineWidth(0.35);
      doc.roundedRect(marginX, y, contentW, boxH, 2.5, 2.5, "FD");

      let innerY = y + 5.5;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(29, 78, 216);
      const headerTxt = step.sourceRef
        ? `PRACTICE CHECK  |  FROM ${step.sourceRef.toUpperCase()}`
        : "PRACTICE CHECK";
      doc.text(sanitizePdfText(headerTxt), marginX + 5, innerY);
      innerY += 5.5;

      doc.setFont("helvetica", "bold");
      doc.setFontSize(10.2);
      doc.setTextColor(28, 25, 23);
      doc.text(promptLines, marginX + 5, innerY);
      innerY += promptLines.length * 5 + 2;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(9.4);
      for (const oLines of optLinesList) {
        doc.text(oLines, marginX + 8, innerY);
        innerY += oLines.length * 4.6 + 1.2;
      }

      doc.setDrawColor(214, 224, 248);
      doc.line(marginX + 5, innerY + 0.5, marginX + contentW - 5, innerY + 0.5);
      innerY += 4.5;

      doc.setFont("helvetica", "italic");
      doc.setFontSize(9);
      doc.setTextColor(21, 128, 61);
      doc.text(ansLines, marginX + 5, innerY);

      y += boxH + 6;
    }
  }

  // Optional Knowledge Base Sources Appendix
  const enabledSources = sources.filter((s) => s.enabled);
  if (enabledSources.length > 0) {
    ensureSpace(18 + enabledSources.length * 6);
    y += 3;
    doc.setDrawColor(227, 221, 209);
    doc.setLineWidth(0.3);
    doc.line(marginX, y, pageW - marginX, y);
    y += 6;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(29, 78, 216);
    doc.text("Sources Used in This Study Sheet", marginX, y);
    y += 5.5;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.8);
    doc.setTextColor(87, 83, 78);
    for (const src of enabledSources) {
      const line = sanitizePdfText(
        `* [${src.kind.toUpperCase()}] ${src.title}${src.url ? ` - ${src.url}` : ""}`
      );
      const wrapped = doc.splitTextToSize(line, contentW);
      ensureSpace(wrapped.length * 4.5 + 2);
      doc.text(wrapped, marginX, y);
      y += wrapped.length * 4.5 + 1.5;
    }
  }

  // Page Footers
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(120, 113, 108);
    doc.text(
      sanitizePdfText(`${subjectName}  |  ${lesson.title}`),
      marginX,
      pageH - 10
    );
    doc.text(`Page ${p} of ${totalPages}`, pageW - marginX, pageH - 10, {
      align: "right",
    });
  }

  const filename = `${slugifyFilename(lesson.title)}.pdf`;
  doc.save(filename);
  return filename;
}
