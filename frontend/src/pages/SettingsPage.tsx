import { useState } from "react";
import { Button, Group, SegmentedControl, Select, Stack, Switch, Text, useMantineColorScheme, type MantineColorScheme } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import { getNotificationPrefs, getStores, type DebugRole, type MeResponse, type NotificationPrefs } from "../api/client";
import { useDebugRole, useUpdateNotificationPrefs } from "../api/mutations";
import { LoadError, Loading, PageHead, SectionTitle } from "../components/Page";
import { Icon, type IconName } from "../components/icons";

type Toggle = [key: keyof NotificationPrefs, label: string];

const GROUPS: { title: string; icon: IconName; adminOnly?: boolean; toggles: Toggle[] }[] = [
  { title: "My files", icon: "file", toggles: [
    ["submissionReceived", "A file I uploaded arrived"],
    ["submissionApproved", "A file was approved"],
    ["submissionDeclined", "A file was declined, and why"],
    ["submissionPublished", "A file went live in the game"],
  ] },
  { title: "My store", icon: "store", toggles: [
    ["storeAssigned", "I get a store"],
    ["storeRemoved", "I lose a store"],
    ["nameApproved", "My shop name was approved"],
    ["nameDeclined", "My shop name was declined, and why"],
  ] },
  { title: "Game owner", icon: "gameOwner", adminOnly: true, toggles: [
    ["reviewNeeded", "A file needs review"],
    ["nameReviewNeeded", "A shop name needs review"],
  ] },
];

/** Local installs only: see the portal as somebody else. */
function RolePreview({ me }: { me: MeResponse }) {
  const current: DebugRole = me.debugMode?.role === "store_owner" ? "STORE_OWNER" : me.debugMode?.role === "member" ? "MEMBER" : "GAME_OWNER";
  const [role, setRole] = useState<DebugRole>(current);
  const [storeCode, setStoreCode] = useState<string | null>(me.debugMode?.storeCode ?? null);
  const preview = useDebugRole();
  const stores = useQuery({ queryKey: ["stores"], queryFn: getStores });
  return (
    <section>
      <SectionTitle icon="preview" mb={0}>Preview as another role</SectionTitle>
      <Text c="dimmed" size="sm" mb="sm">Only on this local portal, and only in this browser.</Text>
      <Group align="flex-end">
        <Select
          label="Role"
          allowDeselect={false}
          value={role}
          onChange={(value) => setRole(value as DebugRole)}
          data={[{ value: "GAME_OWNER", label: "Game owner" }, { value: "STORE_OWNER", label: "Store owner" }, { value: "MEMBER", label: "Member" }]}
        />
        {role === "STORE_OWNER" && <Select label="Store" value={storeCode} onChange={setStoreCode} data={(stores.data ?? []).map((s) => s.code)} />}
        <Button
          loading={preview.isPending}
          disabled={role === "STORE_OWNER" && !storeCode}
          onClick={() => preview.mutate(role === "GAME_OWNER" ? null : { role, ...(role === "STORE_OWNER" && storeCode ? { storeCode } : {}) })}
        >
          Switch
        </Button>
      </Group>
    </section>
  );
}

export function SettingsPage({ me }: { me: MeResponse }) {
  const { data: prefs, isPending, error, refetch } = useQuery({ queryKey: ["notificationPrefs"], queryFn: getNotificationPrefs });
  const update = useUpdateNotificationPrefs();
  const { colorScheme, setColorScheme } = useMantineColorScheme();

  return (
    <div style={{ maxWidth: 640 }}>
      <PageHead title="Settings" icon="settings" />
      <Stack gap="2.5rem">
        <section>
          <SectionTitle icon="appearance" mb="sm">Appearance</SectionTitle>
          <SegmentedControl
            aria-label="Appearance"
            value={colorScheme}
            onChange={(value) => setColorScheme(value as MantineColorScheme)}
            data={[{ label: "Same as device", value: "auto" }, { label: "Light", value: "light" }, { label: "Dark", value: "dark" }]}
          />
        </section>
        <section>
          <SectionTitle icon="discord" mb={0}>Discord messages</SectionTitle>
          <Text c="dimmed" size="sm">Send me a message when:</Text>
          {isPending && <Loading />}
          {!isPending && !prefs && <LoadError what="Your message settings" error={error} retry={() => void refetch()} />}
          {prefs && GROUPS.filter((g) => !g.adminOnly || me.role === "game_owner").map((group) => (
            <fieldset key={group.title} style={{ border: 0, margin: "1.75rem 0 0", padding: 0 }}>
              <Text component="legend" fw={700} p={0} pb="xs"><span className="with-icon"><Icon name={group.icon} size={18} />{group.title}</span></Text>
              <ul className="rows">
                {group.toggles.map(([key, label]) => (
                  <li key={key}>
                    <Switch
                      label={label}
                      labelPosition="left"
                      size="md"
                      py="sm"
                      checked={prefs[key]}
                      onChange={(event) => update.mutate({ [key]: event.currentTarget.checked })}
                      styles={{ body: { justifyContent: "space-between" }, labelWrapper: { flex: 1 } }}
                    />
                  </li>
                ))}
              </ul>
            </fieldset>
          ))}
        </section>
        {me.canDebug && <RolePreview key={me.debugMode?.role ?? "none"} me={me} />}
      </Stack>
    </div>
  );
}
