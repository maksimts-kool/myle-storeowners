import { useState } from "react";
import { Box, Button, Center, Collapse, Group, Select, Text, TextInput } from "@mantine/core";
import { useDebouncedCallback, useDisclosure } from "@mantine/hooks";
import { IconChevronDown, IconSearch } from "@tabler/icons-react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { getMessages, getStores, type LoggedMessage, type MessageFilters } from "../api/client";
import { useResendMessage } from "../api/mutations";
import { LoadError, Loading, PageHead } from "../components/Page";
import { Status } from "../components/Status";
import { formatDateTime } from "../utils/format";
import { MESSAGE_KIND, MESSAGE_STATUS, failureReason, messageIcon, messageKind } from "../utils/status";
import { Icon } from "../components/icons";

function MessageItem({ message }: { message: LoggedMessage }) {
  const [open, { toggle }] = useDisclosure(false);
  const resend = useResendMessage();
  const problem = message.detail && message.status !== "sent" ? failureReason(message.detail) : null;
  const bodyId = `message-${message.id}`;
  return (
    <li className="item">
      <div>
        <Group gap="sm">
          <Status {...MESSAGE_STATUS[message.status]} />
          <Text size="sm" c="dimmed">{formatDateTime(message.createdAt)}</Text>
        </Group>
        <Text fw={700} fz="lg" className="break with-icon"><Icon name={messageIcon(message.kind)} size={20} />{message.title ?? messageKind(message.kind)}</Text>
        <Text size="sm" className="break">
          To {message.recipientName ?? "an unknown name"} <Text span c="dimmed" inherit className="num">({message.discordId})</Text>
        </Text>
        {problem && (
          <Text size="sm" mt={4}>
            {problem}
            {message.status === "waiting" ? " Trying again soon." : ""}
            {message.resentAt ? ` Sent again ${formatDateTime(message.resentAt)}.` : ""}
          </Text>
        )}
        <Collapse in={open} id={bodyId}>
          {message.message ? (
            <Box className="dm" mt="xs">
              <Text fw={700}>{message.title}</Text>
              <Text size="sm" style={{ whiteSpace: "pre-line" }}>{message.message}</Text>
              {message.fields.length > 0 && (
                <Text component="dl" size="sm">
                  {message.fields.map((field) => <div key={field.name}><dt>{field.name}</dt><dd>{field.value}</dd></div>)}
                </Text>
              )}
              {message.url && <Text size="sm" mt="sm" className="break">Links to {message.url}</Text>}
            </Box>
          ) : <Text size="sm" mt="xs">The text of messages from before December 2026 wasn't saved.</Text>}
        </Collapse>
      </div>
      <div className="item__actions">
        <Button
          size="sm"
          variant="subtle"
          aria-expanded={open}
          aria-controls={bodyId}
          rightSection={<IconChevronDown size={16} style={{ rotate: open ? "180deg" : undefined }} aria-hidden />}
          onClick={toggle}
        >
          {open ? "Hide message" : "Show message"}
        </Button>
        {message.canResend && (
          <Button size="sm" variant="default" leftSection={<Icon name="send" />} loading={resend.isPending} onClick={() => resend.mutate(message.id)}>Send again</Button>
        )}
      </div>
    </li>
  );
}

const FILTERS = ["search", "store", "kind", "status"] as const;

export function MessagesPage() {
  // Filters live in the address, so a filtered log can be reloaded or shared.
  const [params, setParams] = useSearchParams();
  const filters = Object.fromEntries(FILTERS.flatMap((key) => (params.get(key) ? [[key, params.get(key)!]] : []))) as MessageFilters;
  const [search, setSearch] = useState(filters.search ?? "");
  const filtered = Object.keys(filters).length > 0;
  const set = (key: (typeof FILTERS)[number], value: string | null) => setParams((current) => {
    const next = new URLSearchParams(current);
    if (value) next.set(key, value);
    else next.delete(key);
    return next;
  }, { replace: true });
  const applySearch = useDebouncedCallback((value: string) => set("search", value.trim() || null), 300);

  const stores = useQuery({ queryKey: ["stores"], queryFn: getStores });
  const log = useInfiniteQuery({
    queryKey: ["messages", filters],
    queryFn: ({ pageParam }) => getMessages(filters, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    refetchInterval: 30_000,
  });
  const messages = log.data?.pages.flatMap((page) => page.notifications) ?? [];

  return (
    <>
      <PageHead title="Messages" icon="message">Every Discord message the portal sent, who it went to, and whether it arrived. Kept for 12 months.</PageHead>
      <Group align="flex-end" mb="lg" gap="sm">
        <TextInput
          type="search"
          label="Person"
          placeholder="Name or Discord ID"
          leftSection={<IconSearch size={16} aria-hidden />}
          value={search}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => { setSearch(event.currentTarget.value); applySearch(event.currentTarget.value); }}
        />
        <Select label="Store" placeholder="All" w={120} clearable value={filters.store ?? null} onChange={(v) => set("store", v)} data={(stores.data ?? []).map((s) => s.code)} />
        <Select label="About" placeholder="Everything" w={210} clearable value={filters.kind ?? null} onChange={(v) => set("kind", v)} data={Object.entries(MESSAGE_KIND).map(([value, label]) => ({ value, label }))} />
        <Select label="Result" placeholder="All" w={140} clearable value={filters.status ?? null} onChange={(v) => set("status", v)} data={Object.entries(MESSAGE_STATUS).map(([value, { label }]) => ({ value, label }))} />
        {filtered && <Button variant="subtle" leftSection={<Icon name="clearFilters" />} onClick={() => { setSearch(""); setParams({}, { replace: true }); }}>Clear filters</Button>}
      </Group>
      {log.isPending && <Loading />}
      {log.isError && !log.data && <LoadError what="The messages" error={log.error} retry={() => void log.refetch()} />}
      {log.data && messages.length === 0 && (
        <Text fz="lg">{filtered ? "No message matches these filters." : "No messages yet. They appear here as soon as the portal sends one."}</Text>
      )}
      {messages.length > 0 && <ul className="rows">{messages.map((m) => <MessageItem key={m.id} message={m} />)}</ul>}
      {log.hasNextPage && (
        <Center mt="lg"><Button variant="default" leftSection={<Icon name="history" />} loading={log.isFetchingNextPage} onClick={() => void log.fetchNextPage()}>Show older messages</Button></Center>
      )}
    </>
  );
}
