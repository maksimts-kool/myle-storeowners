import { useState } from "react";
import { Anchor, Box, Button, Group, Stack, Text, TextInput, Title } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { currentDownloadUrl, getStore, templateDownloadUrl, type StoreDetail } from "../api/client";
import { useSuggestShopName } from "../api/mutations";
import { LoadError, Loading, SectionTitle, usePageTitle } from "../components/Page";
import { RoomDiagram, studs } from "../components/RoomDiagram";
import { StoreFormModal } from "../components/StoreFormModal";
import { UploadPanel } from "../components/UploadPanel";
import { VersionHistory } from "../components/VersionHistory";
import { formatBytes, formatDay } from "../utils/format";
import { floorName } from "../utils/mall";
import { DOOR, ROOM_HEIGHT, floorArea } from "../utils/room";
import { STORE_STATE, type Tone } from "../utils/status";
import { Icon, type IconName } from "../components/icons";

/** Where things stand and what the reader can do about it, in one place. */
function nextStep(store: StoreDetail): { tone: Tone; title: string; text: string; quote?: string | null; icon?: IconName } {
  const { tone } = STORE_STATE[store.state];
  const version = store.versions[0];
  const live = store.liveLabel;
  const who = store.canManage && !store.isOwner;
  const uploadsOff = store.isOwner && !store.can.upload ? "Game owners have turned uploads off for store owners." : null;
  switch (store.state) {
    case "vacant":
      return { tone, title: "This store is vacant", text: "Assign an owner in its settings to open it." };
    case "closed":
      return { tone, title: "This store is closed", text: who ? "Open it in its settings to allow uploads." : "Uploads are off until a game owner opens it again." };
    case "review": {
      const waiting = store.versions.find((v) => v.status === "PENDING")!;
      return {
        tone,
        title: `${waiting.label} is waiting for review`,
        text: who ? "Download it below, then publish, approve or decline it." : `A game owner checks it next, and you'll get a Discord message.${live ? ` Until then ${live} stays live.` : ""}`,
      };
    }
    case "approved": {
      const approved = store.versions.find((v) => v.status === "APPROVED")!;
      return { tone, title: `${approved.label} is approved`, text: who ? "Put it in the game, then publish it below." : "A game owner puts it in the game next. There's nothing you need to do." };
    }
    case "declined":
      return {
        tone,
        title: `${version!.label} was declined`,
        text: uploadsOff ?? `${version!.reviewNote ? "Fix what's noted here, then upload a new file." : "Ask a game owner what to change, then upload a new file."}${live ? ` ${live} is still live.` : ""}`,
        quote: version!.reviewNote,
      };
    case "live":
      // Also a store whose build predates the portal: either way there is nothing of theirs here yet.
      if (store.isOwner && store.versions.length === 0) {
        return { tone, icon: "build", title: "Upload your first build", text: uploadsOff ?? `${live} stays in the game until yours is published. Start from the template.` };
      }
      return { tone, title: `${live} is live in the game`, text: who ? "Nothing is waiting for review." : uploadsOff ?? "Upload a new file whenever you want to change your store." };
    default:
      return { tone, title: "Nothing is in the game yet", text: who ? "The owner hasn't uploaded a build." : uploadsOff ?? "Download the template, build your store in Roblox Studio, then upload it here." };
  }
}

function ShopName({ store }: { store: StoreDetail }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const suggest = useSuggestShopName(store.code);
  const proposal = store.nameProposal;

  return (
    <section>
      <SectionTitle icon="name">Shop name</SectionTitle>
      <Text className="break">{store.shopName ?? "This store has no shop name yet."}</Text>
      {proposal?.status === "PENDING" && <Text size="sm" mt={4}>“{proposal.name}” is waiting for approval.</Text>}
      {proposal?.status === "DECLINED" && (
        <Text size="sm" mt={4} className="break">
          “{proposal.name}” was declined{proposal.reviewNote ? `: ${proposal.reviewNote}` : "."}
        </Text>
      )}
      {store.can.suggestName && !editing && (
        <Button mt="sm" size="sm" variant="default" leftSection={<Icon name="rename" />} onClick={() => { setName(proposal?.name ?? store.shopName ?? ""); setEditing(true); }}>
          {proposal?.status === "PENDING" ? "Suggest a different name" : "Suggest a name"}
        </Button>
      )}
      {editing && (
        <form onSubmit={(event) => { event.preventDefault(); suggest.mutate(name.trim(), { onSuccess: () => setEditing(false) }); }}>
          <TextInput
            mt="sm"
            label="New shop name"
            description="Everyone sees it once a game owner approves it."
            value={name}
            minLength={2}
            maxLength={40}
            required
            autoComplete="off"
            data-autofocus
            onChange={(event) => setName(event.currentTarget.value)}
          />
          <Group mt="sm" gap="xs">
            <Button type="submit" size="sm" leftSection={<Icon name="send" />} loading={suggest.isPending} disabled={name.trim().length < 2}>Send for approval</Button>
            <Button size="sm" variant="default" onClick={() => setEditing(false)}>Cancel</Button>
          </Group>
        </form>
      )}
    </section>
  );
}

function Files({ store }: { store: StoreDetail }) {
  return (
    <section>
      <SectionTitle icon="file">Templates</SectionTitle>
      {store.templates.length === 0 && (
        <Text c="dimmed">
          There's no template yet. {store.canManage ? <Anchor component={Link} to="/admin/templates">Add one</Anchor> : "Ask a game owner for one."}
        </Text>
      )}
      <Stack gap="sm">
        {store.templates.map((template) => (
          <Group key={template.id} justify="space-between" wrap="nowrap">
            <Box miw={0}>
              <Text fw={600} className="break">{template.fileName}</Text>
              <Text size="sm" c="dimmed">{formatBytes(template.fileSize)}, added {formatDay(template.createdAt)}</Text>
            </Box>
            <Button size="sm" variant="default" leftSection={<Icon name="download" />} component="a" href={templateDownloadUrl(store.code, template.id)} aria-label={`Download ${template.fileName}`}>Download</Button>
          </Group>
        ))}
      </Stack>
    </section>
  );
}

function Room({ store }: { store: StoreDetail }) {
  const { room } = store;
  if (!room) return null;
  return (
    <section>
      <SectionTitle icon="size">The unit</SectionTitle>
      <Text>
        {studs(room.width)} by {studs(room.depth)} studs, {studs(ROOM_HEIGHT)} high. That's {floorArea(room).toLocaleString()} square studs of floor.
      </Text>
      <Text size="sm" c="dimmed" mb="sm">
        The doorway is {studs(DOOR.width)} by {studs(DOOR.height)} studs, {studs(room.doorOffset)} from the corner.
      </Text>
      <RoomDiagram room={room} height={300} />
    </section>
  );
}

export function StorePage() {
  const { code = "" } = useParams();
  const [settingsOpen, setSettingsOpen] = useState(false);
  usePageTitle(`Store ${code}`);
  const { data: store, isPending, error, refetch } = useQuery({
    queryKey: ["store", code],
    queryFn: () => getStore(code),
    // A review can finish while the owner has the page open.
    refetchInterval: 60_000,
  });

  if (isPending) return <Loading />;
  if (!store) {
    return (
      <Stack align="flex-start">
        <Box w="100%"><LoadError what={`Store ${code}`} error={error} retry={() => void refetch()} /></Box>
        <Button component={Link} to="/" variant="default" leftSection={<Icon name="map" />}>Back to the map</Button>
      </Stack>
    );
  }

  const mayManage = store.isOwner || store.canManage;
  const step = nextStep(store);
  const owner = store.ownerDisplayName ?? (store.ownerDiscordId ? "name unknown" : null);
  const live = store.currentVersion;

  return (
    <>
      <header className="storefront">
        <span className="storefront__code lettering" aria-hidden>{store.code}</span>
        <div>
          <Title order={1} fz={{ base: 24, sm: 34 }} lh={1.1} className="break">{store.shopName ?? `Store ${store.code}`}</Title>
          <p className="storefront__facts">
            {floorName(store.floor)}{owner ? `, ${store.isOwner ? "your store" : `run by ${owner}`}` : store.ownerHidden ? "" : ", no owner"}
          </p>
        </div>
        <div className="storefront__live">
          <Text fw={800} fz="xl" lh={1.2}>{store.liveLabel ?? STORE_STATE[store.state].label}</Text>
          <p className="storefront__facts">
            {!store.liveLabel ? (store.state === "vacant" ? "Waiting for an owner" : "Not in the game")
              : live?.publishedAt ? `Live since ${formatDay(live.publishedAt)}` : "Live in the game"}
          </p>
        </div>
      </header>

      {!mayManage && (
        <Stack mt="2.5rem" gap="2.5rem" maw={720}>
          {live && <Text>The live file is {live.fileName} ({formatBytes(live.fileSize)}), uploaded {formatDay(live.uploadedAt)}.</Text>}
          {store.canDownloadCurrent && (
            <div><Button variant="default" leftSection={<Icon name="download" />} component="a" href={currentDownloadUrl(store.code)}>Download the live file</Button></div>
          )}
          {store.templates.length > 0 && <Files store={store} />}
          <Room store={store} />
        </Stack>
      )}

      {mayManage && (
        <div className="columns" style={{ marginTop: "2rem" }}>
          <Stack gap="2.5rem">
            <section className="next" data-tone={step.tone}>
              <Title order={2} fz="xl" className="with-icon">
                <Icon name={step.icon ?? STORE_STATE[store.state].icon} size={28} className="next__icon" />{step.title}
              </Title>
              <Text mt={4} maw="60ch">{step.text}</Text>
              {step.quote && <p className="quote">{step.quote}</p>}
              {(store.canManage || store.canDownloadCurrent) && (
                <Group mt="md" gap="xs">
                  {store.canManage && <Button size="sm" variant="default" leftSection={<Icon name="settings" />} onClick={() => setSettingsOpen(true)}>Store settings</Button>}
                  {store.canDownloadCurrent && <Button size="sm" variant="default" leftSection={<Icon name="download" />} component="a" href={currentDownloadUrl(store.code)}>Download the live file</Button>}
                </Group>
              )}
            </section>
            {store.status === "OPEN" && store.can.upload && <UploadPanel store={store} />}
            <section>
              <SectionTitle icon="history">Versions</SectionTitle>
              <VersionHistory store={store} />
            </section>
          </Stack>
          <Stack gap="2.5rem">
            <ShopName store={store} />
            {store.can.downloadTemplates && <Files store={store} />}
            <Room store={store} />
          </Stack>
        </div>
      )}
      {store.canManage && <StoreFormModal opened={settingsOpen} onClose={() => setSettingsOpen(false)} store={store} />}
    </>
  );
}
