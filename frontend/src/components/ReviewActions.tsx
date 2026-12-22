import { useState } from "react";
import { Button, Group, Modal, Text, Textarea } from "@mantine/core";
import { modals } from "@mantine/modals";
import { versionDownloadUrl, type VersionDto } from "../api/client";
import { useReviewVersion } from "../api/mutations";
import { Icon } from "./icons";

/** Asks for a reason and hands it over. The reason goes to the owner word for word. */
export function DeclineModal({ opened, onClose, title, consequence, pending, onDecline }: {
  opened: boolean;
  onClose: () => void;
  title: string;
  consequence: string;
  pending: boolean;
  onDecline: (note: string) => void;
}) {
  const [note, setNote] = useState("");
  return (
    <Modal opened={opened} onClose={onClose} title={title}>
      <form onSubmit={(event) => { event.preventDefault(); onDecline(note.trim()); }}>
        <Text size="sm" mb="md">{consequence}</Text>
        <Textarea
          label="What needs to change?"
          description="The owner gets this text in a Discord message."
          autosize
          minRows={3}
          maxLength={1000}
          value={note}
          onChange={(event) => setNote(event.currentTarget.value)}
          data-autofocus
        />
        <Group justify="flex-end" mt="lg">
          <Button variant="default" onClick={onClose}>Cancel</Button>
          <Button type="submit" color="red" leftSection={<Icon name="decline" />} loading={pending}>Decline</Button>
        </Group>
      </form>
    </Modal>
  );
}

/** What a game owner can do with one version, given where it stands. */
export function ReviewActions({ code, version, liveLabel }: { code: string; version: VersionDto; liveLabel: string | null }) {
  const review = useReviewVersion();
  const [declining, setDeclining] = useState(false);
  const act = (action: "approve" | "publish" | "decline", note?: string) =>
    review.mutate({ code, id: version.id, label: version.label, action, note }, { onSettled: () => setDeclining(false) });
  const running = (action: string) => review.isPending && review.variables.action === action;

  const waiting = version.status === "PENDING";
  const canDecline = waiting || version.status === "APPROVED";
  const rollback = version.status === "SUPERSEDED";
  const canPublish = version.hasFile && (canDecline || rollback);

  function confirmPublish() {
    modals.openConfirmModal({
      title: rollback ? `Go back to ${version.label}?` : `Publish ${version.label}?`,
      children: (
        <Text size="sm">
          {liveLabel && liveLabel !== version.label ? `It replaces ${liveLabel} as the live file, and the owner is told it is live. ` : "The owner is told it is live. "}
          Then put the file in the game and change the store's sign to <span style={{ whiteSpace: "nowrap" }}>{version.label}</span>.
        </Text>
      ),
      labels: { confirm: rollback ? "Go back" : "Publish", cancel: "Cancel" },
      onConfirm: () => act("publish"),
    });
  }

  return (
    <>
      {version.hasFile && <Button size="sm" variant="default" leftSection={<Icon name="download" />} component="a" href={versionDownloadUrl(code, version.id)}>Download</Button>}
      {canDecline && <Button size="sm" variant="default" c="var(--tone-bad)" leftSection={<Icon name="decline" />} disabled={review.isPending} onClick={() => setDeclining(true)}>Decline</Button>}
      {waiting && <Button size="sm" variant="default" leftSection={<Icon name="approve" />} loading={running("approve")} disabled={review.isPending} onClick={() => act("approve")}>Approve</Button>}
      {canPublish && (
        <Button size="sm" variant={rollback ? "default" : "filled"} leftSection={<Icon name={rollback ? "back" : "inGame"} />} loading={running("publish")} disabled={review.isPending} onClick={confirmPublish}>
          {rollback ? "Publish again" : "Publish"}
        </Button>
      )}
      {declining && (
        <DeclineModal
          opened
          onClose={() => setDeclining(false)}
          title={`Decline ${version.label}`}
          consequence="This deletes the file for good. The owner has to upload a new one."
          pending={running("decline")}
          onDecline={(note) => act("decline", note || undefined)}
        />
      )}
    </>
  );
}
