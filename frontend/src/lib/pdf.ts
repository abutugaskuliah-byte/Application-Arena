/** Penulis PDF minimal (JPEG DCTDecode) tanpa library pihak ketiga. */

export type PdfPage = 'strip' | 'a6' | 'a4';

export interface PdfInput {
  jpeg: Uint8Array;
  imageWidth: number;
  imageHeight: number;
  page: PdfPage;
  copies: number;
  title: string;
}

interface Rect {
  pageWidth: number;
  pageHeight: number;
  placements: Array<{ x: number; y: number; width: number; height: number }>;
}

const A6: [number, number] = [297.64, 419.53];
const A4: [number, number] = [595.28, 841.89];

export function planPages(input: PdfInput): Rect[] {
  const { imageWidth, imageHeight, page, copies } = input;
  const aspect = imageWidth / imageHeight;
  if (page === 'strip') {
    const width = (imageWidth / 300) * 72;
    const height = (imageHeight / 300) * 72;
    return [{ pageWidth: width + 6, pageHeight: height + 6, placements: [{ x: 3, y: 3, width, height }] }];
  }
  if (page === 'a6') {
    const margin = 10;
    const availableW = A6[0] - margin * 2;
    const availableH = A6[1] - margin * 2;
    const height = Math.min(availableH, availableW / aspect);
    const width = height * aspect;
    return [
      {
        pageWidth: A6[0],
        pageHeight: A6[1],
        placements: [
          { x: (A6[0] - width) / 2, y: (A6[1] - height) / 2, width, height },
        ],
      },
    ];
  }
  // A4: beberapa strip dalam satu halaman bila muat.
  const margin = 18;
  const usableW = A4[0] - margin * 2;
  const usableH = A4[1] - margin * 2;
  let columns = Math.max(1, copies);
  let rows = Math.ceil(copies / columns);
  while (columns > 1) {
    const cellW = usableW / columns;
    const cellH = usableH / rows;
    if (Math.min(cellW / aspect, cellH) * aspect >= 70) break;
    columns -= 1;
    rows = Math.ceil(copies / columns);
  }
  const cellW = usableW / columns;
  const cellH = usableH / rows;
  const height = Math.min(cellH * 0.94, (cellW * 0.94) / aspect);
  const width = height * aspect;
  const placements: Rect['placements'] = [];
  for (let i = 0; i < copies; i += 1) {
    const col = i % columns;
    const row = Math.floor(i / columns);
    const x = margin + col * cellW + (cellW - width) / 2;
    const y = A4[1] - margin - (row + 1) * cellH + (cellH - height) / 2;
    placements.push({ x, y, width, height });
  }
  return [{ pageWidth: A4[0], pageHeight: A4[1], placements }];
}

function escapeText(text: string): string {
  return text.replace(/[\\()]/g, (match) => `\\${match}`);
}

function toLatin1(bytes: Uint8Array): string {
  let result = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    result += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return result;
}

export function buildPdf(input: PdfInput): Blob {
  const pages = planPages(input);
  const objects: string[] = [];
  const push = (content: string) => {
    objects.push(content);
    return objects.length;
  };

  const imageObjectId = 4;
  const pageIds: number[] = [];

  // 1: Catalog, 2: Pages, 3: Font, 4: Image, lalu halaman & konten.
  const catalogId = push(''); // placeholder
  const pagesId = push('');
  const fontId = push(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  );
  const imageBytes = toLatin1(input.jpeg);
  const imageObj = push(
    `<< /Type /XObject /Subtype /Image /Width ${input.imageWidth} /Height ${input.imageHeight}` +
      ` /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${input.jpeg.length} >>\nstream\n${imageBytes}\nendstream`,
  );
  if (imageObj !== imageObjectId) {
    throw new Error('Urutan objek PDF tidak sesuai');
  }

  pages.forEach((page, index) => {
    const commands: string[] = [];
    page.placements.forEach((item) => {
      commands.push(`q ${item.width.toFixed(2)} 0 0 ${item.height.toFixed(2)} ${item.x.toFixed(2)} ${item.y.toFixed(2)} cm /Im0 Do Q`);
    });
    commands.push(
      `BT /F1 8 Tf 0.35 0.28 0.24 rg ${(page.pageWidth / 2 - 60).toFixed(2)} 8 Td (${escapeText(
        `${input.title} - halaman ${index + 1}`,
      )}) Tj ET`,
    );
    const content = commands.join('\n');
    const contentId = push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    const pageId = push(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${page.pageWidth.toFixed(2)} ${page.pageHeight.toFixed(2)}]` +
        ` /Resources << /XObject << /Im0 ${imageObj} 0 R >> /Font << /F1 ${fontId} 0 R >> >>` +
        ` /Contents ${contentId} 0 R >>`,
    );
    pageIds.push(pageId);
  });

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  let pdf = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets: number[] = [];
  objects.forEach((content, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${content}\nendobj\n`;
  });
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach((offset) => {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i += 1) bytes[i] = pdf.charCodeAt(i) & 0xff;
  return new Blob([bytes], { type: 'application/pdf' });
}
