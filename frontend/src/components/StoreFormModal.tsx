import { useState } from "react";
import { Alert, Button, Group, Input, Modal, NumberInput, SegmentedControl, Select, Stack, Switch, TextInput } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import { errorMessage, getVerifiedMembers, type StoreStatus, type StoreSummary } from "../api/client";
import { useSaveStore } from "../api/mutations";
import { validateRoom } from "../utils/room";
import { RoomLayoutFields } from "./RoomLayoutFields";
import { Icon } from "./icons";

interface Props {
  opened: boolean;
  onClose: () => void;
  store: StoreSummary | null; // null = create
}

export function StoreFormModal({ opened, onClose, store }: Props) {
  return (
    <Modal opened={opened} onClose={onClose} title={store ? `Settings for ${store.code}` : "New store"} size="lg">
      {/* Mounted only while open, so it always starts from the current values. */}
      {opened && <StoreForm store={store} onClose={onClose} />}
    </Modal>
  );
}

function StoreForm({ store, onClose }: { store: StoreSummary | null; onClose: () => void }) {
  const save = useSaveStore();
  const [code, setCode] = useState("");
  const [shopName, setShopName] = useState(store?.shopName ?? "");
  const [owner, setOwner] = useState(store?.ownerDiscordId ?? null);
  const [status, setStatus] = useState<StoreStatus>(store?.status ?? "VACANT");
  const [version, setVersion] = useState<number | null>(store?.liveVersionNumber ?? null);
  const [hidden, setHidden] = useState(store?.hidden ?? false);
  const [room, setRoom] = useState(store?.room ?? null);
  const members = useQuery({ queryKey: ["verifiedMembers"], queryFn: getVerifiedMembers, staleTime: 5 * 60_000 });

  const options = (members.data ?? []).map((m) => ({
    value: m.discordId,
    label: m.robloxUsername ? `${m.discordName} (${m.robloxUsername})` : m.discordName,
  }));
  if (store?.ownerDiscordId && !options.some((o) => o.value === store.ownerDiscordId)) {
    options.unshift({ value: store.ownerDiscordId, label: store.ownerDisplayName ?? "Current owner" });
  }

  function changeOwner(next: string | null) {
    setOwner(next);
    // A vacant store has no owner, and a store that gets one opens.
    if (next && status === "VACANT") setStatus("OPEN");
    if (!next && status === "OPEN") setStatus("VACANT");
  }

  const label = (store?.code ?? code.trim().toUpperCase()) || "A1";
  const handover = store !== null && owner !== store.ownerDiscordId;
  const codeError = code && !/^[A-Za-z0-9_-]{1,16}$/.test(code.trim()) ? "Use up to 16 letters, digits, - or _" : null;
  const nameError = shopName.trim().length === 1 ? "Use at least 2 characters" : null;
  const versionError = store?.currentVersion && version === null ? "A store with a live file needs a version" : null;
  const valid = (store || (code.trim() && !codeError)) && !nameError && !versionError && (room === null || validateRoom(room).valid);

  function submit() {
    save.mutate({
      code: store?.code ?? null,
      input: {
        ...(store ? {} : { code: code.trim().toUpperCase() }),
        shopName: shopName.trim() || null,
        ownerDiscordId: owner,
        status,
        hidden,
        // Sent only when edited, so saving never undoes a publish made meanwhile.
        ...(version !== (store?.liveVersionNumber ?? null) ? { versionNumber: version } : {}),
        room,
      },
    }, { onSuccess: onClose });
  }

  return (
    <form onSubmit={(event) => { event.preventDefault(); if (valid) submit(); }}>
      <Stack gap="md">
        {!store && (
          <TextInput
            label="Store code"
            description="As on the sign in the game. A codes are on floor 1, B codes on floor 2."
            value={code}
            error={codeError}
            required
            autoComplete="off"
            data-autofocus
            onChange={(event) => setCode(event.currentTarget.value)}
          />
        )}
        <Select
          label="Owner"
          description="Verified members of the Discord server."
          placeholder={members.isPending ? "Loading members…" : "No owner"}
          data={options}
          value={owner}
          onChange={changeOwner}
          searchable
          clearable
          nothingFoundMessage="Nobody by that name is verified"
        />
        {members.isError && <Alert color="amber" title="The member list isn't available">{errorMessage(members.error)}</Alert>}
        {handover && (
          <Alert color="amber" title={owner ? "The new owner starts fresh" : "The store loses its owner"}>
            {store.ownerDiscordId ? `${store.ownerDisplayName ?? "The current owner"} loses access to the store and its files. ` : ""}
            {owner ? "The new owner gets the templates, but none of the earlier files. " : ""}
            Everyone affected gets a Discord message.
          </Alert>
        )}
        <Input.Wrapper label="Status" labelElement="div">
          <SegmentedControl
            fullWidth
            mt={4}
            value={status}
            onChange={(value) => setStatus(value as StoreStatus)}
            data={[
              { label: "Open", value: "OPEN" },
              { label: "Closed", value: "CLOSED" },
              { label: "Vacant", value: "VACANT", disabled: owner !== null },
            ]}
          />
        </Input.Wrapper>
        <TextInput
          label="Shop name"
          description="Empty shows just the store code."
          value={shopName}
          error={nameError}
          maxLength={40}
          autoComplete="off"
          onChange={(event) => setShopName(event.currentTarget.value)}
        />
        <NumberInput
          label="Version on the sign"
          description={version ? `The sign in the game reads ${label}-v${version}. The next upload continues after it.` : "Leave empty if nothing has been built yet."}
          value={version ?? ""}
          error={versionError}
          min={1}
          max={9999}
          allowDecimal={false}
          allowNegative={false}
          onChange={(value) => setVersion(typeof value === "number" ? value : null)}
        />
        <Switch
          label="Hide from the map and the directory"
          description="Only game owners can still see it."
          checked={hidden}
          onChange={(event) => setHidden(event.currentTarget.checked)}
        />
        <RoomLayoutFields room={room} onChange={setRoom} />
        <Group justify="flex-end" mt="sm">
          <Button variant="default" onClick={onClose}>Cancel</Button>
          <Button type="submit" leftSection={<Icon name={store ? "save" : "add"} />} loading={save.isPending} disabled={!valid}>{store ? "Save" : "Create store"}</Button>
        </Group>
      </Stack>
    </form>
  );
}
