import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import { runActionWithTimeout } from "./standalone/client-shim";
import { formatActionError, toast } from "./Toast";

type GeminiSettingsData = ApiResponse<typeof api, "getGeminiSettings">;

const AI_PROVIDERS = [
  { key: "gemini-web", field: "geminiWeb", order: 1, label: "Gemini Web (Pro)", note: "Qua cầu nối trên máy của bạn" },
  { key: "gemini", field: "gemini", order: 2, label: "Gemini API", note: "Key Google AI Studio" },
  { key: "groq", field: "groq", order: 3, label: "Groq", note: "Dự phòng, gói miễn phí" },
  { key: "freellmapi", field: "freellmapi", order: 4, label: "FreeLLMAPI", note: "Router tự host trên máy chủ" },
  { key: "openrouter", field: "openrouter", order: 5, label: "OpenRouter", note: "Dự phòng cuối, chỉ model :free" },
] as const;
type AiProviderKey = (typeof AI_PROVIDERS)[number]["key"];
type GeminiKeyRow = GeminiSettingsData["keys"][number];

const geminiStatusMeta: Record<GeminiKeyRow["status"], { label: string; tone: string }> = {
  ok: { label: "Đang hoạt động", tone: "ok" },
  rate_limited: { label: "Đang hết lượt (429)", tone: "warn" },
  invalid: { label: "Key không hợp lệ", tone: "bad" },
  error: { label: "Lỗi gần nhất", tone: "bad" },
  unknown: { label: "Chưa kiểm tra", tone: "muted" },
};

function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString("vi-VN", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
}

function Field({
  label,
  children,
  hint,
  error,
  errorId,
  required = false,
}: {
  label: ReactNode;
  children: ReactNode;
  hint?: string;
  error?: string;
  errorId?: string;
  required?: boolean;
}) {
  return (
    <label className="field">
      <span>
        {label}
        {required ? (
          <>
            {" "}
            <span className="required-mark" aria-hidden="true">
              *
            </span>
            <span className="sr-only">(bắt buộc)</span>
          </>
        ) : null}
      </span>
      {children}
      {hint ? <small>{hint}</small> : null}
      {error ? (
        <small className="field-error" id={errorId} role="alert">
          {error}
        </small>
      ) : null}
    </label>
  );
}

function TrashIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 7h16" />
      <path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
      <path d="M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
    </svg>
  );
}

export function AiSettingsView() {
  const queryClient = useQueryClient();
  // W5-5 (R41-045): Gắn timeout 15 giây + nút Thử lại chống treo "Đang tải..." ở Cài đặt AI
  const settings = useQuery({
    queryKey: ["gemini-settings"],
    retry: false,
    queryFn: () =>
      runActionWithTimeout(
        () => api.getGeminiSettings({}),
        15_000,
        "Tải Cài đặt AI quá 15 giây. Vui lòng bấm Thử lại.",
      ),
  });
  const [label, setLabel] = useState("");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [deleteKeyId, setDeleteKeyId] = useState<number | null>(null);
  const [addKeyNotice, setAddKeyNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const invalidate = () => { void queryClient.invalidateQueries({ queryKey: ["gemini-settings"] }); };
  const toggleProvider = useMutation({
    mutationFn: (input: { provider: AiProviderKey; enabled: boolean }) => api.setAiProviderEnabled(input),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: ["gemini-settings"] });
      const previous = queryClient.getQueryData<GeminiSettingsData>(["gemini-settings"]);
      const field = AI_PROVIDERS.find((provider) => provider.key === input.provider)?.field;
      if (previous && field) {
        queryClient.setQueryData<GeminiSettingsData>(["gemini-settings"], {
          ...previous,
          providerEnabled: { ...previous.providerEnabled, [field]: input.enabled },
        });
      }
      return { previous };
    },
    onSuccess: (result) => {
      invalidate();
      const pLabel = AI_PROVIDERS.find((provider) => provider.key === result.provider)?.label ?? result.provider;
      toast.success(
        result.enabled ? `Đã bật ${pLabel}` : `Đã tắt ${pLabel}`,
        result.enabled
          ? `${pLabel} sẽ tham gia chuỗi AI theo đúng thứ tự.`
          : `Router sẽ bỏ qua ${pLabel} và chuyển sang hãng kế tiếp đang bật.`,
      );
    },
    onError: (error, _input, context) => {
      if (context?.previous) queryClient.setQueryData(["gemini-settings"], context.previous);
      toast.fromError(error, "Không đổi được trạng thái hãng AI");
    },
  });
  const removeAttempt = useMutation({
    mutationFn: (input: { provider: AiProviderKey; id: number }) => api.deleteAiAttempt(input),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: ["gemini-settings"] });
      const previous = queryClient.getQueryData<GeminiSettingsData>(["gemini-settings"]);
      if (previous) {
        const without = <T extends { id: number }>(rows: T[]) => rows.filter((attempt) => attempt.id !== input.id);
        queryClient.setQueryData<GeminiSettingsData>(
          ["gemini-settings"],
          input.provider === "gemini-web"
            ? { ...previous, geminiWebRecentAttempts: without(previous.geminiWebRecentAttempts) }
            : input.provider === "gemini"
              ? { ...previous, recentAttempts: without(previous.recentAttempts) }
              : input.provider === "groq"
                ? { ...previous, groqRecentAttempts: without(previous.groqRecentAttempts) }
                : input.provider === "freellmapi"
                  ? { ...previous, freellmapiRecentAttempts: without(previous.freellmapiRecentAttempts) }
                  : { ...previous, openrouterRecentAttempts: without(previous.openrouterRecentAttempts) },
        );
      }
      return { previous };
    },
    onSuccess: () => { invalidate(); toast.success("Đã xóa dòng lịch sử thử", "Dòng đó đã bị gỡ khỏi danh sách các lần thử gần đây."); },
    onError: (error, _input, context) => {
      if (context?.previous) queryClient.setQueryData(["gemini-settings"], context.previous);
      toast.fromError(error, "Không xóa được dòng lịch sử thử");
    },
  });
  const addKey = useMutation({
    mutationFn: () => api.addGeminiKey({ label: label.trim(), apiKey: apiKeyInput.trim() }),
    onSuccess: (result) => {
      invalidate();
      if (result.saved) {
        setLabel(""); setApiKeyInput(""); setDeleteKeyId(null);
        setAddKeyNotice({ ok: true, message: result.message });
        toast.success("Đã thêm API key Gemini", result.status === "ok" ? `Key ${result.maskedKey} đã qua kiểm tra và đang bật.` : `Key ${result.maskedKey} đã lưu nhưng hiện đang hết lượt (429) — app sẽ dùng khi hạn mức hồi.`);
      } else {
        setAddKeyNotice({ ok: false, message: result.message });
        toast.error("Không thêm được API key", result.message);
      }
    },
    onError: (error) => { setAddKeyNotice({ ok: false, message: formatActionError(error) }); toast.fromError(error, "Không thêm được API key"); },
  });
  const toggleKey = useMutation({
    mutationFn: (input: { id: number; enabled: boolean }) => api.setGeminiKeyEnabled(input),
    onSuccess: invalidate,
    onError: (error) => toast.fromError(error, "Không đổi được trạng thái key"),
  });
  const removeKey = useMutation({
    mutationFn: (id: number) => api.deleteGeminiKey({ id }),
    onSuccess: () => { setDeleteKeyId(null); invalidate(); toast.success("Đã xóa API key", "Key đã bị gỡ khỏi máy chủ và không còn tham gia vòng xoay key."); },
    onError: (error) => toast.fromError(error, "Không xóa được API key"),
  });
  const testKey = useMutation({
    mutationFn: (id: number) => api.testGeminiKey({ id }),
    onSuccess: (result) => { invalidate(); if (result.ok) toast.success("Key hoạt động tốt", result.message); else toast.error("Key chưa dùng được", result.message); },
    onError: (error) => toast.fromError(error, "Không kiểm tra được key"),
  });
  const saveModel = useMutation({
    mutationFn: (model: "gemini-flash-latest" | "gemini-flash-lite-latest") => api.setGeminiModel({ model }),
    onSuccess: (result) => { invalidate(); toast.success("Đã đổi model Gemini", `Từ giờ Trợ lý giáo viên và Cách 1 dùng model ${result.model}.`); },
    onError: (error) => toast.fromError(error, "Không đổi được model"),
  });

  const [groqLabel, setGroqLabel] = useState("");
  const [groqApiKeyInput, setGroqApiKeyInput] = useState("");
  const [deleteGroqKeyId, setDeleteGroqKeyId] = useState<number | null>(null);
  const [addGroqKeyNotice, setAddGroqKeyNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const addGroqKey = useMutation({
    mutationFn: () => api.addGroqKey({ label: groqLabel.trim(), apiKey: groqApiKeyInput.trim() }),
    onSuccess: (result) => {
      invalidate();
      if (result.saved) {
        setGroqLabel(""); setGroqApiKeyInput(""); setDeleteGroqKeyId(null);
        setAddGroqKeyNotice({ ok: true, message: result.message });
        toast.success("Đã thêm API key Groq", result.status === "ok" ? `Key ${result.maskedKey} đã qua kiểm tra và đang bật.` : `Key ${result.maskedKey} đã lưu nhưng hiện đang hết lượt (429) — app sẽ dùng khi hạn mức hồi.`);
      } else {
        setAddGroqKeyNotice({ ok: false, message: result.message });
        toast.error("Không thêm được API key Groq", result.message);
      }
    },
    onError: (error) => { setAddGroqKeyNotice({ ok: false, message: formatActionError(error) }); toast.fromError(error, "Không thêm được API key Groq"); },
  });
  const toggleGroqKey = useMutation({
    mutationFn: (input: { id: number; enabled: boolean }) => api.setGroqKeyEnabled(input),
    onSuccess: invalidate,
    onError: (error) => toast.fromError(error, "Không đổi được trạng thái key Groq"),
  });
  const removeGroqKey = useMutation({
    mutationFn: (id: number) => api.deleteGroqKey({ id }),
    onSuccess: () => { setDeleteGroqKeyId(null); invalidate(); toast.success("Đã xóa API key Groq", "Key đã bị gỡ khỏi máy chủ và không còn tham gia đường dự phòng."); },
    onError: (error) => toast.fromError(error, "Không xóa được API key Groq"),
  });
  const testGroqKey = useMutation({
    mutationFn: (id: number) => api.testGroqKey({ id }),
    onSuccess: (result) => { invalidate(); if (result.ok) toast.success("Key Groq hoạt động tốt", result.message); else toast.error("Key Groq chưa dùng được", result.message); },
    onError: (error) => toast.fromError(error, "Không kiểm tra được key Groq"),
  });
  const saveGroqModel = useMutation({
    mutationFn: (model: "gpt-oss-120b" | "qwen3.8-27b") => api.setGroqModel({ model }),
    onSuccess: (result) => { invalidate(); toast.success("Đã đổi model Groq", `Các lượt gọi dự phòng qua Groq từ giờ dùng model ${result.model}.`); },
    onError: (error) => toast.fromError(error, "Không đổi được model Groq"),
  });

  const [orLabel, setOrLabel] = useState("");
  const [orApiKeyInput, setOrApiKeyInput] = useState("");
  const [deleteOrKeyId, setDeleteOrKeyId] = useState<number | null>(null);
  const [addOrKeyNotice, setAddOrKeyNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const [orCustomModel, setOrCustomModel] = useState("");
  const addOrKey = useMutation({
    mutationFn: () => api.addOpenRouterKey({ label: orLabel.trim(), apiKey: orApiKeyInput.trim() }),
    onSuccess: (result) => {
      invalidate();
      if (result.saved) {
        setOrLabel(""); setOrApiKeyInput(""); setDeleteOrKeyId(null);
        setAddOrKeyNotice({ ok: true, message: result.message });
        toast.success("Đã thêm API key OpenRouter", result.status === "ok" ? `Key ${result.maskedKey} đã qua kiểm tra và đang bật.` : `Key ${result.maskedKey} đã lưu nhưng hiện đang hết lượt (429) — app sẽ dùng khi hạn mức hồi.`);
      } else {
        setAddOrKeyNotice({ ok: false, message: result.message });
        toast.error("Không thêm được API key OpenRouter", result.message);
      }
    },
    onError: (error) => { setAddOrKeyNotice({ ok: false, message: formatActionError(error) }); toast.fromError(error, "Không thêm được API key OpenRouter"); },
  });
  const toggleOrKey = useMutation({
    mutationFn: (input: { id: number; enabled: boolean }) => api.setOpenRouterKeyEnabled(input),
    onSuccess: invalidate,
    onError: (error) => toast.fromError(error, "Không đổi được trạng thái key OpenRouter"),
  });
  const removeOrKey = useMutation({
    mutationFn: (id: number) => api.deleteOpenRouterKey({ id }),
    onSuccess: () => { setDeleteOrKeyId(null); invalidate(); toast.success("Đã xóa API key OpenRouter", "Key đã bị gỡ khỏi máy chủ và không còn tham gia đường dự phòng."); },
    onError: (error) => toast.fromError(error, "Không xóa được API key OpenRouter"),
  });
  const testOrKey = useMutation({
    mutationFn: (id: number) => api.testOpenRouterKey({ id }),
    onSuccess: (result) => { invalidate(); if (result.ok) toast.success("Key OpenRouter hoạt động tốt", result.message); else toast.error("Key OpenRouter chưa dùng được", result.message); },
    onError: (error) => toast.fromError(error, "Không kiểm tra được key OpenRouter"),
  });
  const saveOrModel = useMutation({
    mutationFn: (model: string) => api.setOpenRouterModel({ model }),
    onSuccess: (result) => { invalidate(); setOrCustomModel(""); toast.success("Đã đổi model OpenRouter", `Các lượt gọi dự phòng cuối qua OpenRouter từ giờ dùng model ${result.model}.`); },
    onError: (error) => toast.fromError(error, "Không đổi được model OpenRouter"),
  });

  const [flLabel, setFlLabel] = useState("");
  const [flApiKeyInput, setFlApiKeyInput] = useState("");
  const [deleteFlKeyId, setDeleteFlKeyId] = useState<number | null>(null);
  const [addFlKeyNotice, setAddFlKeyNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const [flCustomModel, setFlCustomModel] = useState("");
  const [flVisionModelInput, setFlVisionModelInput] = useState<string | null>(null);
  const flVisionModel = flVisionModelInput ?? settings.data?.freellmapiVisionModel ?? "auto:vision";
  const [flBaseUrlInput, setFlBaseUrlInput] = useState<string | null>(null);
  const flBaseUrl = flBaseUrlInput ?? settings.data?.freellmapiBaseUrl ?? "";
  const addFlKey = useMutation({
    mutationFn: () => api.addFreeLLMAPIKey({ label: flLabel.trim(), apiKey: flApiKeyInput.trim() }),
    onSuccess: (result) => {
      invalidate();
      if (result.saved) {
        setFlLabel(""); setFlApiKeyInput(""); setDeleteFlKeyId(null);
        setAddFlKeyNotice({ ok: true, message: result.message });
        toast.success("Đã thêm key thống nhất FreeLLMAPI", result.status === "ok" ? `Key ${result.maskedKey} đã qua kiểm tra và đang bật.` : `Key ${result.maskedKey} đã lưu nhưng hiện đang hết lượt (429) — app sẽ dùng khi hạn mức hồi.`);
      } else {
        setAddFlKeyNotice({ ok: false, message: result.message });
        toast.error("Không thêm được key thống nhất FreeLLMAPI", result.message);
      }
    },
    onError: (error) => { setAddFlKeyNotice({ ok: false, message: formatActionError(error) }); toast.fromError(error, "Không thêm được key thống nhất FreeLLMAPI"); },
  });
  const toggleFlKey = useMutation({
    mutationFn: (input: { id: number; enabled: boolean }) => api.setFreeLLMAPIKeyEnabled(input),
    onSuccess: invalidate,
    onError: (error) => toast.fromError(error, "Không đổi được trạng thái key FreeLLMAPI"),
  });
  const removeFlKey = useMutation({
    mutationFn: (id: number) => api.deleteFreeLLMAPIKey({ id }),
    onSuccess: () => { setDeleteFlKeyId(null); invalidate(); toast.success("Đã xóa key thống nhất FreeLLMAPI", "Key đã bị gỡ khỏi máy chủ và không còn tham gia đường FreeLLMAPI."); },
    onError: (error) => toast.fromError(error, "Không xóa được key thống nhất FreeLLMAPI"),
  });
  const testFlKey = useMutation({
    mutationFn: (id: number) => api.testFreeLLMAPIKey({ id }),
    onSuccess: (result) => { invalidate(); if (result.ok) toast.success("Key FreeLLMAPI hoạt động tốt", result.message); else toast.error("Key FreeLLMAPI chưa dùng được", result.message); },
    onError: (error) => toast.fromError(error, "Không kiểm tra được key FreeLLMAPI"),
  });
  const saveFlSettings = useMutation({
    mutationFn: (input: { model: string; visionModel?: string }) => api.setFreeLLMAPISettings({
      model: input.model,
      baseUrl: flBaseUrl.trim(),
      visionModel: (input.visionModel ?? flVisionModel).trim(),
    }),
    onSuccess: (result) => { invalidate(); setFlCustomModel(""); setFlBaseUrlInput(null); setFlVisionModelInput(null); toast.success("Đã đổi cài đặt FreeLLMAPI", `Lượt chữ dùng ${result.model} · lượt ảnh dùng ${result.visionModel}.`); },
    onError: (error) => toast.fromError(error, "Không đổi được cài đặt FreeLLMAPI"),
  });

  const [webUrlInput, setWebUrlInput] = useState<string | null>(null);
  const webUrl = webUrlInput ?? settings.data?.geminiWeb.bridgeUrl ?? "";
  const [webSecretInput, setWebSecretInput] = useState("");
  const [webNotice, setWebNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const [deleteWebConfirm, setDeleteWebConfirm] = useState(false);
  const saveWebBridge = useMutation({
    mutationFn: () => api.saveGeminiWebBridge({ bridgeUrl: webUrl.trim(), secret: webSecretInput.trim() }),
    onSuccess: (result) => {
      invalidate();
      if (result.saved) {
        setWebSecretInput(""); setDeleteWebConfirm(false);
        setWebNotice({ ok: true, message: result.message });
        toast.success("Đã lưu cầu nối Gemini Web (Pro)", "Cầu nối đã qua kiểm tra và đang đăng nhập Google — Gemini Web (Pro) sẽ chạy đầu chuỗi AI.");
      } else {
        setWebNotice({ ok: false, message: result.message });
        toast.error("Chưa lưu được cầu nối", result.message);
      }
    },
    onError: (error) => { setWebNotice({ ok: false, message: formatActionError(error) }); toast.fromError(error, "Không lưu được cầu nối Gemini Web (Pro)"); },
  });
  const probeWebBridge = useMutation({
    mutationFn: () => api.probeGeminiWebBridge({}),
    onSuccess: (result) => { invalidate(); setWebNotice({ ok: result.ok, message: result.message }); if (result.ok) toast.success("Cầu nối hoạt động tốt", result.message); else toast.error("Cầu nối chưa sẵn sàng", result.message); },
    onError: (error) => { setWebNotice({ ok: false, message: formatActionError(error) }); toast.fromError(error, "Không kiểm tra được cầu nối"); },
  });
  const removeWebBridge = useMutation({
    mutationFn: () => api.deleteGeminiWebBridge({}),
    onSuccess: () => { setDeleteWebConfirm(false); setWebUrlInput(""); setWebSecretInput(""); setWebNotice(null); invalidate(); toast.success("Đã xóa cấu hình cầu nối", "Chuỗi AI quay về Gemini API → Groq → FreeLLMAPI → OpenRouter như trước."); },
    onError: (error) => toast.fromError(error, "Không xóa được cấu hình cầu nối"),
  });

  const data = settings.data;
  return <section className="ai-settings">
    <header className="studio-heading"><div><span>Chỉ bạn thấy mục này · học sinh không truy cập được</span><h1>Cài đặt AI</h1><p>Trợ lý giáo viên và <b>Cách 1 (Nhập từ nguồn)</b> gọi theo thứ tự: <b>1) Gemini Web (Pro)</b> qua cầu nối → <b>2) Gemini API</b> → <b>3) Groq</b> → <b>4) FreeLLMAPI</b> → <b>5) OpenRouter</b> (chỉ model “:free”). Đường nào lỗi, hết lượt (429) hoặc chưa có key thì tự rơi xuống đường sau; chưa cấu hình cầu nối thì bắt đầu thẳng từ Gemini API.</p><p>App <b>xoay vòng các key đang bật</b> của mỗi hãng: gặp 429 thì tự chuyển sang key kế tiếp. PDF nhiều trang: mỗi trang một lượt gọi, ráp lại theo thứ tự. Cách 2 tách thuần code, không gọi API nên không dùng key nào.</p></div></header>
    {settings.isError ? (
      <div className="inline-empty" role="alert" style={{ borderColor: "rgba(220,38,38,0.35)", marginBottom: 14 }}>
        <b>Không tải được Cài đặt AI</b>
        <span>{String(settings.error)}</span>
        <button type="button" className="secondary" onClick={() => void settings.refetch()}>Thử lại</button>
      </div>
    ) : null}

    <div className="data-panel ai-panel">
      <div className="panel-head"><h3>Bật/tắt từng hãng AI</h3><span>Tắt hãng nào thì lượt gọi bỏ qua hãng đó, qua hãng kế tiếp đang bật</span></div>
      <div className="ai-provider-list">
        {AI_PROVIDERS.map((provider, index) => {
          const isLoaded = Boolean(data);
          const enabled = isLoaded ? Boolean(data?.providerEnabled[provider.field]) : false;
          const next = isLoaded ? AI_PROVIDERS.slice(index + 1).find((item) => Boolean(data?.providerEnabled[item.field])) : undefined;
          return <div key={provider.key} className={`ai-provider-row${!isLoaded || enabled ? "" : " disabled"}`}>
            <span className="ai-provider-order" aria-hidden="true">{provider.order}</span>
            <div className="ai-provider-main">
              <b>{provider.label}</b>
              <p>{!isLoaded ? (settings.isError ? "Chưa tải được trạng thái — bấm Thử lại phía trên." : "Đang đồng bộ trạng thái thực tế từ máy chủ…") : enabled ? provider.note : next ? `Đang tắt — bỏ qua, chuyển tới ${next.order}) ${next.label}` : "Đang tắt — phía sau không còn hãng nào đang bật"}</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={enabled}
              aria-label={`${enabled ? "Tắt" : "Bật"} ${provider.label}`}
              className={`ai-provider-switch${enabled ? " on" : ""}`}
              disabled={!isLoaded || toggleProvider.isPending}
              onClick={() => toggleProvider.mutate({ provider: provider.key, enabled: !enabled })}
            >
              <span className="ai-switch-track" aria-hidden="true"><span className="ai-switch-thumb" /></span>
              <span>{!isLoaded ? (settings.isError ? "Lỗi tải" : "Đang tải…") : enabled ? "Đang bật" : "Đang tắt"}</span>
            </button>
          </div>;
        })}
      </div>
      {data && AI_PROVIDERS.every((provider) => !data.providerEnabled[provider.field])
        ? <p className="ai-add-notice bad" role="alert">Cả năm hãng đang tắt — mọi lượt gọi AI sẽ báo lỗi ngay. Hãy bật lại ít nhất một hãng.</p>
        : null}
    </div>

    <details className="data-panel ai-panel ai-details">
      <summary className="ai-details-summary"><span className="ai-details-title">1) Gemini Web (Pro) — cầu nối</span><span className="ai-details-status">{data ? (data.geminiWeb.configured ? "Sẵn sàng" : data.geminiWeb.hasConfig ? "Probe chưa qua" : "Chưa cấu hình") : "Đang tải…"}</span></summary>
      <div className="ai-details-body">
      <p className="form-note">Dùng gói Gemini Pro qua cầu nối trên máy của bạn. App không giữ cookie Google; lượt có ảnh không qua cầu nối.</p>
      <p className="form-note"><b>Lưu ý:</b> tự động hóa chat web là cách không chính thức, Google có thể hạn chế tài khoản. Cầu nối lỗi thì app tự chuyển hãng sau.</p>
      {data?.geminiWeb.hasConfig ? <div className="ai-key-list"><article className={`ai-key-row${data.geminiWeb.configured ? "" : " disabled"}`}>
        <div className="ai-key-main">
          <b>{data.geminiWeb.bridgeUrl}</b>
          <code>{data.geminiWeb.maskedSecret}</code>
          <span className={`ai-key-status tone-${data.geminiWeb.status === "ok" ? "ok" : data.geminiWeb.status === "not_logged_in" ? "warn" : data.geminiWeb.status === "error" ? "bad" : "muted"}`}>{data.geminiWeb.status === "ok" ? "Cầu nối sẵn sàng" : data.geminiWeb.status === "not_logged_in" ? "Chưa đăng nhập Google" : data.geminiWeb.status === "error" ? "Lỗi gần nhất" : "Chưa kiểm tra"}</span>
        </div>
        <p className="ai-key-meta">Hôm nay đã gọi {data.geminiWeb.callsToday} lượt qua cầu nối (app tự đếm){data.geminiWeb.lastUsedAt ? ` · dùng gần nhất ${formatDateTime(data.geminiWeb.lastUsedAt)}` : " · chưa dùng lần nào"}{data.geminiWeb.lastProbedAt ? ` · kiểm tra gần nhất ${formatDateTime(data.geminiWeb.lastProbedAt)}` : ""}</p>
        {data.geminiWeb.lastError ? <p className="ai-key-error">Lỗi gần nhất: {data.geminiWeb.lastError}</p> : null}
        <div className="row-actions">
          <button type="button" className="secondary" disabled={probeWebBridge.isPending} onClick={() => { setWebNotice(null); probeWebBridge.mutate(); }}>{probeWebBridge.isPending ? "Đang kiểm tra…" : "Kiểm tra lại cầu nối"}</button>
          {deleteWebConfirm
            ? <><button type="button" className="danger" disabled={removeWebBridge.isPending} onClick={() => removeWebBridge.mutate()}>Xóa hẳn cấu hình cầu nối</button><button type="button" className="text-button" onClick={() => setDeleteWebConfirm(false)}>Hủy</button></>
            : <button type="button" className="ai-trash-button" aria-label="Xóa cấu hình cầu nối Gemini Web" title="Xóa cấu hình cầu nối" onClick={() => setDeleteWebConfirm(true)}><TrashIcon /><span>Xóa cấu hình</span></button>}
        </div>
      </article></div> : null}
      <form className="ai-add-key" onSubmit={(event) => { event.preventDefault(); if (webUrl.trim().length >= 8 && webSecretInput.trim().length >= 4) { setWebNotice(null); saveWebBridge.mutate(); } }}>
        <Field required label="Bridge URL (địa chỉ cầu nối trên máy của bạn)"><input value={webUrl} onChange={(event) => setWebUrlInput(event.target.value)} placeholder="Ví dụ: https://… (địa chỉ tunnel trỏ về cầu nối, cổng 8787)" maxLength={500} autoComplete="off" spellCheck={false} /></Field>
        <Field required label="Bridge Secret"><input type="password" value={webSecretInput} onChange={(event) => setWebSecretInput(event.target.value)} placeholder={data?.geminiWeb.hasConfig ? `Đã lưu: ${data.geminiWeb.maskedSecret} — gõ secret mới nếu muốn đổi, hoặc gõ lại secret cũ khi đổi URL` : "Dán Bridge Secret trùng với secret lúc chạy cầu nối"} autoComplete="off" spellCheck={false} /></Field>
        <button type="submit" className="primary" disabled={saveWebBridge.isPending || webUrl.trim().length < 8 || webSecretInput.trim().length < 4}>{saveWebBridge.isPending ? "Đang kiểm tra cầu nối…" : "Kiểm tra & lưu cầu nối"}</button>
      </form>
      {webNotice ? <p className={webNotice.ok ? "ai-add-notice ok" : "ai-add-notice bad"} role={webNotice.ok ? "status" : "alert"}>{webNotice.message}</p> : null}
      <p className="form-note">Chỉ lưu khi cầu nối đang chạy và đã đăng nhập Google. Secret chỉ hiện dạng che.</p>
      {data?.geminiWebRecentAttempts.length ? <details className="ai-attempt-list ai-attempt-details">
        <summary>Các lần thử cầu nối gần đây ({data.geminiWebRecentAttempts.length})</summary>
        {data.geminiWebRecentAttempts.map((attempt) => {
          const outcomeMeta = {
            ok: { label: "Qua kiểm tra / gọi thành công", tone: "ok" },
            not_logged_in: { label: "Chưa đăng nhập Google", tone: "warn" },
            unreachable: { label: "Không kết nối được cầu nối", tone: "bad" },
            timeout: { label: "Cầu nối phản hồi quá lâu", tone: "warn" },
            error: { label: "Lỗi cầu nối", tone: "bad" },
          }[attempt.outcome];
          return <article key={attempt.id} className="ai-attempt-row">
            <div className="ai-key-main">
              <b>Gemini Web (Pro)</b>
              <code>{attempt.maskedSecret}</code>
              <span className={`ai-key-status tone-${outcomeMeta.tone}`}>{outcomeMeta.label}</span>
              <span className="ai-key-meta">{attempt.source === "save" ? "Lưu cấu hình" : attempt.source === "probe" ? "Kiểm tra lại" : "Lượt gọi AI"} · {formatDateTime(attempt.createdAt)}</span>
              <button type="button" className="ai-trash-button" aria-label="Xóa dòng lịch sử thử này" title="Xóa dòng lịch sử thử này" disabled={removeAttempt.isPending} onClick={() => removeAttempt.mutate({ provider: "gemini-web", id: attempt.id })}><TrashIcon /></button>
            </div>
            <p className="ai-key-meta">{attempt.message}</p>
          </article>;
        })}
      </details> : null}
      {!data?.geminiWeb.hasConfig && !settings.isPending ? <div className="inline-empty"><b>Chưa cấu hình cầu nối.</b><span>Chuỗi AI đang bắt đầu từ Gemini API như trước. Muốn dùng Gemini Web (Pro): chạy chương trình cầu nối trên máy của bạn (đăng nhập sẵn tài khoản Google có gói Pro), rồi nhập Bridge URL + Bridge Secret ở form trên và bấm “Kiểm tra &amp; lưu cầu nối”.</span></div> : null}
      </div>
    </details>

    <details className="data-panel ai-panel ai-details">
      <summary className="ai-details-summary"><span className="ai-details-title">2) Gemini API — model + key</span><span className="ai-details-status">{data ? `${data.model} · ${data.keys.filter((key) => key.enabled).length}/${data.keys.length} key bật` : "Đang tải…"}</span></summary>
      <div className="ai-details-body">
      <h4 className="ai-subhead">Model</h4>
      <div className="ai-model-options" role="radiogroup" aria-label="Chọn model Gemini">
        {(data?.models ?? []).map((model) => {
          const active = (data?.model ?? "gemini-flash-latest") === model.id;
          return <button key={model.id} type="button" role="radio" aria-checked={active} className={`ai-model-option${active ? " active" : ""}`} disabled={saveModel.isPending || active} onClick={() => saveModel.mutate(model.id as "gemini-flash-latest" | "gemini-flash-lite-latest")}>
            <b>{model.id === "gemini-flash-lite-latest" ? "Flash-Lite" : "Flash"}</b>
            <span>{model.label}</span>
            {active ? <em>Đang dùng</em> : null}
          </button>;
        })}
      </div>
      <p className="form-note">Flash mặc định; Flash-Lite hạn mức thoáng hơn.</p>
      <h4 className="ai-subhead">API key</h4>
      <p className="form-note">Lấy key ở <b>Google AI Studio</b>. Hạn mức tính theo project, không theo key. Key chỉ hiện dạng che, đừng gửi qua chat.</p>
      <form className="ai-add-key" onSubmit={(event) => { event.preventDefault(); if (apiKeyInput.trim().length >= 20) { setAddKeyNotice(null); addKey.mutate(); } }}>
        <Field label="Tên gợi nhớ cho key (ví dụ: Key project 1)"><input value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Key project 1" maxLength={80} autoComplete="off" /></Field>
        <Field required label="API key Gemini"><input type="password" value={apiKeyInput} onChange={(event) => setApiKeyInput(event.target.value)} placeholder="Dán API key (AIza…) vào đây" autoComplete="off" spellCheck={false} /></Field>
        <button type="submit" className="primary" disabled={addKey.isPending || apiKeyInput.trim().length < 20}>{addKey.isPending ? "Đang kiểm tra key…" : "Kiểm tra & thêm key"}</button>
      </form>
      {addKeyNotice ? <p className={addKeyNotice.ok ? "ai-add-notice ok" : "ai-add-notice bad"} role={addKeyNotice.ok ? "status" : "alert"}>{addKeyNotice.message}</p> : null}
      <p className="form-note">Key sai không lưu; key hết lượt (429) vẫn lưu.</p>
      {data?.recentAttempts.length ? <details className="ai-attempt-list ai-attempt-details">
        <summary>Các lần thử gần đây ({data.recentAttempts.length})</summary>
        {data.recentAttempts.map((attempt) => {
          const outcomeMeta = {
            ok: { label: "Qua kiểm tra", tone: "ok" },
            rate_limited: { label: "Hết lượt (429)", tone: "warn" },
            invalid: { label: "Google từ chối key", tone: "bad" },
            privileged_unavailable: { label: "Không gọi được Gemini từ cách mở này", tone: "bad" },
            timeout: { label: "Gemini phản hồi quá 30 giây (quá tải)", tone: "warn" },
            error: { label: "Chưa kiểm chứng được", tone: "bad" },
          }[attempt.outcome];
          return <article key={attempt.id} className="ai-attempt-row">
            <div className="ai-key-main">
              <b>{attempt.label || "Key không tên"}</b>
              <code>{attempt.maskedKey}</code>
              <span className={`ai-key-status tone-${outcomeMeta.tone}`}>{outcomeMeta.label}</span>
              <span className="ai-key-meta">{attempt.source === "add" ? "Thêm key" : "Kiểm tra lại"} · {formatDateTime(attempt.createdAt)}{attempt.httpStatus ? ` · HTTP ${attempt.httpStatus}` : ""} · model {attempt.model}</span>
              <button type="button" className="ai-trash-button" aria-label="Xóa dòng lịch sử thử này" title="Xóa dòng lịch sử thử này" disabled={removeAttempt.isPending} onClick={() => removeAttempt.mutate({ provider: "gemini", id: attempt.id })}><TrashIcon /></button>
            </div>
            <p className="ai-key-meta">{attempt.message}</p>
          </article>;
        })}
      </details> : null}
      {settings.isPending ? <div className="loading">Đang tải danh sách key…</div>
        : settings.isError ? <div className="inline-empty" role="alert"><b>Không tải được cài đặt AI</b><span>{String(settings.error)}</span><button type="button" className="secondary" onClick={() => void settings.refetch()}>Thử lại</button></div>
        : !data?.keys.length ? <div className="inline-empty"><b>Chưa có API key nào.</b><span>Thêm ít nhất một key để Trợ lý giáo viên và Cách 1 (Nhập từ nguồn) hoạt động. Trong lúc chưa có key, các tính năng thuần code (Cách 2, đếm số liệu, sinh đề…) vẫn chạy bình thường.</span></div>
        : <div className="ai-key-list">{data.keys.map((key) => {
          const meta = geminiStatusMeta[key.status];
          return <article key={key.id} className={`ai-key-row${key.enabled ? "" : " disabled"}`}>
            <div className="ai-key-main">
              <b>{key.label || "Key không tên"}</b>
              <code>{key.maskedKey}</code>
              <span className={`ai-key-status tone-${meta.tone}`}>{key.enabled ? meta.label : "Đã tắt"}</span>
            </div>
            <p className="ai-key-meta">Hôm nay đã gọi {key.callsToday} lượt (app tự đếm){key.lastUsedAt ? ` · dùng gần nhất ${formatDateTime(key.lastUsedAt)}` : " · chưa dùng lần nào"}</p>
            {key.lastError && key.status !== "ok" ? <p className="ai-key-error">Lỗi gần nhất: {key.lastError}</p> : null}
            <div className="row-actions">
              <button type="button" className="secondary" disabled={testKey.isPending} onClick={() => testKey.mutate(key.id)}>Kiểm tra</button>
              <button type="button" className="secondary" disabled={toggleKey.isPending} onClick={() => toggleKey.mutate({ id: key.id, enabled: !key.enabled })}>{key.enabled ? "Tắt key" : "Bật key"}</button>
              {deleteKeyId === key.id
                ? <><button type="button" className="danger" disabled={removeKey.isPending} onClick={() => removeKey.mutate(key.id)}>Xóa hẳn key “{key.label || key.maskedKey}”</button><button type="button" className="text-button" onClick={() => setDeleteKeyId(null)}>Hủy</button></>
                : <button type="button" className="ai-trash-button" aria-label={`Xóa key ${key.label || key.maskedKey}`} title="Xóa key này" onClick={() => setDeleteKeyId(key.id)}><TrashIcon /><span>Xóa</span></button>}
            </div>
          </article>;
        })}</div>}
      </div>
    </details>

    <details className="data-panel ai-panel ai-details">
      <summary className="ai-details-summary"><span className="ai-details-title">3) Groq — model + key</span><span className="ai-details-status">{data ? `${data.groqModel} · ${data.groqKeys.filter((key) => key.enabled).length}/${data.groqKeys.length} key bật` : "Đang tải…"}</span></summary>
      <div className="ai-details-body">
      <h4 className="ai-subhead">Model</h4>
      <div className="ai-model-options" role="radiogroup" aria-label="Chọn model Groq">
        {(data?.groqModels ?? []).map((model) => {
          const active = (data?.groqModel ?? "gpt-oss-120b") === model.id;
          return <button key={model.id} type="button" role="radio" aria-checked={active} className={`ai-model-option${active ? " active" : ""}`} disabled={saveGroqModel.isPending || active} onClick={() => saveGroqModel.mutate(model.id as "gpt-oss-120b" | "qwen3.8-27b")}>
            <b>{model.id === "gpt-oss-120b" ? "GPT-OSS 120B" : "Qwen 3.8 27B"}</b>
            <span>{model.label}</span>
            {active ? <em>Đang dùng</em> : null}
          </button>;
        })}
      </div>
      <p className="form-note">Cả hai model đều thuộc gói miễn phí của Groq. GPT-OSS 120B là mặc định; Qwen 3.8 27B là lựa chọn thứ hai khi bạn muốn đổi model dự phòng.</p>
      <h4 className="ai-subhead">API key</h4>
      <p className="form-note">Lấy key ở <b>Groq Console</b>, không cần thẻ. Hạn mức tính theo tài khoản. Key chỉ hiện dạng che.</p>
      <form className="ai-add-key" onSubmit={(event) => { event.preventDefault(); if (groqApiKeyInput.trim().length >= 20) { setAddGroqKeyNotice(null); addGroqKey.mutate(); } }}>
        <Field label="Tên gợi nhớ cho key (ví dụ: Key Groq chính)"><input value={groqLabel} onChange={(event) => setGroqLabel(event.target.value)} placeholder="Key Groq chính" maxLength={80} autoComplete="off" /></Field>
        <Field required label="API key Groq"><input type="password" value={groqApiKeyInput} onChange={(event) => setGroqApiKeyInput(event.target.value)} placeholder="Dán API key (gsk_…) vào đây" autoComplete="off" spellCheck={false} /></Field>
        <button type="submit" className="primary" disabled={addGroqKey.isPending || groqApiKeyInput.trim().length < 20}>{addGroqKey.isPending ? "Đang kiểm tra key…" : "Kiểm tra & thêm key Groq"}</button>
      </form>
      {addGroqKeyNotice ? <p className={addGroqKeyNotice.ok ? "ai-add-notice ok" : "ai-add-notice bad"} role={addGroqKeyNotice.ok ? "status" : "alert"}>{addGroqKeyNotice.message}</p> : null}
      <p className="form-note">Key sai không lưu; key hết lượt (429) vẫn lưu.</p>
      {data?.groqRecentAttempts.length ? <details className="ai-attempt-list ai-attempt-details">
        <summary>Các lần thử Groq gần đây ({data.groqRecentAttempts.length})</summary>
        {data.groqRecentAttempts.map((attempt) => {
          const outcomeMeta = {
            ok: { label: "Qua kiểm tra", tone: "ok" },
            rate_limited: { label: "Hết lượt (429)", tone: "warn" },
            invalid: { label: "Groq từ chối key", tone: "bad" },
            privileged_unavailable: { label: "Không gọi được Groq từ cách mở này", tone: "bad" },
            timeout: { label: "Groq phản hồi quá 30 giây", tone: "warn" },
            error: { label: "Chưa kiểm chứng được", tone: "bad" },
          }[attempt.outcome];
          return <article key={attempt.id} className="ai-attempt-row">
            <div className="ai-key-main">
              <b>{attempt.label || "Key không tên"}</b>
              <code>{attempt.maskedKey}</code>
              <span className={`ai-key-status tone-${outcomeMeta.tone}`}>{outcomeMeta.label}</span>
              <span className="ai-key-meta">{attempt.source === "add" ? "Thêm key" : "Kiểm tra lại"} · {formatDateTime(attempt.createdAt)}{attempt.httpStatus ? ` · HTTP ${attempt.httpStatus}` : ""} · model {attempt.model}</span>
              <button type="button" className="ai-trash-button" aria-label="Xóa dòng lịch sử thử này" title="Xóa dòng lịch sử thử này" disabled={removeAttempt.isPending} onClick={() => removeAttempt.mutate({ provider: "groq", id: attempt.id })}><TrashIcon /></button>
            </div>
            <p className="ai-key-meta">{attempt.message}</p>
          </article>;
        })}
      </details> : null}
      {settings.isPending ? <div className="loading">Đang tải danh sách key…</div>
        : settings.isError ? <div className="inline-empty" role="alert"><b>Không tải được cài đặt AI</b><span>{String(settings.error)}</span><button type="button" className="secondary" onClick={() => void settings.refetch()}>Thử lại</button></div>
        : !data?.groqKeys.length ? <div className="inline-empty"><b>Chưa có API key Groq nào.</b><span>Thêm một key Groq để app có đường dự phòng khi Gemini quá tải hoặc hết lượt — và để chạy ngay bằng Groq trong lúc bạn chưa có key Gemini. Trong lúc chưa có key nào, các tính năng thuần code (Cách 2, đếm số liệu, sinh đề…) vẫn chạy bình thường.</span></div>
        : <div className="ai-key-list">{data.groqKeys.map((key) => {
          const meta = geminiStatusMeta[key.status];
          return <article key={key.id} className={`ai-key-row${key.enabled ? "" : " disabled"}`}>
            <div className="ai-key-main">
              <b>{key.label || "Key không tên"}</b>
              <code>{key.maskedKey}</code>
              <span className={`ai-key-status tone-${meta.tone}`}>{key.enabled ? meta.label : "Đã tắt"}</span>
            </div>
            <p className="ai-key-meta">Hôm nay đã gọi {key.callsToday} lượt (app tự đếm){key.lastUsedAt ? ` · dùng gần nhất ${formatDateTime(key.lastUsedAt)}` : " · chưa dùng lần nào"}</p>
            {key.lastError && key.status !== "ok" ? <p className="ai-key-error">Lỗi gần nhất: {key.lastError}</p> : null}
            <div className="row-actions">
              <button type="button" className="secondary" disabled={testGroqKey.isPending} onClick={() => testGroqKey.mutate(key.id)}>Kiểm tra</button>
              <button type="button" className="secondary" disabled={toggleGroqKey.isPending} onClick={() => toggleGroqKey.mutate({ id: key.id, enabled: !key.enabled })}>{key.enabled ? "Tắt key" : "Bật key"}</button>
              {deleteGroqKeyId === key.id
                ? <><button type="button" className="danger" disabled={removeGroqKey.isPending} onClick={() => removeGroqKey.mutate(key.id)}>Xóa hẳn key “{key.label || key.maskedKey}”</button><button type="button" className="text-button" onClick={() => setDeleteGroqKeyId(null)}>Hủy</button></>
                : <button type="button" className="ai-trash-button" aria-label={`Xóa key Groq ${key.label || key.maskedKey}`} title="Xóa key này" onClick={() => setDeleteGroqKeyId(key.id)}><TrashIcon /><span>Xóa</span></button>}
            </div>
          </article>;
        })}</div>}
      </div>
    </details>

    <details className="data-panel ai-panel ai-details">
      <summary className="ai-details-summary"><span className="ai-details-title">4) FreeLLMAPI — model + key thống nhất</span><span className="ai-details-status">{data ? `${data.freellmapiModel} · vision ${data.freellmapiVisionModel} · ${data.freellmapiKeys.filter((key) => key.enabled).length}/${data.freellmapiKeys.length} key bật` : "Đang tải…"}</span></summary>
      <div className="ai-details-body">
      <h4 className="ai-subhead">Model</h4>
      <div className="ai-model-options" role="radiogroup" aria-label="Chọn model FreeLLMAPI">
        {(data?.freellmapiModels ?? []).map((model) => {
          const active = (data?.freellmapiModel ?? "auto") === model.id;
          return <button key={model.id} type="button" role="radio" aria-checked={active} className={`ai-model-option${active ? " active" : ""}`} disabled={saveFlSettings.isPending || active} onClick={() => saveFlSettings.mutate({ model: model.id })}>
            <b>{model.id === "auto" ? "Auto" : model.id === "fusion" ? "Fusion" : model.id}</b>
            <span>{model.label}</span>
            {active ? <em>Đang dùng</em> : null}
          </button>;
        })}
      </div>
      {data?.freellmapiModel && !(data?.freellmapiModels ?? []).some((model) => model.id === data.freellmapiModel) ? <p className="form-note">Model đang dùng: <code>{data.freellmapiModel}</code> (model tự nhập của bạn — không nằm trong danh sách có sẵn).</p> : null}
      <form className="ai-add-key" onSubmit={(event) => { event.preventDefault(); if (flCustomModel.trim()) saveFlSettings.mutate({ model: flCustomModel.trim() }); }}>
        <Field required label="Hoặc tự nhập model khác của router"><input value={flCustomModel} onChange={(event) => setFlCustomModel(event.target.value)} placeholder="Ví dụ: openai/gpt-oss-120b:free" maxLength={160} autoComplete="off" spellCheck={false} /></Field>
        <button type="submit" className="secondary" disabled={saveFlSettings.isPending || !flCustomModel.trim()}>Dùng model này</button>
      </form>
      <form className="ai-add-key" onSubmit={(event) => { event.preventDefault(); if (flVisionModel.trim()) saveFlSettings.mutate({ model: data?.freellmapiModel ?? "auto", visionModel: flVisionModel.trim() }); }}>
        <Field required label="Model vision cho lượt ảnh (không dùng auto)"><input value={flVisionModel} onChange={(event) => setFlVisionModelInput(event.target.value)} placeholder="auto:vision" maxLength={160} autoComplete="off" spellCheck={false} /></Field>
        <p className="form-note">Tạo chain tên <b>vision</b> trong dashboard FreeLLMAPI, chỉ gồm model đọc được ảnh, rồi để <code>auto:vision</code> ở đây — hoặc nhập một model vision cụ thể.</p>
        <button type="submit" className="secondary" disabled={saveFlSettings.isPending || !flVisionModel.trim()}>Lưu model vision</button>
      </form>
      <form className="ai-add-key" onSubmit={(event) => { event.preventDefault(); if (flBaseUrl.trim()) saveFlSettings.mutate({ model: data?.freellmapiModel ?? "auto" }); }}>
        <Field required label="Địa chỉ router FreeLLMAPI"><input value={flBaseUrl} onChange={(event) => setFlBaseUrlInput(event.target.value)} placeholder="http://freellmapi:3001/v1" maxLength={500} autoComplete="off" spellCheck={false} /></Field>
        <button type="submit" className="secondary" disabled={saveFlSettings.isPending || !flBaseUrl.trim()}>Lưu địa chỉ router</button>
      </form>
      <p className="form-note">Model <b>auto/fusion</b> cho lượt chữ. Lượt ảnh dùng model vision riêng ở trên, không dùng auto.</p>
      <h4 className="ai-subhead">Key thống nhất</h4>
      <p className="form-note">Lấy key thống nhất trong <b>dashboard FreeLLMAPI</b>. Key từng hãng thêm trong dashboard đó. Key chỉ hiện dạng che.</p>
      <p className="form-note"><b>Minh bạch:</b> FreeLLMAPI chuyển yêu cầu tới hãng bạn đã gắn key; một số host miễn phí có thể dùng prompt để huấn luyện.</p>
      <form className="ai-add-key" onSubmit={(event) => { event.preventDefault(); if (flApiKeyInput.trim().length >= 20) { setAddFlKeyNotice(null); addFlKey.mutate(); } }}>
        <Field label="Tên gợi nhớ cho key (ví dụ: Key FreeLLMAPI chính)"><input value={flLabel} onChange={(event) => setFlLabel(event.target.value)} placeholder="Key FreeLLMAPI chính" maxLength={80} autoComplete="off" /></Field>
        <Field required label="Key thống nhất FreeLLMAPI"><input type="password" value={flApiKeyInput} onChange={(event) => setFlApiKeyInput(event.target.value)} placeholder="Dán key (freellmapi-…) vào đây" autoComplete="off" spellCheck={false} /></Field>
        <button type="submit" className="primary" disabled={addFlKey.isPending || flApiKeyInput.trim().length < 20}>{addFlKey.isPending ? "Đang kiểm tra key…" : "Kiểm tra & thêm key FreeLLMAPI"}</button>
      </form>
      {addFlKeyNotice ? <p className={addFlKeyNotice.ok ? "ai-add-notice ok" : "ai-add-notice bad"} role={addFlKeyNotice.ok ? "status" : "alert"}>{addFlKeyNotice.message}</p> : null}
      <p className="form-note">Kiểm tra bằng GET /models, không tốn lượt AI. Key sai không lưu; hết lượt vẫn lưu.</p>
      {data?.freellmapiRecentAttempts.length ? <details className="ai-attempt-list ai-attempt-details">
        <summary>Các lần thử FreeLLMAPI gần đây ({data.freellmapiRecentAttempts.length})</summary>
        {data.freellmapiRecentAttempts.map((attempt) => {
          const outcomeMeta = {
            ok: { label: "Qua kiểm tra", tone: "ok" },
            rate_limited: { label: "Hết lượt (429)", tone: "warn" },
            invalid: { label: "FreeLLMAPI từ chối key", tone: "bad" },
            privileged_unavailable: { label: "Không gọi được FreeLLMAPI từ cách mở này", tone: "bad" },
            timeout: { label: "FreeLLMAPI phản hồi quá 30 giây", tone: "warn" },
            error: { label: "Chưa kiểm chứng được", tone: "bad" },
          }[attempt.outcome];
          return <article key={attempt.id} className="ai-attempt-row">
            <div className="ai-key-main">
              <b>{attempt.label || "Key không tên"}</b>
              <code>{attempt.maskedKey}</code>
              <span className={`ai-key-status tone-${outcomeMeta.tone}`}>{outcomeMeta.label}</span>
              <span className="ai-key-meta">{attempt.source === "add" ? "Thêm key" : "Kiểm tra lại"} · {formatDateTime(attempt.createdAt)}{attempt.httpStatus ? ` · HTTP ${attempt.httpStatus}` : ""} · model {attempt.model}</span>
              <button type="button" className="ai-trash-button" aria-label="Xóa dòng lịch sử thử này" title="Xóa dòng lịch sử thử này" disabled={removeAttempt.isPending} onClick={() => removeAttempt.mutate({ provider: "freellmapi", id: attempt.id })}><TrashIcon /></button>
            </div>
            <p className="ai-key-meta">{attempt.message}</p>
          </article>;
        })}
      </details> : null}
      {settings.isPending ? <div className="loading">Đang tải danh sách key…</div>
        : settings.isError ? <div className="inline-empty" role="alert"><b>Không tải được cài đặt AI</b><span>{String(settings.error)}</span><button type="button" className="secondary" onClick={() => void settings.refetch()}>Thử lại</button></div>
        : !data?.freellmapiKeys.length ? <div className="inline-empty"><b>Chưa có key thống nhất FreeLLMAPI nào.</b><span>Thêm một key thống nhất để app còn dùng được router gom key miễn phí của nhiều hãng. Trong lúc chưa có key nào, các tính năng thuần code (Cách 2, đếm số liệu, sinh đề…) vẫn chạy bình thường và chuỗi AI vẫn rơi xuống OpenRouter như cũ.</span></div>
        : <div className="ai-key-list">{data.freellmapiKeys.map((key) => {
          const meta = geminiStatusMeta[key.status];
          return <article key={key.id} className={`ai-key-row${key.enabled ? "" : " disabled"}`}>
            <div className="ai-key-main">
              <b>{key.label || "Key không tên"}</b>
              <code>{key.maskedKey}</code>
              <span className={`ai-key-status tone-${meta.tone}`}>{key.enabled ? meta.label : "Đã tắt"}</span>
            </div>
            <p className="ai-key-meta">Hôm nay đã gọi {key.callsToday} lượt qua router (app tự đếm){key.lastUsedAt ? ` · dùng gần nhất ${formatDateTime(key.lastUsedAt)}` : " · chưa dùng lần nào"}</p>
            {key.lastError && key.status !== "ok" ? <p className="ai-key-error">Lỗi gần nhất: {key.lastError}</p> : null}
            <div className="row-actions">
              <button type="button" className="secondary" disabled={testFlKey.isPending} onClick={() => testFlKey.mutate(key.id)}>Kiểm tra</button>
              <button type="button" className="secondary" disabled={toggleFlKey.isPending} onClick={() => toggleFlKey.mutate({ id: key.id, enabled: !key.enabled })}>{key.enabled ? "Tắt key" : "Bật key"}</button>
              {deleteFlKeyId === key.id
                ? <><button type="button" className="danger" disabled={removeFlKey.isPending} onClick={() => removeFlKey.mutate(key.id)}>Xóa hẳn key “{key.label || key.maskedKey}”</button><button type="button" className="text-button" onClick={() => setDeleteFlKeyId(null)}>Hủy</button></>
                : <button type="button" className="ai-trash-button" aria-label={`Xóa key FreeLLMAPI ${key.label || key.maskedKey}`} title="Xóa key này" onClick={() => setDeleteFlKeyId(key.id)}><TrashIcon /><span>Xóa</span></button>}
            </div>
          </article>;
        })}</div>}
      </div>
    </details>

    <details className="data-panel ai-panel ai-details">
      <summary className="ai-details-summary"><span className="ai-details-title">5) OpenRouter — model + key</span><span className="ai-details-status">{data ? `${data.openrouterModel} · ${data.openrouterKeys.filter((key) => key.enabled).length}/${data.openrouterKeys.length} key bật` : "Đang tải…"}</span></summary>
      <div className="ai-details-body">
      <h4 className="ai-subhead">Model</h4>
      <div className="ai-model-options" role="radiogroup" aria-label="Chọn model OpenRouter">
        {(data?.openrouterModels ?? []).map((model) => {
          const active = (data?.openrouterModel ?? "nvidia/nemotron-3.5-super-vl:free") === model.id;
          return <button key={model.id} type="button" role="radio" aria-checked={active} className={`ai-model-option${active ? " active" : ""}`} disabled={saveOrModel.isPending || active} onClick={() => saveOrModel.mutate(model.id)}>
            <b>{model.id.split("/").pop()?.replace(":free", "") ?? model.id}</b>
            <span>{model.label}</span>
            {active ? <em>Đang dùng</em> : null}
          </button>;
        })}
      </div>
      {data?.openrouterModel && !(data?.openrouterModels ?? []).some((model) => model.id === data.openrouterModel) ? <p className="form-note">Model đang dùng: <code>{data.openrouterModel}</code> (model tự nhập của bạn — không nằm trong danh sách có sẵn).</p> : null}
      <form className="ai-add-key" onSubmit={(event) => { event.preventDefault(); if (orCustomModel.trim().endsWith(":free")) saveOrModel.mutate(orCustomModel.trim()); }}>
        <Field required label="Hoặc tự nhập model “:free” khác"><input value={orCustomModel} onChange={(event) => setOrCustomModel(event.target.value)} placeholder="Ví dụ: nhà/model:free" maxLength={160} autoComplete="off" spellCheck={false} /></Field>
        <button type="submit" className="secondary" disabled={saveOrModel.isPending || !orCustomModel.trim().endsWith(":free")}>Dùng model này</button>
      </form>
      <p className="form-note">Model có sẵn đều miễn phí và đọc được ảnh. Model tự nhập phải kết thúc <b>:free</b>.</p>
      <h4 className="ai-subhead">API key</h4>
      <p className="form-note">Lấy key ở <b>openrouter.ai</b>. Gói miễn phí khoảng 20 lượt/phút, 50 lượt/ngày. Key chỉ hiện dạng che.</p>
      <p className="form-note"><b>Minh bạch:</b> OpenRouter chuyển yêu cầu tới hãng bên thứ ba; một số host miễn phí có thể dùng prompt để huấn luyện.</p>
      <form className="ai-add-key" onSubmit={(event) => { event.preventDefault(); if (orApiKeyInput.trim().length >= 20) { setAddOrKeyNotice(null); addOrKey.mutate(); } }}>
        <Field label="Tên gợi nhớ cho key (ví dụ: Key OpenRouter chính)"><input value={orLabel} onChange={(event) => setOrLabel(event.target.value)} placeholder="Key OpenRouter chính" maxLength={80} autoComplete="off" /></Field>
        <Field required label="API key OpenRouter"><input type="password" value={orApiKeyInput} onChange={(event) => setOrApiKeyInput(event.target.value)} placeholder="Dán API key (sk-or-v1-…) vào đây" autoComplete="off" spellCheck={false} /></Field>
        <button type="submit" className="primary" disabled={addOrKey.isPending || orApiKeyInput.trim().length < 20}>{addOrKey.isPending ? "Đang kiểm tra key…" : "Kiểm tra & thêm key OpenRouter"}</button>
      </form>
      {addOrKeyNotice ? <p className={addOrKeyNotice.ok ? "ai-add-notice ok" : "ai-add-notice bad"} role={addOrKeyNotice.ok ? "status" : "alert"}>{addOrKeyNotice.message}</p> : null}
      <p className="form-note">Key sai không lưu; key hết lượt (429) vẫn lưu.</p>
      {data?.openrouterRecentAttempts.length ? <details className="ai-attempt-list ai-attempt-details">
        <summary>Các lần thử OpenRouter gần đây ({data.openrouterRecentAttempts.length})</summary>
        {data.openrouterRecentAttempts.map((attempt) => {
          const outcomeMeta = {
            ok: { label: "Qua kiểm tra", tone: "ok" },
            rate_limited: { label: "Hết lượt (429)", tone: "warn" },
            invalid: { label: "OpenRouter từ chối key", tone: "bad" },
            privileged_unavailable: { label: "Không gọi được OpenRouter từ cách mở này", tone: "bad" },
            timeout: { label: "OpenRouter phản hồi quá 30 giây", tone: "warn" },
            error: { label: "Chưa kiểm chứng được", tone: "bad" },
          }[attempt.outcome];
          return <article key={attempt.id} className="ai-attempt-row">
            <div className="ai-key-main">
              <b>{attempt.label || "Key không tên"}</b>
              <code>{attempt.maskedKey}</code>
              <span className={`ai-key-status tone-${outcomeMeta.tone}`}>{outcomeMeta.label}</span>
              <span className="ai-key-meta">{attempt.source === "add" ? "Thêm key" : "Kiểm tra lại"} · {formatDateTime(attempt.createdAt)}{attempt.httpStatus ? ` · HTTP ${attempt.httpStatus}` : ""} · model {attempt.model}</span>
              <button type="button" className="ai-trash-button" aria-label="Xóa dòng lịch sử thử này" title="Xóa dòng lịch sử thử này" disabled={removeAttempt.isPending} onClick={() => removeAttempt.mutate({ provider: "openrouter", id: attempt.id })}><TrashIcon /></button>
            </div>
            <p className="ai-key-meta">{attempt.message}</p>
          </article>;
        })}
      </details> : null}
      {settings.isPending ? <div className="loading">Đang tải danh sách key…</div>
        : settings.isError ? <div className="inline-empty" role="alert"><b>Không tải được cài đặt AI</b><span>{String(settings.error)}</span><button type="button" className="secondary" onClick={() => void settings.refetch()}>Thử lại</button></div>
        : !data?.openrouterKeys.length ? <div className="inline-empty"><b>Chưa có API key OpenRouter nào.</b><span>Thêm một key OpenRouter để app còn một đường dự phòng cuối khi cả Gemini lẫn Groq đều quá tải hoặc hết lượt. Trong lúc chưa có key nào, các tính năng thuần code (Cách 2, đếm số liệu, sinh đề…) vẫn chạy bình thường.</span></div>
        : <div className="ai-key-list">{data.openrouterKeys.map((key) => {
          const meta = geminiStatusMeta[key.status];
          return <article key={key.id} className={`ai-key-row${key.enabled ? "" : " disabled"}`}>
            <div className="ai-key-main">
              <b>{key.label || "Key không tên"}</b>
              <code>{key.maskedKey}</code>
              <span className={`ai-key-status tone-${meta.tone}`}>{key.enabled ? meta.label : "Đã tắt"}</span>
            </div>
            <p className="ai-key-meta">Hôm nay đã gọi {key.callsToday}/50 lượt gói miễn phí (app tự đếm){key.lastUsedAt ? ` · dùng gần nhất ${formatDateTime(key.lastUsedAt)}` : " · chưa dùng lần nào"}</p>
            {key.lastError && key.status !== "ok" ? <p className="ai-key-error">Lỗi gần nhất: {key.lastError}</p> : null}
            <div className="row-actions">
              <button type="button" className="secondary" disabled={testOrKey.isPending} onClick={() => testOrKey.mutate(key.id)}>Kiểm tra</button>
              <button type="button" className="secondary" disabled={toggleOrKey.isPending} onClick={() => toggleOrKey.mutate({ id: key.id, enabled: !key.enabled })}>{key.enabled ? "Tắt key" : "Bật key"}</button>
              {deleteOrKeyId === key.id
                ? <><button type="button" className="danger" disabled={removeOrKey.isPending} onClick={() => removeOrKey.mutate(key.id)}>Xóa hẳn key “{key.label || key.maskedKey}”</button><button type="button" className="text-button" onClick={() => setDeleteOrKeyId(null)}>Hủy</button></>
                : <button type="button" className="ai-trash-button" aria-label={`Xóa key OpenRouter ${key.label || key.maskedKey}`} title="Xóa key này" onClick={() => setDeleteOrKeyId(key.id)}><TrashIcon /><span>Xóa</span></button>}
            </div>
          </article>;
        })}</div>}
      </div>
    </details>

    <details className="data-panel ai-panel ai-details">
      <summary className="ai-details-summary"><span className="ai-details-title">Dữ liệu gửi sang AI</span><span className="ai-details-status"></span></summary>
      <div className="ai-details-body">
      <p className="form-note">Chỉ nội dung công việc bạn yêu cầu — <b>tên, email và điểm của từng học sinh không được gửi</b>.</p>
      <details className="bank-help"><summary>Quy tắc gửi dữ liệu chi tiết</summary><p className="form-note">Dù chạy bằng <b>Gemini Web (Pro)</b>, <b>Google Gemini API</b>, <b>Groq API</b>, <b>FreeLLMAPI</b> hay <b>OpenRouter API</b> (đều gói miễn phí), quy tắc gửi dữ liệu là như nhau: chỉ nội dung công việc bạn yêu cầu — câu hỏi trong ảnh/PDF/nguồn TeX ở Cách 1, và số liệu tổng hợp của lớp (số câu, mảng yếu theo chủ đề) cho Trợ lý. <b>Tên, email và điểm của từng học sinh không được gửi</b> — trừ khi bạn nêu đích danh một em trong khung chat Trợ lý và bấm xác nhận. OpenRouter và FreeLLMAPI là cổng trung gian chuyển yêu cầu tới hãng model bên thứ ba, và một số host miễn phí có thể dùng prompt để huấn luyện — app chỉ gửi dữ liệu tổng hợp và tài liệu giảng dạy nên vẫn trong giới hạn an toàn. Hãy coi nội dung gửi đi là tài liệu giảng dạy, không đưa dữ liệu cá nhân nhạy cảm vào nguồn nhập.</p></details>
      </div>
    </details>
  </section>;
}
