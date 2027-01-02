import { useRef, useState, type ChangeEvent, type ClipboardEvent, type DragEvent } from "react"; import { useEscapeDismiss } from "./useEscapeDismiss"; import { fileToBase64 } from "./standalone/client-shim";
import { api } from "./api"; import { MathText } from "./MathText"; const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
type ImageMime = (typeof IMAGE_TYPES)[number]; const isImageMime = (value: string): value is ImageMime => (IMAGE_TYPES as readonly string[]).includes(value);
const MAX_IMAGE_BYTES = 8 * 1024 * 1024; interface TexEditorProps { label: string; value: string; onChange: (value: string) => void; rows?: number;
  placeholder?: string; required?: boolean; }
// Ô soạn kiểu MathExchange: thanh công cụ định dạng phía trên, ô nhập ở giữa,
// mẹo định dạng và phần xem trước trực tiếp ở dưới. Dán hình (Ctrl+V), kéo thả
// hoặc bấm nút hình đều tải hình lên và chèn cú pháp ![Chú thích](địa chỉ) vào nội dung.
export function TexEditor({ label, value, onChange, rows = 6, placeholder, required = false }: TexEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null); const fileRef = useRef<HTMLInputElement>(null);
  const historyRef = useRef<{ stack: string[]; index: number }>({ stack: [value], index: 0 }); const lastPushRef = useRef(0);
  const [showTips, setShowTips] = useState(false); const [uploading, setUploading] = useState(false); const [uploadError, setUploadError] = useState("");
  const [dragging, setDragging] = useState(false); const [previewSrc, setPreviewSrc] = useState(""); const [, setHistoryVer] = useState(0);
  useEscapeDismiss(Boolean(previewSrc), () => setPreviewSrc(""));
  const canUndo = historyRef.current.index > 0 || historyRef.current.stack[historyRef.current.index] !== value;
  const canRedo = historyRef.current.index < historyRef.current.stack.length - 1;
  const pushHistory = (next: string) => { const history = historyRef.current;
    history.stack = history.stack.slice(0, history.index + 1); if (history.stack[history.index] !== next) { history.stack.push(next); history.index += 1; setHistoryVer((v) => v + 1); } };
  const commit = (next: string, caret?: number) => { pushHistory(next); lastPushRef.current = Date.now(); onChange(next);
    if (caret !== undefined) requestAnimationFrame(() => { const el = textareaRef.current; if (el) { el.focus(); el.setSelectionRange(caret, caret); } }); };
  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>) => { const next = event.target.value; onChange(next); const now = Date.now();
    if (now - lastPushRef.current > 700) { lastPushRef.current = now; pushHistory(next); } }; const undo = () => { const history = historyRef.current;
    if (history.stack[history.index] !== value) { pushHistory(value); }
    if (history.index <= 0) return; history.index -= 1; setHistoryVer((v) => v + 1); onChange(history.stack[history.index] ?? ""); requestAnimationFrame(() => textareaRef.current?.focus());
  }; const redo = () => { const history = historyRef.current; if (history.index >= history.stack.length - 1) return; history.index += 1; setHistoryVer((v) => v + 1);
    onChange(history.stack[history.index] ?? ""); requestAnimationFrame(() => textareaRef.current?.focus()); }; const selection = () => {
    const el = textareaRef.current; return { start: el?.selectionStart ?? value.length, end: el?.selectionEnd ?? value.length }; };
  const wrap = (before: string, after: string, placeholderText: string) => { const { start, end } = selection();
    const selected = value.slice(start, end) || placeholderText; commit(value.slice(0, start) + before + selected + after + value.slice(end));
    requestAnimationFrame(() => { const el = textareaRef.current;
      if (el) { el.focus(); el.setSelectionRange(start + before.length, start + before.length + selected.length); } }); };
  const prefixLines = (prefix: string) => { const { start, end } = selection(); const lineStart = value.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
    const block = value.slice(lineStart, end); const nextBlock = block.split("\n").map((line) => prefix + line).join("\n");
    commit(value.slice(0, lineStart) + nextBlock + value.slice(end), lineStart + nextBlock.length); }; const insertLink = () => {
    const { start, end } = selection(); const selected = value.slice(start, end) || "chữ liên kết"; const snippet = `[${selected}](https://)`;
    commit(value.slice(0, start) + snippet + value.slice(end)); requestAnimationFrame(() => { const el = textareaRef.current;
      if (el) { el.focus(); const urlStart = start + selected.length + 3; el.setSelectionRange(urlStart, urlStart + 8); } }); }; const insertCode = () => {
    const { start, end } = selection(); if (value.slice(start, end).includes("\n")) wrap("```\n", "\n```", "code"); else wrap("`", "`", "code"); };
  const uploadImages = async (files: File[]) => { const images = files.filter((file) => isImageMime(file.type)); if (!images.length) return;
    const { start, end } = selection(); let current = value.slice(0, start) + value.slice(end); let pos = start; setUploading(true); setUploadError(""); try {
      for (const file of images) { if (file.size > MAX_IMAGE_BYTES) throw new Error(`Hình “${file.name || "ảnh dán"}” vượt quá 8 MB.`);
        const encoded = await fileToBase64(file); if (!isImageMime(encoded.mimeType)) throw new Error("Chỉ nhận hình PNG, JPG, WebP hoặc GIF.");
        const result = await api.uploadBankImage({ imageDataBase64: encoded.dataBase64, imageMimeType: encoded.mimeType, imageFilename: file.name || undefined });
        const before = current.slice(0, pos); const after = current.slice(pos); const prefix = before && !before.endsWith("\n") ? "\n" : "";
        const suffix = after && !after.startsWith("\n") ? "\n" : ""; const snippet = `${prefix}![Hình ảnh](${result.url})${suffix}`;
        current = before + snippet + after; pos += snippet.length; }
      commit(current, pos); } catch (error) { setUploadError(error instanceof Error ? error.message : "Không tải được hình lên. Hãy thử lại."); } finally {
      setUploading(false); } }; const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => { const files = Array.from(event.clipboardData.items)
      .filter((item) => item.kind === "file") .map((item) => item.getAsFile()) .filter((file): file is File => file !== null && file.type.startsWith("image/"));
    const fallback = files.length ? files : Array.from(event.clipboardData.files).filter((file) => file.type.startsWith("image/"));
    if (fallback.length) { event.preventDefault(); void uploadImages(fallback); } }; const onDrop = (event: DragEvent<HTMLTextAreaElement>) => {
    setDragging(false); const files = Array.from(event.dataTransfer.files).filter((file) => file.type.startsWith("image/"));
    if (files.length) { event.preventDefault(); void uploadImages(files); } }; const onPickFile = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []); event.target.value = ""; if (files.length) void uploadImages(files); };
  const embeddedImages = [...value.matchAll(/!\[([^\]]*)\]\(([^)\s]+)\)/g)]; return <div className="tex-field">
    <span>{label}{required ? <> <span className="required-mark" aria-hidden="true">*</span><span className="sr-only">(bắt buộc)</span></> : null}</span>
    <div className={`tex-editor${dragging ? " dragging" : ""}`}>
      <div className="tex-toolbar" role="toolbar" aria-label={`Công cụ định dạng ${label}`}>
        <button type="button" className="tex-tool tex-tool-bold" aria-label="In đậm" title="In đậm" onClick={() => wrap("**", "**", "chữ đậm")}>B</button>
        <button type="button" className="tex-tool tex-tool-italic" aria-label="In nghiêng" title="In nghiêng" onClick={() => wrap("*", "*", "chữ nghiêng")}>I</button>
        <span className="tex-tool-sep" aria-hidden="true" />
        <button type="button" className="tex-tool" aria-label="Chèn liên kết" title="Chèn liên kết" onClick={insertLink}><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M10 14a5 5 0 0 0 7.1 0l2.4-2.4a5 5 0 0 0-7.1-7.1L11 5.9" /><path d="M14 10a5 5 0 0 0-7.1 0L4.5 12.4a5 5 0 0 0 7.1 7.1L13 18.1" /></svg></button>
        <button type="button" className="tex-tool" aria-label="Trích dẫn" title="Trích dẫn" onClick={() => prefixLines("> ")}><svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><path d="M5 7h6v6c0 3-1.8 5.2-4.6 6.2L5 17.6c1.4-.6 2-1.4 2.1-2.6H5V7zm9 0h6v6c0 3-1.8 5.2-4.6 6.2L14 17.6c1.4-.6 2-1.4 2.1-2.6H14V7z" /></svg></button>
        <button type="button" className="tex-tool tex-tool-mono" aria-label="Chèn code" title="Code" onClick={insertCode}>{"{}"}</button>
        <button type="button" className="tex-tool" aria-label="Chèn hình ảnh" title="Chèn hình ảnh (hoặc dán thẳng bằng Ctrl+V)" disabled={uploading} onClick={() => fileRef.current?.click()}><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="1.6" fill="currentColor" stroke="none" /><path d="m5 19 5.5-5.5 2.5 2.5 3-3L21 18" /></svg></button>
        <span className="tex-tool-sep" aria-hidden="true" />
        <button type="button" className="tex-tool tex-tool-mono" aria-label="Công thức trong dòng" title="Công thức trong dòng $…$" onClick={() => wrap("$", "$", "x^2")}>$…$</button>
        <button type="button" className="tex-tool tex-tool-mono" aria-label="Công thức riêng dòng" title="Công thức riêng dòng $$…$$" onClick={() => wrap("\n$$\n", "\n$$\n", "x^2")}>$$</button>
        <span className="tex-tool-sep" aria-hidden="true" />
        <button type="button" className="tex-tool" aria-label="Danh sách đánh số" title="Danh sách đánh số" onClick={() => prefixLines("1. ")}><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M10 6h10M10 12h10M10 18h10" /><path d="M3.5 5.2 5 4v4M3.6 13.4c.8-1 2.4-1.2 2.4.2 0 1.2-1.6 1.4-2.4 2.4h2.6" /></svg></button>
        <button type="button" className="tex-tool" aria-label="Danh sách chấm đầu dòng" title="Danh sách chấm đầu dòng" onClick={() => prefixLines("- ")}><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M10 6h10M10 12h10M10 18h10" /><circle cx="4.5" cy="6" r="1.3" fill="currentColor" stroke="none" /><circle cx="4.5" cy="12" r="1.3" fill="currentColor" stroke="none" /><circle cx="4.5" cy="18" r="1.3" fill="currentColor" stroke="none" /></svg></button>
        <span className="tex-tool-sep" aria-hidden="true" />
        <button type="button" className="tex-tool" aria-label="Hoàn tác" title="Hoàn tác" disabled={!canUndo} onClick={undo}><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8 5 4 9l4 4" /><path d="M4 9h9a7 7 0 0 1 0 14h-3" /></svg></button>
        <button type="button" className="tex-tool" aria-label="Làm lại" title="Làm lại" disabled={!canRedo} onClick={redo}><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m16 5 4 4-4 4" /><path d="M20 9h-9a7 7 0 0 0 0 14h3" /></svg></button>
        <button type="button" className="tex-tips-toggle" aria-expanded={showTips} onClick={() => setShowTips((current) => !current)}>{showTips ? "Ẩn mẹo định dạng" : "Mẹo định dạng"}</button>
      </div>
      {showTips ? <div className="tex-tips">
        <p><b>Hình ảnh</b> — copy hình rồi dán thẳng (Ctrl+V) vào ô soạn, kéo thả tệp hình, hoặc bấm nút hình trên thanh công cụ. Hình tự tải lên và được chèn theo cú pháp <code>![Chú thích](https://…)</code>.</p>
        <p><b>Công thức</b> — trong dòng: <code>$x^2 + 1$</code>; riêng dòng: <code>$$…$$</code>.</p>
        <p><b>Định dạng chữ</b> — <code>**đậm**</code>, <code>*nghiêng*</code>, <code>`code`</code>.</p>
        <p><b>Liên kết</b> — <code>[chữ hiển thị](https://…)</code>.</p>
        <p><b>Danh sách & trích dẫn</b> — đầu dòng bắt đầu bằng <code>- </code>, <code>1. </code> hoặc <code>&gt; </code>.</p>
      </div> : null}
      <textarea
        aria-label={label}
        ref={textareaRef}
        value={value}
        onChange={handleChange}
        onPaste={onPaste}
        onDrop={onDrop}
        onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        required={required}
        rows={rows}
        spellCheck={false}
        placeholder={placeholder}
      />
      <input aria-label={`Tải hình lên cho ${label}`} ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="tex-file-input" onChange={onPickFile} />
      {uploading ? <p className="tex-upload-status">Đang tải hình lên…</p> : null}
      {uploadError ? <p className="error tex-upload-status">{uploadError}</p> : null}
    </div>
    {embeddedImages.length ? <div className="tex-embedded-strip">
      <span>{embeddedImages.length} hình đã chèn trong {label} — bấm hình để xem lớn</span>
      <div className="tex-thumb-grid">{embeddedImages.map((match, index) => { const url = match[2] ?? ""; const alt = match[1] || "Hình ảnh"; return <figure key={`${url}-${index}`} className="tex-thumb"><button type="button" aria-label={`Xem lớn hình ${index + 1} trong ${label}`} onClick={() => setPreviewSrc(url)}><img src={url} alt={alt} /></button><figcaption>{alt}</figcaption><button type="button" className="text-button muted" aria-label={`Xóa hình ${index + 1} khỏi ${label}`} onClick={() => commit(value.replace(match[0], "").replace(/\n{3,}/g, "\n\n"))}>Xóa hình</button></figure>; })}</div>
    </div> : null}
    {previewSrc ? <div role="button" tabIndex={0} className="discard-backdrop" onClick={(e) => { if (e.target === e.currentTarget) setPreviewSrc(""); }}><div className="preview-dialog" role="dialog" aria-modal="true" aria-label={`Xem lớn hình trong ${label}`}><header><div><b>Hình đã chèn</b><span>{label}</span></div><button type="button" className="text-button" onClick={() => setPreviewSrc("")}>Đóng</button></header><img className="preview-image" src={previewSrc} alt={`Hình xem lớn trong ${label}`} /><div className="form-actions"><button type="button" className="secondary" onClick={() => setPreviewSrc("")}>Đóng xem trước</button></div></div></div> : null}
    <section className="tex-preview"><span>Xem trước</span><MathText>{value || "Nội dung sẽ hiện ở đây."}</MathText></section>
  </div>; }
