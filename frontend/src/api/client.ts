import axios from "axios";
import type { RoomSpec } from "../utils/room";

const appBasePath = import.meta.env.BASE_URL.replace(/\/$/, "");
const apiBaseUrl = `${appBasePath}/api`;

export const http = axios.create({ baseURL: apiBaseUrl, withCredentials: true });

export type Role = "game_owner" | "store_owner" | "member";
export type DebugRole = "GAME_OWNER" | "STORE_OWNER" | "MEMBER";
export type StoreStatus = "OPEN" | "CLOSED" | "ELECTION";
export type VersionStatus = "PENDING" | "APPROVED" | "DECLINED" | "PUBLISHED" | "SUPERSEDED";
export type ApplicationStatus = "APPLIED" | "SELECTED" | "NOT_SELECTED" | "REMOVED" | "CANCELLED";

export interface AuthUser {
  discordId: string;
  username: string;
  globalName: string | null;
  avatar: string | null;
  avatarUrl: string | null;
}

export interface MeResponse {
  authenticated: boolean;
  user?: AuthUser;
  role?: Role;
  storeCodes?: string[];
  /** Only true for a real configured game owner, even during a lower-role preview. */
  canDebug?: boolean;
  debugMode?: { role: Role; storeCode?: string } | null;
}

export interface CurrentVersion {
  versionNumber: number;
  fileName: string;
  fileSize: number;
  createdAt: string;
}

export interface LatestSubmission {
  id: string;
  versionNumber: number;
  status: VersionStatus;
  createdAt: string;
}

export interface StoreSummary {
  code: string;
  floor: number;
  displayName: string;
  status: StoreStatus;
  ownerDiscordId: string | null;
  ownerDisplayName: string | null;
  storeIdentifier: string | null;
  room: RoomSpec | null;
  statusLabel: string;
  currentVersion: CurrentVersion | null;
  latestSubmission: LatestSubmission | null;
  hasTemplate: boolean;
  isOwner: boolean;
  canManage: boolean;
  canDownloadCurrent: boolean;
  canViewRestrictedFiles: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VerifiedMember {
  discordId: string;
  discordName: string;
  robloxUsername: string | null;
}

export interface VersionDto {
  id: string;
  versionNumber: number;
  status: VersionStatus;
  fileName: string;
  fileSize: number;
  /** False once the upload has left the server — a declined submission. */
  hasFile: boolean;
  checksum: string | null;
  note: string | null;
  reviewNote: string | null;
  uploadedByDiscordId: string;
  reviewedByDiscordId: string | null;
  createdAt: string;
}

export interface TemplateDto {
  id: string;
  storeCode: string | null;
  fileName: string;
  fileSize: number;
  createdAt: string;
}

export interface StoreDetail extends StoreSummary {
  versions: VersionDto[];
  templates: TemplateDto[];
}

export interface PendingItem {
  id: string;
  storeCode: string;
  storeName: string;
  versionNumber: number;
  status: VersionStatus;
  fileName: string;
  fileSize: number;
  note: string | null;
  uploadedByDiscordId: string;
  createdAt: string;
}

export interface StoreInput {
  code?: string;
  floor?: number;
  displayName?: string;
  status?: StoreStatus;
  ownerDiscordId?: string | null;
  // Together these rewrite the store identifier, at any point in a store's life.
  initialVersion?: number;
  creationDate?: string;
  room?: RoomSpec | null; // null clears a stored layout
}

export interface NotificationPrefs {
  submissionReceived: boolean;
  reviewNeeded: boolean;
  submissionApproved: boolean;
  submissionDeclined: boolean;
  submissionPublished: boolean;
  applicationApplied: boolean;
  applicationSelected: boolean;
  applicationNotSelected: boolean;
  applicationRemoved: boolean;
}

export type ElectionStatus = "DRAFT" | "SCHEDULED" | "RUNNING" | "TALLYING" | "CLOSED" | "CANCELLED";
/** What members can do right now, derived from the round's windows. */
export type ElectionPhase =
  | "draft" | "upcoming" | "applications" | "review" | "voting" | "tallying" | "closed" | "cancelled";

export interface ElectionCandidate {
  id: string;
  displayName: string;
  robloxName: string | null;
  isCurrentUser: boolean;
  voteCount: number;
}

export interface ElectionStore {
  code: string;
  displayName: string;
  floor: number;
  winnerApplicationId: string | null;
  candidates: ElectionCandidate[];
  myVoteApplicationId: string | null;
}

export interface MyApplication {
  id: string;
  electionId: string | null;
  storeCode: string;
  storeName: string;
  status: ApplicationStatus;
  createdAt: string;
}

export interface MemberElection {
  id: string;
  title: string;
  note: string | null;
  status: ElectionStatus;
  phase: ElectionPhase;
  applicationsOpenAt: string;
  applicationsCloseAt: string;
  votingOpensAt: string;
  votingClosesAt: string;
  nextDeadline: string | null;
  canApply: boolean;
  canVote: boolean;
  myApplication: MyApplication | null;
  stores: ElectionStore[];
}

export interface ElectionsResponse {
  elections: MemberElection[];
}

export interface ElectionResultCandidate {
  applicationId: string;
  discordId: string;
  displayName: string;
  robloxName: string | null;
  voteCount: number;
}

export interface ElectionStoreResult {
  storeCode: string;
  storeName: string;
  totalVotes: number;
  candidates: ElectionResultCandidate[];
  leaderApplicationId: string | null;
  tied: boolean;
  winnerApplicationId: string | null;
}

export interface AdminElection {
  id: string;
  title: string;
  note: string | null;
  status: ElectionStatus;
  phase: ElectionPhase;
  applicationsOpenAt: string;
  applicationsCloseAt: string;
  votingOpensAt: string;
  votingClosesAt: string;
  nextDeadline: string | null;
  createdAt: string;
  closedAt: string | null;
  applicationCount: number;
  voteCount: number;
  stores: { code: string; displayName: string; floor: number; winnerApplicationId: string | null }[];
  results: ElectionStoreResult[] | null;
}

export interface ElectionInput {
  title: string;
  note?: string;
  storeCodes: string[];
  applicationsOpenAt: string;
  applicationsCloseAt: string;
  votingOpensAt: string;
  votingClosesAt: string;
  publish?: boolean;
}

export interface AvailableStore {
  code: string;
  displayName: string;
  floor: number;
  status: StoreStatus;
}

export interface AdminApplication {
  id: string;
  storeCode: string;
  storeName: string;
  storeStatus: StoreStatus;
  electionId: string | null;
  electionTitle: string | null;
  electionStatus: ElectionStatus | null;
  applicantDiscordId: string;
  applicantDisplayName: string;
  applicantRobloxName: string | null;
  status: ApplicationStatus;
  voteCount: number;
  createdAt: string;
}

// --- Auth ---
export const getMe = () => http.get<MeResponse>("/auth/me").then((r) => r.data);
export const logout = () => http.post("/auth/logout").then((r) => r.data);
export const loginUrl = `${apiBaseUrl}/auth/login`;

// --- Stores (owner + admin) ---
export const getStores = () => http.get<{ stores: StoreSummary[] }>("/stores").then((r) => r.data.stores);
export const getStore = (code: string) => http.get<{ store: StoreDetail }>(`/stores/${code}`).then((r) => r.data.store);

export function uploadVersion(code: string, file: File, note: string): Promise<void> {
  const form = new FormData();
  if (note.trim()) form.append("note", note.trim()); // field must precede the file
  form.append("file", file);
  return http.post(`/stores/${code}/versions`, form).then(() => undefined);
}

// --- Download URLs (same-origin links carry the session cookie) ---
export const versionDownloadUrl = (code: string, id: string) => `${apiBaseUrl}/stores/${code}/versions/${id}/download`;
export const currentDownloadUrl = (code: string) => `${apiBaseUrl}/stores/${code}/current/download`;
export const templateDownloadUrl = (code: string, id?: string) =>
  `${apiBaseUrl}/stores/${code}/template/download${id ? `?id=${id}` : ""}`;

// --- Admin ---
export const getPending = () => http.get<{ pending: PendingItem[] }>("/admin/pending").then((r) => r.data.pending);
export const getVerifiedMembers = () =>
  http.get<{ members: VerifiedMember[] }>("/admin/verified-members").then((r) => r.data.members);
export const createStore = (input: StoreInput) =>
  http.post<{ store: StoreDetail }>("/admin/stores", input).then((r) => r.data.store);
export const updateStore = (code: string, input: StoreInput) =>
  http.patch<{ store: StoreDetail }>(`/admin/stores/${code}`, input).then((r) => r.data.store);
export const deleteStore = (code: string) => http.delete(`/admin/stores/${code}`).then((r) => r.data);
/** Renames the file on a submission; the extension has to stay the same. */
export const renameVersionFile = (code: string, id: string, fileName: string) =>
  http.patch<{ version: VersionDto }>(`/admin/stores/${code}/versions/${id}`, { fileName }).then((r) => r.data.version);

export const reviewVersion = (
  code: string,
  id: string,
  action: "approve" | "decline" | "publish",
  reviewNote?: string,
) => http.post(`/admin/stores/${code}/versions/${id}/${action}`, { reviewNote }).then((r) => r.data);

export function uploadTemplate(code: string | null, file: File): Promise<void> {
  const form = new FormData();
  form.append("file", file);
  const url = code ? `/admin/stores/${code}/template` : "/admin/templates";
  return http.post(url, form).then(() => undefined);
}
export const deleteTemplate = (id: string) => http.delete(`/admin/templates/${id}`).then((r) => r.data);

// --- Elections ---
export const getElections = () => http.get<ElectionsResponse>("/applications/elections").then((r) => r.data);
export const applyForElection = (code: string) =>
  http.post<{ application: MyApplication }>(`/applications/elections/${code}/apply`).then((r) => r.data.application);
export const withdrawMyApplication = (id: string) => http.delete(`/applications/mine/${id}`).then((r) => r.data);
export const voteForApplication = (id: string) => http.post(`/applications/${id}/vote`).then((r) => r.data);
export const undoElectionVote = (code: string) => http.delete(`/applications/elections/${code}/vote`).then((r) => r.data);

// --- Election rounds (game owner) ---
export const getAdminElections = () =>
  http.get<{ elections: AdminElection[] }>("/admin/elections").then((r) => r.data.elections);
export const getAvailableElectionStores = () =>
  http.get<{ stores: AvailableStore[] }>("/admin/elections/available-stores").then((r) => r.data.stores);
export const createElection = (input: ElectionInput) =>
  http.post<{ election: AdminElection }>("/admin/elections", input).then((r) => r.data.election);
export const updateElection = (id: string, input: Partial<ElectionInput>) =>
  http.patch<{ election: AdminElection }>(`/admin/elections/${id}`, input).then((r) => r.data.election);
export const publishElection = (id: string) =>
  http.post<{ election: AdminElection }>(`/admin/elections/${id}/publish`).then((r) => r.data.election);
export const closeElection = (id: string) => http.post(`/admin/elections/${id}/close`).then((r) => r.data);
export const cancelElection = (id: string) => http.post(`/admin/elections/${id}/cancel`).then((r) => r.data);
export const deleteElection = (id: string) => http.delete(`/admin/elections/${id}`).then((r) => r.data);
export const setElectionWinner = (id: string, storeCode: string, applicationId: string) =>
  http.post(`/admin/elections/${id}/stores/${storeCode}/winner`, { applicationId }).then((r) => r.data);

export const getAdminApplications = () =>
  http.get<{ applications: AdminApplication[] }>("/admin/applications").then((r) => r.data.applications);
export const resolveApplication = (id: string, action: "select" | "not-selected" | "remove") =>
  http.post(`/admin/applications/${id}/${action}`).then((r) => r.data);

// --- Admin-only role preview ---
export const setDebugRole = (input: { role: DebugRole; storeCode?: string }) =>
  http.post("/admin/debug-role", input).then((r) => r.data);
export const clearDebugRole = () => http.delete("/admin/debug-role").then((r) => r.data);

// --- Settings ---
export const getNotificationPrefs = () =>
  http.get<{ notifications: NotificationPrefs }>("/settings/notifications").then((r) => r.data.notifications);
export const updateNotificationPrefs = (input: Partial<NotificationPrefs>) =>
  http.patch<{ notifications: NotificationPrefs }>("/settings/notifications", input).then((r) => r.data.notifications);
