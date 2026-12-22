import { useState } from "react";
import { Button, FileButton, Group, Select, Text } from "@mantine/core";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import { useQuery } from "@tanstack/react-query";
import { adminTemplateDownloadUrl, getStores, getTemplates, type TemplateDto } from "../api/client";
import { useDeleteTemplate, useUploadTemplate } from "../api/mutations";
import { LoadError, Loading, PageHead, SectionTitle } from "../components/Page";
import { ACCEPTED_FILES, fileProblem, formatBytes, formatDay } from "../utils/format";
import { Icon } from "../components/icons";

function TemplateItem({ template }: { template: TemplateDto }) {
  const remove = useDeleteTemplate();
  const confirmDelete = () => modals.openConfirmModal({
    title: "Delete this template?",
    children: <Text size="sm" className="break">Owners can no longer download {template.fileName}.</Text>,
    labels: { confirm: "Delete", cancel: "Cancel" },
    confirmProps: { color: "red" },
    onConfirm: () => remove.mutate(template.id),
  });
  return (
    <li className="item">
      <div>
        <Text fw={700} className="break">{template.storeCode ? `${template.storeCode}: ` : ""}{template.fileName}</Text>
        <Text size="sm" c="dimmed">{formatBytes(template.fileSize)}, added {formatDay(template.createdAt)}</Text>
      </div>
      <div className="item__actions">
        <Button size="sm" variant="subtle" c="var(--tone-bad)" leftSection={<Icon name="delete" />} loading={remove.isPending} aria-label={`Delete ${template.fileName}`} onClick={confirmDelete}>Delete</Button>
        <Button size="sm" variant="default" leftSection={<Icon name="download" />} component="a" href={adminTemplateDownloadUrl(template.id)} aria-label={`Download ${template.fileName}`}>Download</Button>
      </div>
    </li>
  );
}

const EVERYONE = "*";

export function TemplatesPage() {
  const templates = useQuery({ queryKey: ["templates"], queryFn: getTemplates });
  const stores = useQuery({ queryKey: ["stores"], queryFn: getStores });
  const upload = useUploadTemplate();
  const [target, setTarget] = useState(EVERYONE);
  const shared = templates.data?.filter((t) => t.storeCode === null) ?? [];
  const own = templates.data?.filter((t) => t.storeCode !== null) ?? [];

  function pick(file: File | null) {
    if (!file) return;
    const problem = fileProblem(file);
    if (problem) notifications.show({ color: "red", title: "The template wasn't added", message: problem, autoClose: 8000 });
    else upload.mutate({ code: target === EVERYONE ? null : target, file });
  }

  return (
    <>
      <PageHead title="Templates" icon="file">
        Starting points for builds. A store with its own template shows only that one; every other store gets the shared ones.
      </PageHead>
      <Group align="flex-end" mb="2.5rem">
        <Select
          label="Template for"
          value={target}
          onChange={(value) => setTarget(value ?? EVERYONE)}
          allowDeselect={false}
          data={[{ value: EVERYONE, label: "Every store" }, ...(stores.data ?? []).map((s) => ({ value: s.code, label: `Only ${s.code}` }))]}
        />
        <FileButton onChange={pick} accept={ACCEPTED_FILES.join(",")}>
          {(props) => <Button {...props} leftSection={<Icon name="add" />} loading={upload.isPending}>Add template</Button>}
        </FileButton>
      </Group>
      {templates.isPending && <Loading />}
      {templates.isError && !templates.data && <LoadError what="The templates" error={templates.error} retry={() => void templates.refetch()} />}
      {templates.data && (
        <>
          <SectionTitle icon="map">For every store</SectionTitle>
          {shared.length > 0
            ? <ul className="rows">{shared.map((t) => <TemplateItem key={t.id} template={t} />)}</ul>
            : <Text>There's no shared template. A new owner of a store without its own has nothing to start from.</Text>}
          {own.length > 0 && (
            <>
              <SectionTitle icon="store" mt="2.5rem">For one store</SectionTitle>
              <ul className="rows">{own.map((t) => <TemplateItem key={t.id} template={t} />)}</ul>
            </>
          )}
        </>
      )}
    </>
  );
}
