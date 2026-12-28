// Shim thay thế @hatch/space-sdk (phía server) cho bản standalone.
// Server Bun độc lập — không còn platform Muse, không mang SDK theo.
// Kiểu + hành vi runtime sao chép đúng SDK (brand, cấu trúc object, cách
// tham số hoá generic theo schema zod) để actions.ts / privileged.ts /
// .generated/privileged.contract.ts dùng lại không đổi ngoài import.
// Chỉ giữ đúng bề mặt app đang dùng: defineAction, definePrivilegedContracts,
// definePrivilegedHandlers, createPrivilegedExecutor, z, và các kiểu Ctx /
// Viewer / BlobClient / ActionsModule / PrivilegedContract.
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import { z } from "zod";

export { z } from "zod";

export const ACTION_BRAND = "@hatch/space-sdk/action/v1";
export const PRIVILEGED_CONTRACT_BRAND =
  "@hatch/space-sdk/privileged-contract/v1";
export const PRIVILEGED_HANDLERS_FORMAT =
  "hatch-space-privileged-handlers-v1";

// ---------------------------------------------------------------- types ---

/** DB Drizzle trên SQLite (driver bun-sqlite). */
export type SpaceDb<
  TSchema extends Record<string, unknown> = Record<string, never>,
> = BunSQLiteDatabase<TSchema>;
export type SpaceDbAccessor = <
  TSchema extends Record<string, unknown> = Record<string, never>,
>() => SpaceDb<TSchema>;

export type Viewer =
  | { readonly kind: "local"; readonly isOwner: boolean; readonly anonymous?: boolean }
  | {
      readonly kind: "cloudflare";
      readonly isOwner: boolean;
      readonly sessionId?: string;
      readonly shareToken?: string;
      readonly deviceId?: string;
      readonly peerId?: string;
      readonly peerSpaceSlug?: string;
    }
  | {
      readonly kind: "peer";
      readonly isOwner: boolean;
      readonly sessionId?: string;
      readonly peerId?: string;
      readonly peerSpaceSlug?: string;
      readonly shareToken?: string;
    };

export interface BlobMetadata {
  key: string;
  contentType: string;
  sizeBytes: number;
  etag: string;
  visibility: "public" | "private";
  createdAtMs: number;
  updatedAtMs: number;
}

export interface BlobClient {
  put(
    key: string,
    data: string | ArrayBuffer | ArrayBufferView | Blob,
    options?: { contentType?: string; public?: boolean },
  ): Promise<{ key: string; url: string }>;
  getUrl(
    key: string,
    options?: { public?: boolean; expiresInSeconds?: number },
  ): Promise<string>;
  delete(key: string): Promise<void>;
  head(key: string): Promise<BlobMetadata | null>;
  list(prefix?: string): Promise<BlobMetadata[]>;
  signPathQuery?(key: string, expiresInSeconds?: number): string;
}

export interface InferenceClient {
  complete(
    prompt: string,
    options?: {
      schema?: z.ZodTypeAny;
      images?: Array<{
        dataBase64: string;
        mimeType: string;
        filename?: string;
        caption?: string;
      }>;
      timeoutMs?: number;
    },
  ): Promise<unknown>;
}

export interface AgentClient {
  spawnTask(
    message: string,
    options?: {
      expectsAction?: string;
      dedupeKey?: string;
      metadata?: Record<string, unknown>;
    },
  ): Promise<{ ok: boolean; taskId?: string; error?: string }>;
  send(
    taskId: string,
    message: string,
  ): Promise<{ ok: boolean; error?: string }>;
  status(taskId: string): Promise<{
    ok: boolean;
    status?: "pending" | "running" | "completed" | "failed" | "not_found";
    error?: string;
  }>;
}

/** ctx.tool không được app dùng; giữ kiểu tối thiểu để Ctx đủ trường. */
export interface SpaceToolClient {
  readonly web_search: unknown;
  readonly weather: unknown;
  readonly finance: unknown;
  readonly sports: unknown;
}

// ------------------------------------------- privileged contracts (SDK) ---

export interface PrivilegedContract<
  Name extends string = string,
  Req extends z.ZodType = z.ZodType,
  Res extends z.ZodType = z.ZodType,
> {
  readonly __brand: typeof PRIVILEGED_CONTRACT_BRAND;
  readonly name: Name;
  readonly request: Req;
  readonly response: Res;
  readonly capabilities?: readonly string[];
  readonly timeoutMs?: number;
}

export type PrivilegedContractSpec<
  Req extends z.ZodType = z.ZodType,
  Res extends z.ZodType = z.ZodType,
> = {
  request: Req;
  response: Res;
  capabilities?: readonly string[];
  timeoutMs?: number;
};

export type PrivilegedContractsFor<
  Specs extends Record<string, PrivilegedContractSpec>,
> = {
  [K in keyof Specs]: PrivilegedContract<
    K & string,
    Specs[K]["request"],
    Specs[K]["response"]
  >;
};

export type PrivilegedRequest<C extends PrivilegedContract> = z.infer<
  C["request"]
>;
export type PrivilegedResponse<C extends PrivilegedContract> = z.infer<
  C["response"]
>;

export interface PrivilegedExecutor {
  executePrivileged<C extends PrivilegedContract>(
    contract: C,
    args: PrivilegedRequest<C>,
  ): Promise<PrivilegedResponse<C>>;
}

export type PrivilegedTransport = <C extends PrivilegedContract>(
  contract: C,
  args: PrivilegedRequest<C>,
) => Promise<unknown>;

export type PrivilegedHandler<C extends PrivilegedContract = PrivilegedContract> = (
  args: PrivilegedRequest<C>,
) => Promise<PrivilegedResponse<C>> | PrivilegedResponse<C>;

export type PrivilegedHandlersFor<
  Contracts extends Record<string, PrivilegedContract>,
> = {
  readonly [Name in keyof Contracts]?: PrivilegedHandler<Contracts[Name]>;
};

export interface PrivilegedHandlerEntry<
  C extends PrivilegedContract = PrivilegedContract,
> {
  readonly contract: C;
  readonly handler: PrivilegedHandler<C>;
}

export interface PrivilegedHandlers {
  readonly format: typeof PRIVILEGED_HANDLERS_FORMAT;
  readonly entries: readonly PrivilegedHandlerEntry[];
}

// ------------------------------------------------------------ Ctx (SDK) ---

export interface PortableCtx extends PrivilegedExecutor {
  readonly slug: string;
  readonly invocationId: string;
  readonly spaceDir: string;
  readonly db: SpaceDbAccessor;
  readonly viewer?: Viewer;
  readonly blobs: BlobClient;
}

export interface Ctx extends PortableCtx {
  readonly agent: AgentClient;
  readonly inference: InferenceClient;
  readonly tool: SpaceToolClient;
  readonly emit: (event: string, payload: unknown) => void;
  readonly invalidateQueries: (options?: { tags?: string[] }) => void;
}

// ------------------------------------------------------------ actions ---

export interface ActionDefinition<
  TCtx extends PortableCtx = PortableCtx,
  Req extends z.ZodType = z.ZodType,
  Res extends z.ZodType = z.ZodType,
> {
  readonly __brand: typeof ACTION_BRAND;
  readonly request: Req;
  readonly response: Res;
  readonly description?: string;
  readonly privileged?: readonly PrivilegedContract[];
  readonly handler: (ctx: TCtx, args: z.infer<Req>) => Promise<z.infer<Res>>;
}

export type ActionFactoryInput<
  TCtx extends PortableCtx,
  Req extends z.ZodType,
  Res extends z.ZodType,
> = {
  request: Req;
  response: Res;
  description?: string;
  privileged?: readonly PrivilegedContract[];
  handler: (ctx: TCtx, args: z.infer<Req>) => Promise<z.infer<Res>>;
};

export type ActionsModuleFor<TCtx extends PortableCtx> = Record<
  string,
  Omit<ActionDefinition<TCtx>, "handler"> & {
    handler: (ctx: TCtx, args: any) => Promise<any>;
  }
>;

export type ActionsModule = ActionsModuleFor<Ctx>;

export type ActionRequest<A extends { request: z.ZodType }> = z.infer<
  A["request"]
>;
export type ActionResponse<A extends { response: z.ZodType }> = z.infer<
  A["response"]
>;

// ------------------------------------------------------------ factories ---

export function defineAction<
  Req extends z.ZodType,
  Res extends z.ZodType,
>(
  spec: ActionFactoryInput<Ctx, Req, Res>,
): ActionDefinition<Ctx, Req, Res> {
  return { __brand: ACTION_BRAND, ...spec };
}

export function actionDescription(
  definition: Pick<ActionDefinition, "description">,
): string | undefined {
  return definition.description;
}

export function definePrivilegedContracts<
  const Specs extends Record<string, PrivilegedContractSpec>,
>(specs: Specs): PrivilegedContractsFor<Specs> {
  const out: Record<string, unknown> = {};
  for (const [name, spec] of Object.entries(specs)) {
    out[name] = { __brand: PRIVILEGED_CONTRACT_BRAND, name, ...spec };
  }
  return out as PrivilegedContractsFor<Specs>;
}

export function definePrivilegedHandlers<
  const Contracts extends Record<string, PrivilegedContract>,
>(
  contracts: Contracts,
  handlers: PrivilegedHandlersFor<Contracts>,
): PrivilegedHandlers {
  const entries = (Object.keys(handlers) as (keyof Contracts)[]).map((name) => ({
    contract: contracts[name]!,
    handler: handlers[name]!,
  }));
  return { format: PRIVILEGED_HANDLERS_FORMAT, entries };
}

export function createPrivilegedExecutor(
  _declared: readonly PrivilegedContract[] | undefined,
  transport: PrivilegedTransport,
): PrivilegedExecutor {
  return {
    executePrivileged: (contract, args) =>
      transport(contract, args) as Promise<any>,
  };
}

// ------------------------------------------------------------- guards ---

export function isAction(value: unknown): value is ActionDefinition<any, any, any> {
  return (
    typeof value === "object" &&
    value !== null &&
    "__brand" in value &&
    (value as { __brand: unknown }).__brand === ACTION_BRAND &&
    "request" in value &&
    "response" in value &&
    "handler" in value
  );
}

export function isPrivilegedContract(
  value: unknown,
): value is PrivilegedContract {
  return (
    typeof value === "object" &&
    value !== null &&
    "__brand" in value &&
    (value as { __brand: unknown }).__brand === PRIVILEGED_CONTRACT_BRAND
  );
}

export function isPrivilegedHandlers(
  value: unknown,
): value is PrivilegedHandlers {
  return (
    typeof value === "object" &&
    value !== null &&
    "format" in value &&
    (value as { format: unknown }).format === PRIVILEGED_HANDLERS_FORMAT &&
    "entries" in value &&
    Array.isArray((value as { entries: unknown }).entries)
  );
}

// ------------------------------------------------- inference error type ---

const INFERENCE_SCHEMA_ERROR_BRAND = "space-sdk/inference-schema-error";

/** App hiện không dùng trực tiếp; giữ lại để đủ bề mặt SDK. */
export class InferenceSchemaError extends Error {
  override readonly name = "InferenceSchemaError";
  readonly __brand = INFERENCE_SCHEMA_ERROR_BRAND;
  readonly issues?: unknown;
  constructor(message: string, options?: { issues?: unknown }) {
    super(message);
    this.issues = options?.issues;
  }
  static is(value: unknown): value is InferenceSchemaError {
    return (
      value instanceof InferenceSchemaError ||
      (typeof value === "object" &&
        value !== null &&
        "__brand" in value &&
        (value as { __brand: unknown }).__brand ===
          INFERENCE_SCHEMA_ERROR_BRAND)
    );
  }
}
