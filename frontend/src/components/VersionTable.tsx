import { useState } from "react";
import { ActionIcon, Badge, Button, Group, Menu, Modal, Table, Text, Textarea, TextInput, Tooltip } from "@mantine/core";
import { IconCheck, IconDotsVertical, IconDownload, IconPencil, IconRocket, IconX } from "@tabler/icons-react";
import { versionDownloadUrl, type VersionDto } from "../api/client";
import { useRenameVersionFile, useReview } from "../api/mutations";
import { formatBytes, formatDate, versionColor, versionIdentifier, versionLabel } from "../utils/format";

/** ".rbxl" from "store build.rbxl" — a rename has to keep it. */
function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot > 0 ? fileName.slice(dot).toLowerCase() : "";
}

function renameError(fileName: string, original: string): string | null {
  const trimmed = fileName.trim();
  if (!trimmed) return "Enter a file name";
  if (trimmed.length > 120) return "Keep it under 120 characters";
  if (/[\\/]/.test(trimmed)) return "A file name cannot contain a path";
  const extension = extensionOf(original);
  if (extensionOf(trimmed) !== extension) return `Keep the ${extension} extension`;
  if (trimmed === extension) return "Add a name before the extension";
  return null;
}

export function VersionTable({ code, versions, canManage }: { code: string; versions: VersionDto[]; canManage: boolean }) {
  const review = useReview();
  const rename = useRenameVersionFile(code);
  const [declineFor, setDeclineFor] = useState<VersionDto | null>(null);
  const [renameFor, setRenameFor] = useState<VersionDto | null>(null);
  const [reason, setReason] = useState("");
  const [fileName, setFileName] = useState("");

  if (versions.length === 0) {
    return <Text c="dimmed" size="sm">No versions submitted yet.</Text>;
  }

  const renameProblem = renameFor ? renameError(fileName, renameFor.fileName) : null;

  const rows = versions.map((v) => (
    <Table.Tr key={v.id}>
      <Table.Td><Text fw={700} ff="monospace">{versionIdentifier(code, v.versionNumber, v.createdAt)}</Text></Table.Td>
      <Table.Td><Badge color={versionColor(v.status)} variant="light">{versionLabel(v.status)}</Badge></Table.Td>
      <Table.Td>
        <Text size="sm" truncate maw={220} title={v.fileName}>{v.fileName}</Text>
        <Text size="xs" c="dimmed">{formatBytes(v.fileSize)}</Text>
        {!v.hasFile && <Text size="xs" c="red.6">File removed from the server</Text>}
      </Table.Td>
      <Table.Td><Text size="sm">{formatDate(v.createdAt)}</Text></Table.Td>
      <Table.Td>
        {v.note ? <Text size="xs" c="dimmed" maw={220} lineClamp={2}>{v.note}</Text> : <Text size="xs" c="dimmed">—</Text>}
        {v.reviewNote && <Text size="xs" c="red.6" maw={220} lineClamp={2}>Review: {v.reviewNote}</Text>}
      </Table.Td>
      <Table.Td>
        <Group gap={6} justify="flex-end" wrap="nowrap">
          {v.hasFile ? (
            <Tooltip label="Download">
              <ActionIcon component="a" href={versionDownloadUrl(code, v.id)} variant="light" color="grape">
                <IconDownload size={18} />
              </ActionIcon>
            </Tooltip>
          ) : (
            <Tooltip label="This file is no longer on the server">
              <ActionIcon variant="light" color="gray" disabled><IconDownload size={18} /></ActionIcon>
            </Tooltip>
          )}
          {/* A declined submission is final — nothing can be done with it. */}
          {canManage && v.status !== "DECLINED" && (
            <Menu position="bottom-end" withArrow>
              <Menu.Target>
                <ActionIcon variant="subtle" color="gray"><IconDotsVertical size={18} /></ActionIcon>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Label>Review actions</Menu.Label>
                <Menu.Item
                  leftSection={<IconCheck size={16} />}
                  disabled={!v.hasFile || v.status === "APPROVED" || v.status === "PUBLISHED"}
                  onClick={() => review.mutate({ code, id: v.id, action: "approve" })}
                >
                  Approve
                </Menu.Item>
                <Menu.Item
                  leftSection={<IconRocket size={16} />}
                  color="violet"
                  disabled={!v.hasFile || v.status === "PUBLISHED"}
                  onClick={() => review.mutate({ code, id: v.id, action: "publish" })}
                >
                  Publish to game
                </Menu.Item>
                <Menu.Item
                  leftSection={<IconX size={16} />}
                  color="red"
                  disabled={v.status === "PUBLISHED"}
                  onClick={() => { setDeclineFor(v); setReason(""); }}
                >
                  Decline…
                </Menu.Item>
                <Menu.Divider />
                <Menu.Item
                  leftSection={<IconPencil size={16} />}
                  disabled={!v.hasFile}
                  onClick={() => { setRenameFor(v); setFileName(v.fileName); }}
                >
                  Rename file…
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          )}
        </Group>
      </Table.Td>
    </Table.Tr>
  ));

  return (
    <>
      <Table.ScrollContainer minWidth={640}>
        <Table verticalSpacing="sm" highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Version</Table.Th>
              <Table.Th>Status</Table.Th>
              <Table.Th>File</Table.Th>
              <Table.Th>Uploaded</Table.Th>
              <Table.Th>Notes</Table.Th>
              <Table.Th ta="right">Actions</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>{rows}</Table.Tbody>
        </Table>
      </Table.ScrollContainer>

      <Modal opened={declineFor !== null} onClose={() => setDeclineFor(null)} title={`Decline ${declineFor ? versionIdentifier(code, declineFor.versionNumber, declineFor.createdAt) : ""}`} centered>
        <Text size="sm" mb="sm">
          Declining deletes this file from the server for good. The history entry stays, but the submission can't be
          approved, published or downloaded afterwards — the owner has to upload a new file.
        </Text>
        <Textarea
          label="Reason (sent to the owner)"
          placeholder="Explain what needs to change…"
          autosize
          minRows={3}
          maxLength={1000}
          value={reason}
          onChange={(e) => setReason(e.currentTarget.value)}
        />
        <Group justify="flex-end" mt="md">
          <Button variant="default" onClick={() => setDeclineFor(null)}>Cancel</Button>
          <Button
            color="red"
            loading={review.isPending}
            onClick={() => {
              if (!declineFor) return;
              review.mutate(
                { code, id: declineFor.id, action: "decline", reviewNote: reason.trim() || undefined },
                { onSuccess: () => setDeclineFor(null) },
              );
            }}
          >
            Decline & delete file
          </Button>
        </Group>
      </Modal>

      <Modal opened={renameFor !== null} onClose={() => setRenameFor(null)} title={`Rename ${renameFor ? versionIdentifier(code, renameFor.versionNumber, renameFor.createdAt) : ""}`} centered>
        <TextInput
          label="File name"
          description="Shown in the portal and used for downloads. Keep the same extension."
          value={fileName}
          error={renameProblem}
          maxLength={120}
          onChange={(e) => setFileName(e.currentTarget.value)}
        />
        <Group justify="flex-end" mt="md">
          <Button variant="default" onClick={() => setRenameFor(null)}>Cancel</Button>
          <Button
            loading={rename.isPending}
            disabled={renameProblem !== null || fileName.trim() === renameFor?.fileName}
            onClick={() => {
              if (!renameFor) return;
              rename.mutate({ id: renameFor.id, fileName: fileName.trim() }, { onSuccess: () => setRenameFor(null) });
            }}
          >
            Save name
          </Button>
        </Group>
      </Modal>
    </>
  );
}
