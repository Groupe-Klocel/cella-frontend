/**
CELLA Frontend
Website and Mobile templates that can be used to communicate
with CELLA WMS APIs.
Copyright (C) 2023 KLOCEL <contact@klocel.com>

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU General Public License for more details.

You should have received a copy of the GNU General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.
**/

// The files of the document history (documentHistory.binaryDocument): decoding, kind detection,
// ZPL label rendering and download. Used by the preview (list modal, detail page) and by every
// download button of the document-histories screens. Browser only: call it from handlers/effects.
//
// binaryDocument is base64: usually bare, sometimes a whole `data:<mime>;base64,…` URI (older
// rows). documentType is free text, not a MIME type (rbo_pdf, rml, zpl, txt, application/pdf,
// image/png, xlsx, '' …), so the kind is read first from the file's own signature (%PDF, PNG,
// JPEG, GIF, WebP), then from documentType and the extension of documentName.
//
// ZPL labels are rendered by the ZPL preview of CELLA, the KloShip renderer that generateDocument
// uses with zplPdfRenderingEngine: KLOSHIP — no longer by the public Labelary API, which the
// download used to call. Three things the former download got wrong, fixed for the preview and
// the download alike:
//  - the size: the renderer draws on the label size it is given, and the former fixed 4x6" cut
//    every longer label (^LL1600 at 8 dpmm is 7.87"). The size is now read from the ZPL and is
//    never smaller than 4x6": no label loses anything it used to show;
//  - the encoding: the ZPL was posted as an atob() string, re-encoded as UTF-8 by fetch
//    ("ExpÃ©diteur" on ^CI28 labels). It is now decoded as text first (UTF-8, or Windows-1252);
//  - data URIs: atob() threw on them and the download did nothing.

export type DocumentKind = 'pdf' | 'zpl' | 'image' | 'text' | 'other';

/** The documentHistory fields this file reads (list row or detail record). */
export interface DocumentFileSource {
    binaryDocument?: string | null;
    documentName?: string | null;
    documentType?: string | null;
}

export interface DocumentFile {
    bytes: Uint8Array;
    kind: DocumentKind;
    /** MIME type to give the Blob (preview and download) */
    mimeType: string;
    fileName: string;
}

// #region decoding

const DATA_URI = /^data:([^;,]*)((?:;[^;,]*)*),/i;

// how much of the file the kind detection reads: enough for every signature and for the first
// ZPL command, small enough to run on each list row at each render (1024 base64 chars = 768 B)
const HEAD_BASE64_LENGTH = 1024;

type RawDocument = { payload: string; isBase64: boolean; mimeType?: string };

const splitDataUri = (binaryDocument: string): RawDocument => {
    const value = binaryDocument.trim();
    const match = DATA_URI.exec(value);
    if (!match) return { payload: value, isBase64: true };
    return {
        payload: value.slice(match[0].length),
        isBase64: /;base64/i.test(match[2]),
        mimeType: match[1] ? match[1].toLowerCase() : undefined
    };
};

const binaryStringToBytes = (binary: string): Uint8Array => {
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
};

const decodePayload = (raw: RawDocument, base64Length?: number): Uint8Array => {
    if (raw.isBase64) {
        // whitespace and the URL-safe alphabet are tolerated; an invalid payload falls back
        // to its own text below. For a head, only the start is cleaned (twice the length
        // leaves room for line breaks): the rest of a large document is never scanned.
        const payload =
            base64Length !== undefined ? raw.payload.slice(0, base64Length * 2) : raw.payload;
        let base64 = payload.replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/');
        if (base64Length !== undefined && base64.length > base64Length) {
            base64 = base64.slice(0, base64Length - (base64Length % 4));
        }
        try {
            return binaryStringToBytes(atob(base64));
        } catch {
            // not base64: the document was stored as plain text
        }
    }
    let text = raw.payload;
    try {
        text = raw.isBase64 ? text : decodeURIComponent(text);
    } catch {
        // keep the payload as it is
    }
    const bytes = new TextEncoder().encode(text);
    return base64Length !== undefined ? bytes.subarray(0, (base64Length / 4) * 3) : bytes;
};

/** Text of a document: UTF-8, or Windows-1252 when the bytes are not valid UTF-8. */
export const decodeDocumentText = (bytes: Uint8Array): string => {
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
        // Latin-1 labels (^CI0) and legacy files
        return new TextDecoder('windows-1252').decode(bytes);
    }
};

// #endregion

// #region kind detection

const PDF_TYPES = ['pdf', 'rbo_pdf', 'rml', 'application/pdf'];
const TEXT_TYPES = ['txt', 'text', 'log', 'csv', 'json', 'xml'];
const IMAGE_EXTENSIONS: { [extension: string]: string } = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    bmp: 'image/bmp',
    svg: 'image/svg+xml'
};
const OTHER_MIME_TYPES: { [extension: string]: string } = {
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    xls: 'application/vnd.ms-excel',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    doc: 'application/msword',
    zip: 'application/zip'
};

const extensionOf = (fileName: string): string => {
    const match = /\.([^./\\]+)$/.exec(fileName.trim());
    return match ? match[1].toLowerCase() : '';
};

const startsWithBytes = (bytes: Uint8Array, signature: number[], offset = 0): boolean =>
    bytes.length >= offset + signature.length &&
    signature.every((byte, index) => bytes[offset + index] === byte);

const asciiHead = (bytes: Uint8Array, length: number): string => {
    let head = '';
    for (let i = 0; i < Math.min(length, bytes.length); i++) {
        head += String.fromCharCode(bytes[i]);
    }
    return head;
};

// the file's own signature: the most reliable clue, whatever documentType says
const sniffMimeType = (bytes: Uint8Array): string | undefined => {
    // a UTF-8 byte order mark (EF BB BF) may precede a PDF header
    const bomLength = startsWithBytes(bytes, [0xef, 0xbb, 0xbf]) ? 3 : 0;
    if (/^\s*%PDF-/.test(asciiHead(bytes.subarray(bomLength), 16))) return 'application/pdf';
    const head = asciiHead(bytes, 16);
    if (startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
        return 'image/png';
    }
    if (startsWithBytes(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
    if (head.startsWith('GIF87a') || head.startsWith('GIF89a')) return 'image/gif';
    if (head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP') return 'image/webp';
    return undefined;
};

// a ZPL document starts with ^XA, possibly after ~ commands (~SD, ~TA, …) or blank lines
const looksLikeZpl = (bytes: Uint8Array): boolean => {
    const head = asciiHead(bytes, 512);
    return /^\s*(\^XA|~)/i.test(head) && /\^XA/i.test(head);
};

// text: no NUL byte and valid UTF-8 (a multi-byte character cut at the end of the head is fine)
const looksLikeText = (bytes: Uint8Array): boolean => {
    if (bytes.indexOf(0) !== -1) return false;
    try {
        new TextDecoder('utf-8', { fatal: true }).decode(bytes, { stream: true });
        return true;
    } catch {
        return false;
    }
};

const kindOf = (
    head: Uint8Array,
    raw: RawDocument,
    source: DocumentFileSource
): { kind: DocumentKind; mimeType: string } => {
    const type = (source.documentType ?? '').trim().toLowerCase();
    const extension = extensionOf(source.documentName ?? '');
    // application/octet-stream (the usual data URI) says nothing about the content
    const declared = raw.mimeType ?? (type.includes('/') ? type : undefined);
    const declaredMimeType = declared === 'application/octet-stream' ? undefined : declared;

    const sniffed = sniffMimeType(head);
    if (sniffed === 'application/pdf') return { kind: 'pdf', mimeType: sniffed };
    if (sniffed) return { kind: 'image', mimeType: sniffed };

    if (
        type === 'zpl' ||
        extension === 'zpl' ||
        declaredMimeType?.includes('zpl') ||
        looksLikeZpl(head)
    ) {
        return { kind: 'zpl', mimeType: 'text/plain;charset=utf-8' };
    }
    // rbo_pdf / rml name the template engine: a content that is plain text and not a PDF is
    // the template source (RML is XML), shown as text below
    if (
        (PDF_TYPES.includes(type) || extension === 'pdf') &&
        (asciiHead(head, head.length).includes('%PDF-') || !looksLikeText(head))
    ) {
        return { kind: 'pdf', mimeType: 'application/pdf' };
    }
    if (declaredMimeType?.startsWith('image/') || IMAGE_EXTENSIONS[extension]) {
        return {
            kind: 'image',
            mimeType: declaredMimeType?.startsWith('image/')
                ? declaredMimeType
                : IMAGE_EXTENSIONS[extension]
        };
    }
    const otherMimeType =
        OTHER_MIME_TYPES[extension] ??
        (declaredMimeType &&
        !declaredMimeType.startsWith('text/') &&
        !PDF_TYPES.includes(declaredMimeType)
            ? declaredMimeType
            : undefined);
    if (otherMimeType) return { kind: 'other', mimeType: otherMimeType };
    if (
        TEXT_TYPES.includes(type) ||
        TEXT_TYPES.includes(extension) ||
        declaredMimeType?.startsWith('text/') ||
        looksLikeText(head)
    ) {
        return { kind: 'text', mimeType: 'text/plain;charset=utf-8' };
    }
    return { kind: 'other', mimeType: declaredMimeType ?? 'application/octet-stream' };
};

/**
 * Kind of a document without decoding all of it (cheap enough for each row of a list).
 * `undefined` when the record holds no document.
 */
export const detectDocumentKind = (source: DocumentFileSource): DocumentKind | undefined => {
    if (!source.binaryDocument) return undefined;
    const raw = splitDataUri(source.binaryDocument);
    return kindOf(decodePayload(raw, HEAD_BASE64_LENGTH), raw, source).kind;
};

/** Decodes the whole document. `undefined` when the record holds no document. */
export const readDocumentFile = (source: DocumentFileSource): DocumentFile | undefined => {
    if (!source.binaryDocument) return undefined;
    const raw = splitDataUri(source.binaryDocument);
    const bytes = decodePayload(raw);
    const { kind, mimeType } = kindOf(bytes.subarray(0, (HEAD_BASE64_LENGTH / 4) * 3), raw, source);
    return { bytes, kind, mimeType, fileName: source.documentName?.trim() || 'document' };
};

// #endregion

// #region PDF merge

// The ZPL renderer answers one single-page PDF per label; they are merged into one document, a
// page per label, in their order (the API merges them the same way, with pypdf). No PDF library:
// package.json does not reach the customer repos. The renderer writes its PDFs with Skia: classic
// cross-reference table, no object streams, direct stream lengths, the pages listed by the root
// page tree. That is the only structure read here; anything else throws, so that a merged
// document is never short of a label.

type PdfObject = { body: string; stream?: Uint8Array };

const unsupportedPdf = (what: string) => new Error(`Cannot merge the label PDFs: ${what}`);

// one character per byte, both ways: offsets in the text are offsets in the bytes
const bytesToLatin1 = (bytes: Uint8Array): string => {
    let text = '';
    for (let i = 0; i < bytes.length; i += 8192) {
        text += String.fromCharCode.apply(
            null,
            Array.prototype.slice.call(bytes.subarray(i, i + 8192)) as number[]
        );
    }
    return text;
};

const latin1ToBytes = (text: string): Uint8Array => {
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) {
        bytes[i] = text.charCodeAt(i) & 0xff;
    }
    return bytes;
};

const readPdfObject = (bytes: Uint8Array, text: string, offset: number, number: number) => {
    const header = /^(\d+)\s+0\s+obj\b/.exec(text.slice(offset, offset + 32));
    if (!header || parseInt(header[1], 10) !== number) {
        throw unsupportedPdf(`object ${number} is not where the table says`);
    }
    const start = offset + header[0].length;
    const end = text.indexOf('endobj', start);
    // a stream object: its dictionary, then "stream", its data (of the declared length), then
    // "endstream" — the data may hold any byte, "endobj" included
    const streamKeyword = />>\s*stream(\r\n|\n)/g;
    streamKeyword.lastIndex = start;
    const stream = streamKeyword.exec(text);
    if (end < 0 && !stream) throw unsupportedPdf(`object ${number} has no end`);
    if (!stream || (end >= 0 && stream.index > end)) {
        return { body: text.slice(start, end).trim() } as PdfObject;
    }
    const body = text.slice(start, stream.index + 2).trim();
    if (/\/Type\s*\/(ObjStm|XRef)\b/.test(body)) {
        throw unsupportedPdf('object or cross-reference streams');
    }
    if (/\/Length\s+\d+\s+\d+\s+R/.test(body)) {
        throw unsupportedPdf(`object ${number} has an indirect stream length`);
    }
    const length = /\/Length\s+(\d+)/.exec(body);
    if (!length) throw unsupportedPdf(`object ${number} has no stream length`);
    const dataStart = stream.index + stream[0].length;
    const dataEnd = dataStart + parseInt(length[1], 10);
    if (!/^\s*endstream\s+endobj/.test(text.slice(dataEnd, dataEnd + 32))) {
        throw unsupportedPdf(`object ${number} does not end where its length says`);
    }
    return { body, stream: bytes.subarray(dataStart, dataEnd) } as PdfObject;
};

const readPdf = (bytes: Uint8Array) => {
    const text = bytesToLatin1(bytes);
    const start = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(text.slice(-1024));
    const xref = start ? parseInt(start[1], 10) : -1;
    if (xref < 0 || text.slice(xref, xref + 4) !== 'xref') {
        throw unsupportedPdf('no cross-reference table');
    }
    const trailerAt = text.indexOf('trailer', xref);
    if (trailerAt < 0) throw unsupportedPdf('no trailer');
    const trailer = text.slice(trailerAt, text.indexOf('startxref', trailerAt));
    if (/\/(Prev|Encrypt|XRefStm)\b/.test(trailer)) {
        throw unsupportedPdf('incremental update or encryption');
    }
    const root = /\/Root\s+(\d+)\s+0\s+R/.exec(trailer);
    if (!root) throw unsupportedPdf('no document catalog');

    // subsections: "first count", then count entries "offset generation n|f"
    const lines = text
        .slice(xref + 4, trailerAt)
        .split(/\r\n|\r|\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
    const objects = new Map<number, PdfObject>();
    let line = 0;
    while (line < lines.length) {
        const subsection = /^(\d+)\s+(\d+)$/.exec(lines[line]);
        if (!subsection) throw unsupportedPdf('malformed cross-reference table');
        const first = parseInt(subsection[1], 10);
        const count = parseInt(subsection[2], 10);
        for (let i = 0; i < count; i++) {
            const entry = /^(\d{10})\s+(\d{5})\s+([nf])$/.exec(lines[line + 1 + i] ?? '');
            if (!entry) throw unsupportedPdf('malformed cross-reference entry');
            if (entry[3] === 'n') {
                if (entry[2] !== '00000') throw unsupportedPdf('object generation');
                objects.set(
                    first + i,
                    readPdfObject(bytes, text, parseInt(entry[1], 10), first + i)
                );
            }
        }
        line += 1 + count;
    }
    return { objects, root: parseInt(root[1], 10) };
};

/**
 * Merges single-label PDFs, as the ZPL renderer writes them, into one document whose pages are
 * the pages of each, in order. Throws on any other structure.
 */
export const mergePdfPages = (documents: Uint8Array[]): Uint8Array => {
    // objects 1 and 2: the catalog and the page tree of the merged document
    const CATALOG = 1;
    const PAGE_TREE = 2;
    let next = 3;
    const kids: number[] = [];
    const written: Array<{ number: number; object: PdfObject }> = [];

    documents.forEach((bytes, documentIndex) => {
        const { objects, root } = readPdf(bytes);
        const pagesRef = /\/Pages\s+(\d+)\s+0\s+R/.exec(objects.get(root)?.body ?? '');
        const pageTree = pagesRef ? parseInt(pagesRef[1], 10) : -1;
        const kidsArray = /\/Kids\s*\[([^\]]*)\]/.exec(objects.get(pageTree)?.body ?? '');
        if (!kidsArray) throw unsupportedPdf(`no page tree in label ${documentIndex + 1}`);

        // every object but the catalog and the page tree, renumbered after the previous labels
        const numbers = new Map<number, number>();
        objects.forEach((_, number) => {
            if (number !== root && number !== pageTree) numbers.set(number, next++);
        });
        const renumber = (body: string) =>
            body.replace(/(\d+)\s+(\d+)\s+R\b/g, (reference, number: string, generation) => {
                const old = parseInt(number, 10);
                if (generation !== '0') throw unsupportedPdf('object generation');
                if (old === pageTree) return `${PAGE_TREE} 0 R`;
                if (old === root) return `${CATALOG} 0 R`;
                const renumbered = numbers.get(old);
                if (renumbered === undefined) throw unsupportedPdf(`dangling ${reference}`);
                return `${renumbered} 0 R`;
            });

        const pages = (kidsArray[1].match(/\d+\s+0\s+R/g) ?? []).map((ref) => parseInt(ref, 10));
        if (pages.length === 0) throw unsupportedPdf(`no page in label ${documentIndex + 1}`);
        pages.forEach((page) => {
            const body = objects.get(page)?.body ?? '';
            // attributes inherited from the page tree would be lost with it
            if (!/\/Type\s*\/Page\b/.test(body) || !/\/MediaBox/.test(body)) {
                throw unsupportedPdf(`page ${page} of label ${documentIndex + 1}`);
            }
            if (!/\/Resources/.test(body)) throw unsupportedPdf(`page ${page} has no resources`);
            kids.push(numbers.get(page) as number);
        });
        numbers.forEach((number, old) => {
            const object = objects.get(old) as PdfObject;
            written.push({ number, object: { ...object, body: renumber(object.body) } });
        });
    });

    const chunks: Uint8Array[] = [];
    const offsets: number[] = [];
    let size = 0;
    const push = (chunk: Uint8Array | string) => {
        const bytes = typeof chunk === 'string' ? latin1ToBytes(chunk) : chunk;
        chunks.push(bytes);
        size += bytes.length;
    };
    const pushObject = (number: number, object: PdfObject) => {
        offsets[number] = size;
        push(`${number} 0 obj\n${object.body}\n`);
        if (object.stream) {
            push('stream\n');
            push(object.stream);
            push('\nendstream\n');
        }
        push('endobj\n');
    };

    push('%PDF-1.4\n%âãÏÓ\n');
    pushObject(CATALOG, { body: `<< /Type /Catalog /Pages ${PAGE_TREE} 0 R >>` });
    pushObject(PAGE_TREE, {
        body: `<< /Type /Pages /Kids [${kids.map((kid) => `${kid} 0 R`).join(' ')}] /Count ${kids.length} >>`
    });
    written
        .sort((a, b) => a.number - b.number)
        .forEach(({ number, object }) => pushObject(number, object));

    const xref = size;
    let table = `xref\n0 ${next}\n0000000000 65535 f \n`;
    for (let number = 1; number < next; number++) {
        table += `${String(offsets[number]).padStart(10, '0')} 00000 n \n`;
    }
    push(`${table}trailer\n<< /Size ${next} /Root ${CATALOG} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

    const merged = new Uint8Array(size);
    let position = 0;
    chunks.forEach((chunk) => {
        merged.set(chunk, position);
        position += chunk.length;
    });
    return merged;
};

// #endregion

// #region ZPL rendering

// The ZPL preview of CELLA: the same renderer, and the same request, as generateDocument with
// zplPdfRenderingEngine: KLOSHIP (KLOSHIP_RENDERER_URL, document_manager of the cella API).
const ZPL_PREVIEW_URL = 'https://preview-zpl.kloship.cloud/api/v1/viewer';
// the renderer answers in about a second; past this, the preview reports a failure
const ZPL_PREVIEW_TIMEOUT_MS = 30000;
// 8 dpmm (203 dpi): the density the renderer draws at
const LABEL_DPMM = 8;
const MIN_LABEL_INCHES = { width: 4, height: 6 };
// no label printer prints wider or longer: a larger ^PW / ^LL is a typing error
const MAX_LABEL_INCHES = 15;

const largestDots = (zpl: string, command: 'PW' | 'LL'): number => {
    const pattern = new RegExp(`\\^${command}\\s*(\\d+)`, 'gi');
    let largest = 0;
    let match = pattern.exec(zpl);
    while (match) {
        largest = Math.max(largest, parseInt(match[1], 10));
        match = pattern.exec(zpl);
    }
    return largest;
};

/**
 * Size, in inches, of the labels of a ZPL document at the given density: the largest print
 * width (^PW) and label length (^LL) it declares, never less than 4x6" nor more than 15".
 */
export const zplLabelSize = (
    zpl: string,
    dpmm: number = LABEL_DPMM
): { width: number; height: number } => {
    const dotsPerInch = dpmm * 25.4;
    const inches = (dots: number, minimum: number) =>
        Math.min(MAX_LABEL_INCHES, Math.max(minimum, Math.ceil((dots / dotsPerInch) * 100) / 100));
    return {
        width: inches(largestDots(zpl, 'PW'), MIN_LABEL_INCHES.width),
        height: inches(largestDots(zpl, 'LL'), MIN_LABEL_INCHES.height)
    };
};

// The prefix commands ZebraDesigner writes before each format (~CT~ ~CD, ~CC^: tilde, delimiter
// and caret set to their default values, so no change at all; the first tilde is often missing).
// The renderer does not know them and draws every format of the document as one label — 6 labels
// came back as 1 on staging: they are removed before rendering.
const DEFAULT_PREFIX_RESETS = /~?CT~~CD,~CC\^~CT~/g;

// Labels a ZPL document prints: its ^XA … ^XZ formats that place something (^FO / ^FT), stored
// formats (^DF) aside — the count Labelary gave on every family of staging documents. A renderer
// that answers fewer labels has left some out.
const printedLabels = (zpl: string): number =>
    (zpl.match(/\^XA[\s\S]*?\^XZ/gi) ?? []).filter(
        (format) => /\^F[OT]/i.test(format) && !/\^DF/i.test(format)
    ).length;

// rendered labels, by ZPL: the preview and the download that follows it call the renderer once
const renderedLabels = new Map<string, Promise<Blob>>();
const RENDERED_LABELS_KEPT = 20;

type ZplPreviewAnswer = {
    pdfs?: Array<{ pdfBase64?: string | null; index?: number | null } | null> | null;
    labelCount?: number | null;
    errors?: unknown;
    labelErrors?: unknown;
    nonSupportedCommands?: unknown;
};

/**
 * Renders a ZPL document into a PDF, one page per label, through the ZPL preview of CELLA.
 * Rejects when the renderer fails or does not render every label (content that holds no label
 * included): a label is never left out in silence.
 */
export const renderZplToPdf = (zplBytes: Uint8Array): Promise<Blob> => {
    // JSON carries text: UTF-8 for ^CI28 labels, Windows-1252 for the Latin-1 ones (^CI0)
    const zpl = decodeDocumentText(zplBytes).replace(DEFAULT_PREFIX_RESETS, '');
    const cached = renderedLabels.get(zpl);
    if (cached) return cached;

    const { width, height } = zplLabelSize(zpl);
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), ZPL_PREVIEW_TIMEOUT_MS);
    const rendering = fetch(ZPL_PREVIEW_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
            zplData: zpl,
            type: 'PDF',
            // millimetres, as strings, like the request of the API
            labelWidth: (width * 25.4).toFixed(2),
            labelHeight: (height * 25.4).toFixed(2)
        }),
        signal: abort.signal
    })
        .then(async (response) => {
            if (!response.ok) {
                throw new Error(`ZPL preview HTTP ${response.status}: ${await response.text()}`);
            }
            const answer: ZplPreviewAnswer = await response.json();
            const pdfs = Array.isArray(answer?.pdfs) ? answer.pdfs : [];
            // one PDF per label, every one of them, as the API checks it: never a document short
            // of a label (and no label at all for content that is not ZPL)
            if (
                pdfs.length === 0 ||
                pdfs.some((pdf) => !pdf?.pdfBase64) ||
                (typeof answer.labelCount === 'number' && answer.labelCount !== pdfs.length)
            ) {
                throw new Error(
                    `ZPL preview: unusable answer ${JSON.stringify({
                        labelCount: answer?.labelCount,
                        pdfs: pdfs.length,
                        errors: answer?.errors,
                        labelErrors: answer?.labelErrors,
                        nonSupportedCommands: answer?.nonSupportedCommands
                    })}`
                );
            }
            const printed = printedLabels(zpl);
            if (pdfs.length < printed) {
                throw new Error(`ZPL preview: ${pdfs.length} label(s) rendered out of ${printed}`);
            }
            const pages = pdfs
                .slice()
                .sort((a, b) => (a?.index ?? 0) - (b?.index ?? 0))
                .map((pdf) => binaryStringToBytes(atob(pdf?.pdfBase64 as string)));
            return new Blob([pages.length === 1 ? pages[0] : mergePdfPages(pages)], {
                type: 'application/pdf'
            });
        })
        .finally(() => clearTimeout(timeout));

    renderedLabels.set(zpl, rendering);
    // a failed rendering is not kept: the next attempt calls the renderer again
    rendering.catch(() => renderedLabels.delete(zpl));
    if (renderedLabels.size > RENDERED_LABELS_KEPT) {
        renderedLabels.delete(renderedLabels.keys().next().value as string);
    }
    return rendering;
};

// #endregion

// #region download

const withExtension = (fileName: string, extension: string): string =>
    extensionOf(fileName)
        ? fileName.replace(/\.[^./\\]+$/, `.${extension}`)
        : `${fileName}.${extension}`;

/** Saves a Blob under the given file name through the browser's download. */
export const saveBlobAs = (blob: Blob, fileName: string): void => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    // released once the browser has taken the file
    setTimeout(() => URL.revokeObjectURL(url), 10000);
};

/**
 * Downloads a document of the document history: a ZPL label as the PDF of its preview, one page
 * per label (as the screen always did, then through Labelary), any other document as it is stored.
 */
export const downloadDocumentFile = async (source: DocumentFileSource): Promise<void> => {
    const file = readDocumentFile(source);
    if (!file) throw new Error('The record holds no document');
    if (file.kind === 'zpl') {
        saveBlobAs(await renderZplToPdf(file.bytes), withExtension(file.fileName, 'pdf'));
        return;
    }
    saveBlobAs(new Blob([file.bytes], { type: file.mimeType }), file.fileName);
};

// #endregion
