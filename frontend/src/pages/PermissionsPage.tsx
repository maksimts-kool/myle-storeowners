import { Switch, Text } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import { getPermissions, type Permissions } from "../api/client";
import { useUpdatePermissions } from "../api/mutations";
import type { IconName } from "../components/icons";
import { LoadError, Loading, PageHead, SectionTitle } from "../components/Page";
import { PeopleTabs } from "../components/PeopleTabs";

const ROLES: { title: string; icon: IconName; about: string; permissions: [keyof Permissions, string, string][] }[] = [
  {
    title: "Store owners",
    icon: "store",
    about: "What they can do in their own store.",
    permissions: [
      ["ownerUpload", "Upload builds", "New files go to review as usual."],
      ["ownerDownload", "Download their files", "The builds they uploaded, including the live one."],
      ["ownerHistory", "See older versions", "When off, they only see the newest file and what is approved or live."],
      ["ownerSuggestName", "Suggest a shop name", "A game owner still has to approve it."],
      ["ownerTemplates", "Download templates", "The starting files for a build."],
    ],
  },
  {
    title: "Members",
    icon: "person",
    about: "What everyone who logs in can see and do in every store. Store owners are members in the stores that aren't theirs.",
    permissions: [
      ["memberOwners", "See who owns a store", "On the map, in the list and on the store's page."],
      ["memberFileDetails", "See details of the live file", "Its name, size and dates. The version number is always shown."],
      ["memberRooms", "See room layouts", "The size and drawing of the unit."],
      ["memberDownload", "Download live files", "Anyone could then take a copy of any store's build."],
      ["memberTemplates", "Download templates", "Useful if people build before they get a store."],
    ],
  },
];

export function PermissionsPage() {
  const { data, isPending, error, refetch } = useQuery({ queryKey: ["permissions"], queryFn: getPermissions });
  const update = useUpdatePermissions();
  return (
    <>
      <PageHead title="Permissions" icon="permissions">
        Choose what each role can do. Changes are saved at once and also apply to people who are already logged in.
      </PageHead>
      <PeopleTabs />
      {isPending && <Loading />}
      {!isPending && !data && <LoadError what="The permissions" error={error} retry={() => void refetch()} />}
      {data && (
        <div className="columns columns--even">
          {ROLES.map((role) => (
            <section key={role.title}>
              <SectionTitle icon={role.icon} mb={4}>{role.title}</SectionTitle>
              <Text size="sm" c="dimmed" mb="sm">{role.about}</Text>
              <ul className="rows">
                {role.permissions.map(([key, label, description]) => (
                  <li key={key}>
                    <Switch
                      label={label}
                      description={description}
                      labelPosition="left"
                      size="md"
                      py="sm"
                      checked={data[key]}
                      onChange={(event) => update.mutate({ [key]: event.currentTarget.checked })}
                      styles={{ body: { justifyContent: "space-between", alignItems: "center" }, labelWrapper: { flex: 1 }, label: { fontWeight: 600 } }}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <section>
            <SectionTitle icon="gameOwner" mb={4}>Game owners</SectionTitle>
            <Text>Game owners can always do everything, so nobody can lock themselves out. Choose who they are under People.</Text>
          </section>
        </div>
      )}
    </>
  );
}
