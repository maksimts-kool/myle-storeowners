import { useState } from "react";
import { Anchor, Button, Text } from "@mantine/core";
import { modals } from "@mantine/modals";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { getStores, type StoreSummary } from "../api/client";
import { useDeleteStore } from "../api/mutations";
import { LoadError, Loading, PageHead } from "../components/Page";
import { Status } from "../components/Status";
import { StoreFormModal } from "../components/StoreFormModal";
import { floorName } from "../utils/mall";
import { STORE_STATE } from "../utils/status";
import { Icon } from "../components/icons";

export function StoresAdminPage() {
  const { data: stores, isPending, error, refetch } = useQuery({ queryKey: ["stores"], queryFn: getStores });
  const remove = useDeleteStore();
  const [form, setForm] = useState<{ store: StoreSummary | null } | null>(null);

  const confirmDelete = (store: StoreSummary) => modals.openConfirmModal({
    title: `Delete store ${store.code}?`,
    children: <Text size="sm">This deletes the store, every version and its templates for good. To keep them, close or hide the store instead.</Text>,
    labels: { confirm: `Delete ${store.code}`, cancel: "Cancel" },
    confirmProps: { color: "red" },
    onConfirm: () => remove.mutate(store.code),
  });

  return (
    <>
      <PageHead title="Stores" icon="store" action={<Button leftSection={<Icon name="add" />} onClick={() => setForm({ store: null })}>New store</Button>}>
        Assign owners, open and close stores, and set what the signs show.
      </PageHead>
      {isPending && <Loading />}
      {!isPending && !stores && <LoadError what="The stores" error={error} retry={() => void refetch()} />}
      {stores?.length === 0 && <Text fz="lg">The mall has no stores yet. Create the first one.</Text>}
      {stores && stores.length > 0 && (
        <ul className="rows">
          {stores.map((store) => (
            <li key={store.code} className="item" style={{ alignItems: "center" }}>
              <div>
                <Text fw={800} fz="lg" className="break">
                  <Anchor component={Link} to={`/stores/${store.code}`} inherit>{store.code}</Anchor>
                  {store.shopName && <Text span inherit fw={600}> {store.shopName}</Text>}
                </Text>
                <Text size="sm">
                  {store.ownerDisplayName ?? (store.ownerDiscordId ? "Owner's name unknown" : "No owner")}, {floorName(store.floor).toLowerCase()}
                  {store.liveLabel ? `, sign reads ${store.liveLabel}` : ""}{store.hidden ? ", hidden from the map" : ""}
                </Text>
                <Status {...STORE_STATE[store.state]} />
              </div>
              <div className="item__actions">
                <Button size="sm" variant="subtle" c="var(--tone-bad)" leftSection={<Icon name="delete" />} aria-label={`Delete ${store.code}`} onClick={() => confirmDelete(store)}>Delete</Button>
                <Button size="sm" variant="default" leftSection={<Icon name="settings" />} aria-label={`Settings for ${store.code}`} onClick={() => setForm({ store })}>Settings</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <StoreFormModal opened={form !== null} onClose={() => setForm(null)} store={form?.store ?? null} />
    </>
  );
}
