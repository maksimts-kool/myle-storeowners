import { useState } from "react";
import { Button, Group, Modal, Text, TextInput } from "@mantine/core";
import { versionDownloadUrl, type StoreDetail, type VersionDto } from "../api/client";
import { useRenameVersionFile } from "../api/mutations";
import { formatBytes, formatDateTime } from "../utils/format";
import { VERSION_STATUS } from "../utils/status";
import { ReviewActions } from "./ReviewActions";
import { Status } from "./Status";
import { Icon } from "./icons";

const ENDED: Partial<Record<VersionDto["status"], string>> = {
  DECLINED: "Declined",
  SUPERSEDED: "Replaced",
  REPLACED: "Replaced by a newer upload",
};

function RenameModal({ code, version, onClose }: { code: string; version: VersionDto; onClose: () => void }) {
  const dot = version.fileName.lastIndexOf(".");
  const extension = version.fileName.slice(dot);
  const [name, setName] = useState(version.fileName.slice(0, dot));
  const rename = useRenameVersionFile(code);
  return (
    <Modal opened onClose={onClose} title={`Rename the file of ${version.label}`}>
      <form onSubmit={(event) => {
        event.preventDefault();
        rename.mutate({ id: version.id, fileName: `${name.trim()}${extension}` }, { onSuccess: onClose });
      }}>
        <TextInput
          label="File name"
          description="Changes what downloads are called. The build stays the same."
          value={name}
          rightSection={<Text size="sm" c="dimmed">{extension}</Text>}
          rightSectionWidth={64}
          maxLength={110}
          onChange={(event) => setName(event.currentTarget.value)}
          data-autofocus
        />
        <Group justify="flex-end" mt="lg">
          <Button variant="default" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={rename.isPending} disabled={!name.trim()}>Rename</Button>
        </Group>
      </form>
    </Modal>
  );
}

export function VersionHistory({ store }: { store: StoreDetail }) {
  const [renaming, setRenaming] = useState<VersionDto | null>(null);
  if (store.versions.length === 0) {
    return <Text c="dimmed">{store.canManage ? "Nothing has been uploaded yet." : "You haven't uploaded anything yet."}</Text>;
  }
  return (
    <>
      <ul className="rows">
        {store.versions.map((version) => (
          <li key={version.id} className={`item${store.canManage ? " item--stacked" : ""}`}>
            <div>
              <Group gap="sm">
                <Text fw={800} fz="lg">{version.label}</Text>
                <Status {...VERSION_STATUS[version.status]} />
              </Group>
              <Text size="sm" className="break">{version.fileName}, {formatBytes(version.fileSize)}</Text>
              <Text size="sm" c="dimmed">
                Uploaded {formatDateTime(version.uploadedAt)}
                {store.canManage && version.uploadedByName ? ` by ${version.uploadedByName}` : ""}
              </Text>
              {version.publishedAt && <Text size="sm" c="dimmed">Published {formatDateTime(version.publishedAt)}</Text>}
              {version.endedAt && ENDED[version.status] && <Text size="sm" c="dimmed">{ENDED[version.status]} {formatDateTime(version.endedAt)}</Text>}
              {version.note && <p className="quote"><b>Owner's note:</b> {version.note}</p>}
              {version.reviewNote && <p className="quote"><b>Game owner's note:</b> {version.reviewNote}</p>}
            </div>
            <div className="item__actions">
              {store.canManage ? (
                <>
                  {version.hasFile && <Button size="sm" variant="subtle" c="var(--mantine-color-text)" leftSection={<Icon name="rename" />} onClick={() => setRenaming(version)}>Rename</Button>}
                  <ReviewActions code={store.code} version={version} liveLabel={store.liveLabel} />
                </>
              ) : <OwnerDownload code={store.code} version={version} allowed={store.can.downloadFiles} />}
            </div>
          </li>
        ))}
      </ul>
      <Text size="sm" c="dimmed" mt="sm">Replaced and declined versions are deleted after 12 months.</Text>
      {renaming && <RenameModal key={renaming.id} code={store.code} version={renaming} onClose={() => setRenaming(null)} />}
    </>
  );
}

function OwnerDownload({ code, version, allowed }: { code: string; version: VersionDto; allowed: boolean }) {
  return allowed && version.hasFile
    ? <Button size="sm" variant="default" leftSection={<Icon name="download" />} component="a" href={versionDownloadUrl(code, version.id)}>Download</Button>
    : null;
}
