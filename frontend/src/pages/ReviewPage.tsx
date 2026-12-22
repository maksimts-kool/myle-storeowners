import { useState } from "react";
import { Anchor, Button, Group, Text } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { getReviewQueue, getStores, type ReviewName, type ReviewVersion } from "../api/client";
import { useReviewName } from "../api/mutations";
import { LoadError, Loading, PageHead, SectionTitle } from "../components/Page";
import { DeclineModal, ReviewActions } from "../components/ReviewActions";
import { formatBytes, formatDateTime } from "../utils/format";
import { Icon } from "../components/icons";

function VersionItem({ version, liveLabel }: { version: ReviewVersion; liveLabel: string | null }) {
  return (
    <li className="item">
      <div>
        <Text fw={800} fz="lg">
          <Anchor component={Link} to={`/stores/${version.storeCode}`} inherit>{version.label}</Anchor>
          {version.shopName && <Text span inherit fw={600}> {version.shopName}</Text>}
        </Text>
        <Text size="sm" className="break">{version.fileName}, {formatBytes(version.fileSize)}</Text>
        <Text size="sm" c="dimmed">
          Uploaded {formatDateTime(version.uploadedAt)}{version.uploadedByName ? ` by ${version.uploadedByName}` : ""}
          {version.fromPreviousOwner ? ", who no longer owns this store" : ""}
        </Text>
        {version.note && <p className="quote">{version.note}</p>}
      </div>
      <div className="item__actions"><ReviewActions code={version.storeCode} version={version} liveLabel={liveLabel} /></div>
    </li>
  );
}

function NameItem({ proposal }: { proposal: ReviewName }) {
  const review = useReviewName();
  const [declining, setDeclining] = useState(false);
  const act = (action: "approve" | "decline", note?: string) =>
    review.mutate({ id: proposal.id, name: proposal.name, action, note }, { onSettled: () => setDeclining(false) });
  return (
    <li className="item">
      <div>
        <Text fw={800} fz="lg" className="break">{proposal.name}</Text>
        <Text size="sm">
          For <Anchor component={Link} to={`/stores/${proposal.storeCode}`} inherit>{proposal.storeCode}</Anchor>,{" "}
          {proposal.currentName ? `now called “${proposal.currentName}”` : "which has no name yet"}
        </Text>
        <Text size="sm" c="dimmed">Suggested {formatDateTime(proposal.createdAt)}{proposal.proposedByName ? ` by ${proposal.proposedByName}` : ""}</Text>
      </div>
      <Group gap="xs" className="item__actions">
        <Button size="sm" variant="default" c="var(--tone-bad)" leftSection={<Icon name="decline" />} disabled={review.isPending} onClick={() => setDeclining(true)}>Decline</Button>
        <Button size="sm" leftSection={<Icon name="approve" />} loading={review.isPending} onClick={() => act("approve")}>Approve</Button>
      </Group>
      {declining && (
        <DeclineModal
          opened
          onClose={() => setDeclining(false)}
          title={`Decline “${proposal.name}”`}
          consequence="The store keeps its current name. The owner can suggest another one."
          pending={review.isPending}
          onDecline={(note) => act("decline", note || undefined)}
        />
      )}
    </li>
  );
}

export function ReviewPage() {
  const { data, isPending, error, refetch } = useQuery({ queryKey: ["review"], queryFn: getReviewQueue, refetchInterval: 60_000 });
  const stores = useQuery({ queryKey: ["stores"], queryFn: getStores });
  const liveLabel = (code: string) => stores.data?.find((s) => s.code === code)?.liveLabel ?? null;
  const waiting = data?.versions.filter((v) => v.status === "PENDING") ?? [];
  const approved = data?.versions.filter((v) => v.status === "APPROVED") ?? [];
  const groups = [
    { title: "Files to check", icon: "fileCheck" as const, items: waiting.map((v) => <VersionItem key={v.id} version={v} liveLabel={liveLabel(v.storeCode)} />) },
    { title: "Approved, not in the game yet", icon: "fileApproved" as const, items: approved.map((v) => <VersionItem key={v.id} version={v} liveLabel={liveLabel(v.storeCode)} />) },
    { title: "Shop names", icon: "name" as const, items: (data?.names ?? []).map((n) => <NameItem key={n.id} proposal={n} />) },
  ].filter((group) => group.items.length > 0);

  return (
    <>
      <PageHead title="Review" icon="review">Files and shop names that wait for a game owner, oldest first.</PageHead>
      {isPending && <Loading />}
      {!isPending && !data && <LoadError what="The review queue" error={error} retry={() => void refetch()} />}
      {data && groups.length === 0 && <Text fz="lg" className="with-icon"><Icon name="approve" size={24} />Nothing is waiting. New uploads and shop names show up here.</Text>}
      {groups.map((group) => (
        <section key={group.title} style={{ marginBottom: "2.5rem" }}>
          <SectionTitle icon={group.icon}>{group.title}</SectionTitle>
          <ul className="rows">{group.items}</ul>
        </section>
      ))}
    </>
  );
}
