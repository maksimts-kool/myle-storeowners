import axios from "axios";
import type { RoomSpec } from "../utils/room";

const appBasePath = import.meta.env.BASE_URL.replace(/\/$/, "");
const apiBaseUrl = `${appBasePath}/api`;

export const http = axios.create({ baseURL: apiBaseUrl, withCredentials: true });

export const isStatus = (error: unknown, ...codes: number[]): boolean =>
  axios.isAxiosError(error) && codes.includes(error.response?.status ?? 0);

/** What went wrong, in the server's own words when it gave any. */
export function errorMessage(error: unknown): string {
  if (!axios.isAxiosError(error)) return "Something went wrong. Reload the page and try again.";
  if (!error.response) return "The portal can't be reached. Check your connection and try again.";
  const message = (error.response.data as { message?: unknown } | undefined)?.message;
  if (typeof message === "string" && message) return message;
  if (error.response.status === 403) return "You don't have access to do that.";
  if (error.response.status === 413) return "The file is too large.";
  return "The portal had a problem. Try again in a moment.";
}

export type Role = "game_owner" | "store_owner" | "member";
export type DebugRole = "GAME_OWNER" | "STORE_OWNER" | "MEMBER";
export type StoreStatus = "OPEN" | "CLOSED" | "VACANT";
export type StoreState = "vacant" | "closed" | "empty" | "review" | "approved" | "declined" | "live";
export type VersionStatus = "PENDING" | "APPROVED" | "DECLINED" | "PUBLISHED" | "SUPERSEDED" | "REPLACED";

export interface MeResponse {
  authenticated: boolean;
  user?: {
    discordId: string;
    username: string;
    globalName: string | null;
    avatarUrl: string | null;
  };
  role?: Role;
  storeCodes?: string[];
  /** Only true for a real configured game owner, even during a lower-role preview. */
  canDebug?: boolean;
  debugMode?: { role: Role; storeCode?: string } | null;
}

export interface StoreSummary {
  code: string;
  floor: number;
  shopName: string | null;
  status: StoreStatus;
  hidden: boolean;
  state: StoreState;
  ownerDiscordId: string | null;
  ownerDisplayName: string | null;
  /** There is an owner, but members may not see who. */
  ownerHidden: boolean;
  /** The version the in-game sign should show, e.g. "A1-v5". */
  liveLabel: string | null;
  liveVersionNumber: number | null;
  currentVersion: {
    versionNumber: number;
    label: string;
    fileName: string;
    fileSize: number;
    uploadedAt: string;
    publishedAt: string | null;
  } | null;
  room: RoomSpec | null;
  isOwner: boolean;
  canManage: boolean;
}

export interface VersionDto {
  id: string;
  label: string;
  versionNumber: number;
  status: VersionStatus;
  fileName: string;
  fileSize: number;
  hasFile: boolean;
  note: string | null;
  reviewNote: string | null;
  uploadedByDiscordId: string;
  uploadedByName: string | null;
  uploadedAt: string;
  publishedAt: string | null;
  endedAt: string | null;
}

export interface TemplateDto {
  id: string;
  storeCode: string | null;
  fileName: string;
  fileSize: number;
  createdAt: string;
}

export interface StoreDetail extends StoreSummary {
  canDownloadCurrent: boolean;
  can: { upload: boolean; downloadFiles: boolean; suggestName: boolean; downloadTemplates: boolean };
  versions: VersionDto[];
  templates: TemplateDto[];
  nameProposal: { id: string; name: string; status: "PENDING" | "DECLINED"; reviewNote: string | null; createdAt: string } | null;
}

export interface ReviewVersion extends VersionDto {
  storeCode: string;
  shopName: string | null;
  fromPreviousOwner: boolean;
}

export interface ReviewName {
  id: string;
  storeCode: string;
  name: string;
  currentName: string | null;
  proposedByName: string | null;
  createdAt: string;
}

export interface ReviewQueue {
  versions: ReviewVersion[];
  names: ReviewName[];
}

export interface VerifiedMember {
  discordId: string;
  discordName: string;
  robloxUsername: string | null;
}

export interface StoreInput {
  code?: string;
  shopName?: string | null;
  status?: StoreStatus;
  hidden?: boolean;
  ownerDiscordId?: string | null;
  versionNumber?: number | null;
  room?: RoomSpec | null; // null clears a stored layout
}

export interface NotificationPrefs {
  submissionReceived: boolean;
  submissionApproved: boolean;
  submissionDeclined: boolean;
  submissionPublished: boolean;
  storeAssigned: boolean;
  storeRemoved: boolean;
  nameApproved: boolean;
  nameDeclined: boolean;
  reviewNeeded: boolean;
  nameReviewNeeded: boolean;
}

export interface Person {
  discordId: string;
  name: string | null;
  robloxUsername: string | null;
  role: Role;
  /** A game owner set on the server, who can't be removed in the portal. */
  fixed: boolean;
  /** Null while the bot can't say. */
  verified: boolean | null;
  storeCodes: string[];
}

export interface Permissions {
  ownerUpload: boolean;
  ownerDownload: boolean;
  ownerHistory: boolean;
  ownerSuggestName: boolean;
  ownerTemplates: boolean;
  memberOwners: boolean;
  memberFileDetails: boolean;
  memberRooms: boolean;
  memberDownload: boolean;
  memberTemplates: boolean;
}

export type MessageStatus = "waiting" | "sent" | "failed" | "skipped";

export interface LoggedMessage {
  id: string;
  discordId: string;
  recipientName: string | null;
  kind: string;
  storeCode: string | null;
  versionLabel: string | null;
  status: MessageStatus;
  title: string | null;
  message: string | null;
  fields: { name: string; value: string }[];
  url: string | null;
  detail: string | null;
  attempts: number;
  createdAt: string;
  sentAt: string | null;
  canResend: boolean;
  resentAt: string | null;
}

export interface MessageFilters {
  search?: string;
  store?: string;
  kind?: string;
  status?: MessageStatus;
}

// --- Auth ---
export const getMe = () => http.get<MeResponse>("/auth/me").then((r) => r.data);
export const logout = () => http.post("/auth/logout").then((r) => r.data);
export const loginUrl = `${apiBaseUrl}/auth/login`;

// --- Stores (everyone, owner, admin) ---
export const getStores = () => http.get<{ stores: StoreSummary[] }>("/stores").then((r) => r.data.stores);
export const getStore = (code: string) =>
  http.get<{ store: StoreDetail }>(`/stores/${encodeURIComponent(code)}`).then((r) => r.data.store);

export function uploadVersion(
  code: string,
  file: File,
  note: string,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<VersionDto> {
  const form = new FormData();
  if (note.trim()) form.append("note", note.trim()); // field must precede the file
  form.append("file", file);
  return http
    .post<{ version: VersionDto }>(`/stores/${code}/versions`, form, {
      signal,
      onUploadProgress: (event) => onProgress(event.total ? event.loaded / event.total : 0),
    })
    .then((r) => r.data.version);
}

export const suggestShopName = (code: string, name: string) => http.post(`/stores/${code}/name`, { name });

// --- Download URLs (same-origin links carry the session cookie) ---
export const versionDownloadUrl = (code: string, id: string) => `${apiBaseUrl}/stores/${code}/versions/${id}/download`;
export const currentDownloadUrl = (code: string) => `${apiBaseUrl}/stores/${code}/current/download`;
export const templateDownloadUrl = (code: string, id: string) => `${apiBaseUrl}/stores/${code}/templates/${id}/download`;
export const adminTemplateDownloadUrl = (id: string) => `${apiBaseUrl}/admin/templates/${id}/download`;

// --- Game owner ---
export const getReviewQueue = () => http.get<ReviewQueue>("/admin/review").then((r) => r.data);
export const getVerifiedMembers = () =>
  http.get<{ members: VerifiedMember[] }>("/admin/verified-members").then((r) => r.data.members);
export const createStore = (input: StoreInput) =>
  http.post<{ store: StoreDetail }>("/admin/stores", input).then((r) => r.data.store);
export const updateStore = (code: string, input: StoreInput) =>
  http.patch<{ store: StoreDetail }>(`/admin/stores/${code}`, input).then((r) => r.data.store);
export const deleteStore = (code: string) => http.delete(`/admin/stores/${code}`);
export const renameVersionFile = (code: string, id: string, fileName: string) =>
  http.patch(`/admin/stores/${code}/versions/${id}`, { fileName });

export type ReviewAction = "approve" | "decline" | "publish";
export const reviewVersion = (code: string, id: string, action: ReviewAction, reviewNote?: string) =>
  http.post(`/admin/stores/${code}/versions/${id}/${action}`, { reviewNote });
export const reviewName = (id: string, action: "approve" | "decline", reviewNote?: string) =>
  http.post(`/admin/names/${id}/${action}`, { reviewNote });

export const getTemplates = () => http.get<{ templates: TemplateDto[] }>("/admin/templates").then((r) => r.data.templates);
export function uploadTemplate(code: string | null, file: File) {
  const form = new FormData();
  form.append("file", file);
  return http.post(code ? `/admin/stores/${code}/template` : "/admin/templates", form);
}
export const deleteTemplate = (id: string) => http.delete(`/admin/templates/${id}`);

export const getPeople = () => http.get<{ people: Person[]; botAvailable: boolean }>("/admin/people").then((r) => r.data);
export const setGameOwner = (discordId: string, on: boolean) =>
  on ? http.put(`/admin/people/${discordId}/game-owner`) : http.delete(`/admin/people/${discordId}/game-owner`);
export const getPermissions = () => http.get<{ permissions: Permissions }>("/admin/permissions").then((r) => r.data.permissions);
export const updatePermissions = (input: Partial<Permissions>) =>
  http.patch<{ permissions: Permissions }>("/admin/permissions", input).then((r) => r.data.permissions);

export const getMessages = (filters: MessageFilters, cursor?: string) =>
  http
    .get<{ notifications: LoggedMessage[]; nextCursor: string | null }>("/admin/notifications", { params: { ...filters, cursor } })
    .then((r) => r.data);
export const resendMessage = (id: string) => http.post(`/admin/notifications/${id}/resend`);

// --- Role preview, local only ---
export const setDebugRole = (input: { role: DebugRole; storeCode?: string }) => http.post("/admin/debug-role", input);
export const clearDebugRole = () => http.delete("/admin/debug-role");

// --- Settings ---
export const getNotificationPrefs = () =>
  http.get<{ notifications: NotificationPrefs }>("/settings/notifications").then((r) => r.data.notifications);
export const updateNotificationPrefs = (input: Partial<NotificationPrefs>) =>
  http.patch<{ notifications: NotificationPrefs }>("/settings/notifications", input).then((r) => r.data.notifications);
