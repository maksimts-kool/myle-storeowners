import { Text, VisuallyHidden } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { getStores, type MeResponse, type StoreSummary } from "../api/client";
import { FloorPicker, MallMap } from "../components/MallMap";
import { LoadError, Loading, SectionTitle, usePageTitle } from "../components/Page";
import { Status } from "../components/Status";
import { FLOORS, floorName } from "../utils/mall";
import { STORE_STATE } from "../utils/status";

function DirectoryRow({ store }: { store: StoreSummary }) {
  const owner = store.ownerDisplayName ?? (store.ownerDiscordId ? "Owner's name unknown" : null);
  const unnamed = owner || store.ownerHidden ? "No shop name yet" : "No owner";
  return (
    <li>
      <Link to={`/stores/${store.code}`} className={`directory__row${store.isOwner ? " directory__row--mine" : ""}`}>
        <span className="directory__code">{store.code}</span>
        <span style={{ minWidth: 0 }}>
          <Text span display="block" fw={600} truncate>{store.shopName ?? unnamed}</Text>
          {owner && <Text span display="block" size="sm" c="dimmed" truncate>{store.isOwner ? "Your store" : owner}</Text>}
        </span>
        <Status {...STORE_STATE[store.state]} />
      </Link>
    </li>
  );
}

export function MapPage({ me }: { me: MeResponse }) {
  usePageTitle("Map");
  const [params, setParams] = useSearchParams();
  const { data: stores, isPending, error, refetch } = useQuery({ queryKey: ["stores"], queryFn: getStores });

  if (isPending) return <Loading />;
  if (!stores) return <LoadError what="The mall" error={error} retry={() => void refetch()} />;

  // Hidden stores are kept for the record; game owners find them under Stores.
  const shown = stores.filter((store) => !store.hidden || (store.isOwner && me.role !== "game_owner"));
  const asked = Number(params.get("floor"));
  const homeFloor = shown.find((store) => store.isOwner && FLOORS[store.floor])?.floor ?? 1;
  const floor = FLOORS[asked] ? asked : homeFloor;
  const floors = [...new Set(shown.map((s) => s.floor))];

  return (
    <>
      <VisuallyHidden component="h1">Mall map</VisuallyHidden>
      <section className="board" aria-label="Mall map">
        <div className="board__head">
          <FloorPicker floor={floor} onChange={(n) => setParams({ floor: String(n) }, { replace: true })} />
          <ul className="legend">
            <li><span className="swatch swatch--live" />Live</li>
            <li><span className="swatch swatch--dark" />Not live</li>
            <li><span className="swatch swatch--vacant" />Vacant</li>
            {shown.some((s) => s.isOwner) && <li><span className="swatch swatch--mine" />Yours</li>}
          </ul>
        </div>
        <MallMap key={floor} floor={floor} stores={shown.filter((s) => s.floor === floor)} />
      </section>

      <div className="directory" style={{ marginTop: "2.5rem" }}>
        {floors.map((n) => (
          <section key={n}>
            <SectionTitle icon="floor">{floorName(n)}</SectionTitle>
            <ul className="rows">{shown.filter((s) => s.floor === n).map((s) => <DirectoryRow key={s.code} store={s} />)}</ul>
          </section>
        ))}
      </div>
      {shown.length === 0 && (
        <Text mt="xl">
          {me.role === "game_owner" ? <>The mall has no stores yet. <Link to="/admin/stores">Add the first one</Link></> : "The mall has no stores yet."}
        </Text>
      )}
    </>
  );
}
