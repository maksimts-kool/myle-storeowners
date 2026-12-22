import { useState } from "react";
import { Alert, Anchor, Button, Center, Group, Modal, Select, Stack, Text, TextInput } from "@mantine/core";
import { modals } from "@mantine/modals";
import { IconSearch } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { getPeople, getStores, type MeResponse, type Person, type Role } from "../api/client";
import { useSaveStore, useSetGameOwner } from "../api/mutations";
import { Icon, type IconName } from "../components/icons";
import { LoadError, Loading, PageHead, SectionTitle } from "../components/Page";
import { PeopleTabs } from "../components/PeopleTabs";
import { plural } from "../utils/format";

const ROLE: Record<Role, { label: string; icon: IconName }> = {
  game_owner: { label: "Game owner", icon: "gameOwner" },
  store_owner: { label: "Store owner", icon: "store" },
  member: { label: "Member", icon: "person" },
};

const nameOf = (person: Person) => person.name ?? "Name unknown";
const PAGE = 100;

function confirm(title: string, text: string, action: string, onConfirm: () => void, danger = true) {
  modals.openConfirmModal({
    title,
    children: <Text size="sm">{text}</Text>,
    labels: { confirm: action, cancel: "Cancel" },
    confirmProps: danger ? { color: "red" } : {},
    zIndex: 300, // above the person's own dialog
    onConfirm,
  });
}

function PersonDialog({ person, isMe, onClose }: { person: Person; isMe: boolean; onClose: () => void }) {
  const stores = useQuery({ queryKey: ["stores"], queryFn: getStores });
  const role = useSetGameOwner();
  const save = useSaveStore();
  const [code, setCode] = useState<string | null>(null);
  const name = nameOf(person);
  const isGameOwner = person.role === "game_owner";
  const others = (stores.data ?? []).filter((store) => store.ownerDiscordId !== person.discordId);
  const chosen = others.find((store) => store.code === code);

  const setRole = (on: boolean) => confirm(
    on ? `Make ${name} a game owner?` : `Remove ${name} as a game owner?`,
    on
      ? "They can then do everything you can: review and publish files, and manage stores, people and permissions."
      : "They lose access to reviews, stores, people and permissions right away. Stores they own stay theirs.",
    on ? "Make game owner" : "Remove role",
    () => role.mutate({ discordId: person.discordId, name, on }),
    !on,
  );

  const takeStore = (storeCode: string) => confirm(
    `Take ${storeCode} from ${name}?`,
    "They lose access to the store and its files, and the store becomes vacant. They get a Discord message.",
    `Take ${storeCode}`,
    () => save.mutate({ code: storeCode, input: { ownerDiscordId: null } }),
  );

  const giveStore = () => {
    if (!chosen) return;
    const give = () => save.mutate({ code: chosen.code, input: { ownerDiscordId: person.discordId } }, { onSuccess: () => setCode(null) });
    if (!chosen.ownerDiscordId) return give();
    confirm(
      `Give ${chosen.code} to ${name}?`,
      `${chosen.ownerDisplayName ?? "The current owner"} loses access to the store and its files. ${name} gets the templates, but none of the earlier files. Both get a Discord message.`,
      `Give ${chosen.code}`,
      give,
    );
  };

  return (
    <Modal opened onClose={onClose} title={name} size="lg">
      <Stack gap="xl">
        <Text size="sm" c="dimmed" className="break">
          {person.robloxUsername ? `${person.robloxUsername} on Roblox, ` : ""}Discord ID {person.discordId}
        </Text>
        {person.verified === false && (
          <Alert color="amber" title="Not verified any more">
            {isGameOwner ? "They can still log in, because game owners always can." : "They can't log in again until they are verified in the Discord server."}
          </Alert>
        )}

        <section>
          <SectionTitle icon={ROLE[person.role].icon}>Role</SectionTitle>
          <Text size="sm" mb="sm">{ROLE[person.role].label}</Text>
          {person.fixed ? (
            <Text size="sm">This role is set on the server, so it can't be removed here.</Text>
          ) : isMe ? (
            <Text size="sm">You can't remove your own role. Ask another game owner.</Text>
          ) : isGameOwner ? (
            <Button size="sm" variant="default" c="var(--tone-bad)" leftSection={<Icon name="storeLost" />} loading={role.isPending} onClick={() => setRole(false)}>
              Remove as game owner
            </Button>
          ) : (
            <Button size="sm" variant="default" leftSection={<Icon name="gameOwner" />} loading={role.isPending} disabled={person.verified !== true} onClick={() => setRole(true)}>
              Make game owner
            </Button>
          )}
        </section>

        <section>
          <SectionTitle icon="store">Stores</SectionTitle>
          {person.storeCodes.length === 0 && <Text size="sm" mb="sm">No stores.</Text>}
          {person.storeCodes.length > 0 && (
            <ul className="rows" style={{ marginBottom: "1rem" }}>
              {person.storeCodes.map((storeCode) => (
                <li key={storeCode}>
                  <Group justify="space-between" py="xs" wrap="nowrap">
                    <Text fw={600} className="break">
                      <Anchor component={Link} to={`/stores/${storeCode}`} inherit>{storeCode}</Anchor>{" "}
                      {stores.data?.find((store) => store.code === storeCode)?.shopName}
                    </Text>
                    <Button
                      size="sm"
                      variant="subtle"
                      c="var(--tone-bad)"
                      leftSection={<Icon name="storeLost" />}
                      loading={save.isPending && save.variables.code === storeCode}
                      aria-label={`Take ${storeCode} from ${name}`}
                      onClick={() => takeStore(storeCode)}
                    >
                      Take away
                    </Button>
                  </Group>
                </li>
              ))}
            </ul>
          )}
          <Group align="flex-end" gap="sm">
            <Select
              label="Give a store"
              placeholder="Choose a store"
              flex="1 1 14rem"
              searchable
              value={code}
              onChange={setCode}
              disabled={person.verified !== true}
              data={[...others].sort((a, b) => Number(Boolean(a.ownerDiscordId)) - Number(Boolean(b.ownerDiscordId))).map((store) => ({
                value: store.code,
                label: `${store.code}, ${store.ownerDiscordId ? `now ${store.ownerDisplayName ?? "someone else"}'s` : "no owner"}`,
              }))}
            />
            <Button leftSection={<Icon name="add" />} disabled={!chosen} loading={save.isPending && save.variables.code === code} onClick={giveStore}>Give</Button>
          </Group>
          {person.verified === null && <Text size="sm" c="dimmed" mt="xs">The Discord bot isn't answering, so nobody new can get a store or a role right now.</Text>}
        </section>

        <Anchor component={Link} to={`/admin/messages?search=${person.discordId}`} size="sm" fw={600} className="with-icon">
          <Icon name="message" />Messages sent to {name}
        </Anchor>
      </Stack>
    </Modal>
  );
}

export function PeoplePage({ me }: { me: MeResponse }) {
  const [params, setParams] = useSearchParams();
  const { data, isPending, error, refetch } = useQuery({ queryKey: ["people"], queryFn: getPeople });
  const [openId, setOpenId] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const search = params.get("search") ?? "";
  const role = params.get("role");
  const set = (key: "search" | "role", value: string | null) => {
    setLimit(PAGE);
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    }, { replace: true });
  };

  const words = search.trim().toLowerCase();
  const found = (data?.people ?? []).filter((person) =>
    (!role || person.role === role)
    && (!words || [person.name, person.robloxUsername, person.discordId, ...person.storeCodes].some((text) => text?.toLowerCase().includes(words))));
  const open = data?.people.find((person) => person.discordId === openId);

  return (
    <>
      <PageHead title="People" icon="people">Everyone who can use the portal. Give people stores, and choose who the game owners are.</PageHead>
      <PeopleTabs />
      {isPending && <Loading />}
      {!isPending && !data && <LoadError what="The people" error={error} retry={() => void refetch()} />}
      {data && (
        <>
          {!data.botAvailable && (
            <Alert color="amber" mb="lg" title="Only part of the list is shown">
              The Discord bot isn't answering, so members without a store or a role are missing. Try again in a few minutes.
            </Alert>
          )}
          <Group align="flex-end" mb="lg" gap="sm">
            <TextInput
              type="search"
              label="Person"
              placeholder="Name, Roblox name, ID or store"
              w={280}
              leftSection={<IconSearch size={16} aria-hidden />}
              value={search}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => set("search", event.currentTarget.value)}
            />
            <Select
              label="Role"
              placeholder="All"
              w={170}
              clearable
              value={role}
              onChange={(value) => set("role", value)}
              data={Object.entries(ROLE).map(([value, { label }]) => ({ value, label }))}
            />
            <Text size="sm" c="dimmed" pb={8} aria-live="polite">{plural(found.length, "person", "people")}</Text>
          </Group>
          {found.length === 0 && <Text fz="lg">Nobody matches. Only verified members of the Discord server are listed.</Text>}
          {found.length > 0 && (
            <ul className="rows">
              {found.slice(0, limit).map((person) => (
                <li key={person.discordId} className="item item--center">
                  <div>
                    <Text fw={700} fz="lg" className="break">
                      {nameOf(person)}{person.discordId === me.user?.discordId ? " (you)" : ""}
                    </Text>
                    <Text size="sm" className="with-icon break">
                      <Icon name={ROLE[person.role].icon} size={16} />
                      {ROLE[person.role].label}{person.storeCodes.length > 0 ? `, ${person.storeCodes.join(", ")}` : ""}
                      {person.verified === false ? ", not verified any more" : ""}
                    </Text>
                    <Text size="sm" c="dimmed" className="break">{person.robloxUsername ?? person.discordId}</Text>
                  </div>
                  <div className="item__actions">
                    <Button size="sm" variant="default" leftSection={<Icon name="settings" />} aria-label={`Manage ${nameOf(person)}`} onClick={() => setOpenId(person.discordId)}>Manage</Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {found.length > limit && <Center mt="lg"><Button variant="default" onClick={() => setLimit(limit + PAGE)}>Show more people</Button></Center>}
        </>
      )}
      {open && <PersonDialog key={open.discordId} person={open} isMe={open.discordId === me.user?.discordId} onClose={() => setOpenId(null)} />}
    </>
  );
}
