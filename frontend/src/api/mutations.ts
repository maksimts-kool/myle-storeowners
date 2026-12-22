import { notifications } from "@mantine/notifications";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  clearDebugRole, createStore, deleteStore, deleteTemplate, errorMessage, renameVersionFile, resendMessage,
  reviewName, reviewVersion, setDebugRole, setGameOwner, suggestShopName, updateNotificationPrefs, updatePermissions, updateStore, uploadTemplate,
  type DebugRole, type NotificationPrefs, type Permissions, type ReviewAction, type StoreInput,
} from "./client";

const done = (title: string, message?: string) => notifications.show({ color: "green", title, message: message ?? "" });
const failed = (title: string) => (error: unknown) =>
  notifications.show({ color: "red", title, message: errorMessage(error), autoClose: 8000 });

/** Everything a change to a store, its files or its name can show up in. */
export function useRefreshStores() {
  const client = useQueryClient();
  return () => Promise.all(
    ["stores", "store", "review", "templates", "messages", "people"].map((key) => client.invalidateQueries({ queryKey: [key] })),
  );
}

export function useReviewVersion() {
  const refresh = useRefreshStores();
  return useMutation({
    mutationFn: (v: { code: string; id: string; label: string; action: ReviewAction; note?: string }) =>
      reviewVersion(v.code, v.id, v.action, v.note),
    onSuccess: (_data, v) => {
      if (v.action === "publish") done(`${v.label} is live`, `Put it in the game and change the sign to ${v.label}.`);
      else done(v.action === "approve" ? `${v.label} approved` : `${v.label} declined`);
    },
    onError: failed("Nothing was changed"),
    // Also after a failure: usually somebody else got there first.
    onSettled: refresh,
  });
}

export function useReviewName() {
  const refresh = useRefreshStores();
  return useMutation({
    mutationFn: (v: { id: string; name: string; action: "approve" | "decline"; note?: string }) => reviewName(v.id, v.action, v.note),
    onSuccess: (_data, v) => done(v.action === "approve" ? `“${v.name}” approved` : `“${v.name}” declined`),
    onError: failed("Nothing was changed"),
    onSettled: refresh,
  });
}

export function useSuggestShopName(code: string) {
  const refresh = useRefreshStores();
  return useMutation({
    mutationFn: (name: string) => suggestShopName(code, name),
    onSuccess: () => { done("Name sent for approval"); void refresh(); },
    onError: failed("The name wasn't sent"),
  });
}

export function useSaveStore() {
  const refresh = useRefreshStores();
  return useMutation({
    mutationFn: (v: { code: string | null; input: StoreInput }) => (v.code ? updateStore(v.code, v.input) : createStore(v.input)),
    onSuccess: (store, v) => { done(v.code ? `Store ${store.code} saved` : `Store ${store.code} created`); void refresh(); },
    onError: failed("The store wasn't saved"),
  });
}

export function useDeleteStore() {
  const refresh = useRefreshStores();
  return useMutation({
    mutationFn: deleteStore,
    onSuccess: (_data, code) => { done(`Store ${code} deleted`); void refresh(); },
    onError: failed("The store wasn't deleted"),
  });
}

export function useRenameVersionFile(code: string) {
  const refresh = useRefreshStores();
  return useMutation({
    mutationFn: (v: { id: string; fileName: string }) => renameVersionFile(code, v.id, v.fileName),
    onSuccess: () => { done("File renamed"); void refresh(); },
    onError: failed("The file wasn't renamed"),
  });
}

export function useUploadTemplate() {
  const refresh = useRefreshStores();
  return useMutation({
    mutationFn: (v: { code: string | null; file: File }) => uploadTemplate(v.code, v.file),
    onSuccess: () => { done("Template added"); void refresh(); },
    onError: failed("The template wasn't added"),
  });
}

export function useDeleteTemplate() {
  const refresh = useRefreshStores();
  return useMutation({
    mutationFn: deleteTemplate,
    onSuccess: () => { done("Template deleted"); void refresh(); },
    onError: failed("The template wasn't deleted"),
  });
}

export function useResendMessage() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: resendMessage,
    onSuccess: () => done("Sending it again", "It appears as a new entry at the top."),
    onError: failed("It wasn't sent again"),
    onSettled: () => client.invalidateQueries({ queryKey: ["messages"] }),
  });
}

export function useUpdateNotificationPrefs() {
  const client = useQueryClient();
  const key = ["notificationPrefs"];
  return useMutation({
    mutationFn: (input: Partial<NotificationPrefs>) => updateNotificationPrefs(input),
    // The switch moves at once, and moves back if saving fails.
    onMutate: async (input) => {
      await client.cancelQueries({ queryKey: key });
      const before = client.getQueryData<NotificationPrefs>(key);
      if (before) client.setQueryData(key, { ...before, ...input });
      return { before };
    },
    onError: (error, _input, context) => {
      client.setQueryData(key, context?.before);
      failed("The setting wasn't saved")(error);
    },
  });
}

export function useSetGameOwner() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (v: { discordId: string; name: string; on: boolean }) => setGameOwner(v.discordId, v.on),
    onSuccess: (_data, v) => done(v.on ? `${v.name} is a game owner now` : `${v.name} is no longer a game owner`),
    onError: failed("The role wasn't changed"),
    onSettled: () => client.invalidateQueries({ queryKey: ["people"] }),
  });
}

export function useUpdatePermissions() {
  const client = useQueryClient();
  const key = ["permissions"];
  return useMutation({
    mutationFn: (input: Partial<Permissions>) => updatePermissions(input),
    onMutate: async (input) => {
      await client.cancelQueries({ queryKey: key });
      const before = client.getQueryData<Permissions>(key);
      if (before) client.setQueryData(key, { ...before, ...input });
      return { before };
    },
    onError: (error, _input, context) => {
      client.setQueryData(key, context?.before);
      failed("The permission wasn't changed")(error);
    },
  });
}

export function useDebugRole() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { role: DebugRole; storeCode?: string } | null): Promise<unknown> => (input ? setDebugRole(input) : clearDebugRole()),
    onSuccess: () => client.invalidateQueries(),
    onError: failed("The preview wasn't changed"),
  });
}
