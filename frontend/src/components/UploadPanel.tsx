import { useEffect, useRef, useState } from "react";
import { Alert, Box, Button, Group, Progress, Stack, Text, Textarea } from "@mantine/core";
import { Dropzone } from "@mantine/dropzone";
import { notifications } from "@mantine/notifications";
import { useMutation } from "@tanstack/react-query";
import { isCancel } from "axios";
import { errorMessage, uploadVersion, type StoreDetail } from "../api/client";
import { useRefreshStores } from "../api/mutations";
import { MAX_UPLOAD_MB, fileProblem, formatBytes } from "../utils/format";
import { Icon } from "./icons";
import { SectionTitle } from "./Page";

export function UploadPanel({ store }: { store: StoreDetail }) {
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const controller = useRef<AbortController | null>(null);
  const refresh = useRefreshStores();
  const waiting = store.versions.find((v) => v.status === "PENDING");

  const upload = useMutation({
    mutationFn: (picked: File) => {
      controller.current = new AbortController();
      setProgress(0);
      setProblem(null);
      return uploadVersion(store.code, picked, note, setProgress, controller.current.signal);
    },
    onSuccess: (version) => {
      notifications.show({ color: "green", title: `${version.label} uploaded`, message: "A game owner reviews it next." });
      setFile(null);
      setNote("");
      void refresh();
    },
    onError: (error) => { if (!isCancel(error)) setProblem(errorMessage(error)); },
  });

  // Closing the tab would throw the upload away, so the browser asks first.
  useEffect(() => {
    if (!upload.isPending) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [upload.isPending]);

  function pick(picked: File | undefined) {
    if (!picked) return;
    const reason = fileProblem(picked);
    setProblem(reason);
    if (!reason) setFile(picked);
  }

  const percent = Math.round(progress * 100);

  return (
    <section aria-labelledby="upload-title">
      <SectionTitle icon="upload" id="upload-title">Upload a build</SectionTitle>
      {problem && <Alert color="red" mb="sm" title="This file wasn't uploaded" role="alert">{problem}</Alert>}

      {!file && (
        <Dropzone
          className="dropzone"
          multiple={false}
          validator={(candidate) => {
            const reason = candidate instanceof File ? fileProblem(candidate) : null;
            return reason ? { code: "unusable", message: reason } : null;
          }}
          onDrop={(files) => pick(files[0])}
          onReject={(rejections) => pick(rejections[0]?.file)}
          inputProps={{ "aria-label": "Choose a Roblox place file" }}
        >
          <Box px="md">
            <Icon name="upload" size={40} className="dropzone__icon" />
            <Text fw={700} fz="lg">Drop your .rbxl file here, or choose one</Text>
            <Text c="dimmed" size="sm">.rbxl or .rbxlx, up to {MAX_UPLOAD_MB} MB</Text>
          </Box>
        </Dropzone>
      )}

      {file && (
        <Stack gap="md" p="lg" bg="var(--panel)">
          <Group justify="space-between" wrap="nowrap">
            <Box miw={0}>
              <Text fw={700} className="break">{file.name}</Text>
              <Text size="sm" c="dimmed">{formatBytes(file.size)}</Text>
            </Box>
            {!upload.isPending && <Button variant="default" size="sm" leftSection={<Icon name="retry" />} onClick={() => setFile(null)}>Choose another</Button>}
          </Group>
          <Textarea
            label="What changed? (optional)"
            autosize
            minRows={2}
            maxLength={1000}
            value={note}
            disabled={upload.isPending}
            onChange={(event) => setNote(event.currentTarget.value)}
          />
          {waiting && !upload.isPending && (
            <Text size="sm">This replaces {waiting.label}, which hasn't been reviewed yet.</Text>
          )}
          {upload.isPending ? (
            <Box>
              <Group justify="space-between" mb={6}>
                <Text size="sm" className="num" aria-live="polite">{percent < 100 ? `Uploading, ${percent}%` : "Saving the file"}</Text>
                <Button variant="default" size="compact-sm" leftSection={<Icon name="cancel" size={15} />} onClick={() => controller.current?.abort()}>Cancel upload</Button>
              </Group>
              <Progress value={percent} animated={percent === 100} aria-label="Upload progress" />
            </Box>
          ) : (
            <Group justify="flex-end">
              <Button leftSection={<Icon name="upload" />} onClick={() => upload.mutate(file)}>Upload for review</Button>
            </Group>
          )}
        </Stack>
      )}
    </section>
  );
}
