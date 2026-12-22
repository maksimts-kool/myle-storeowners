import { useEffect, type ReactNode } from "react";
import { Alert, Button, Center, Group, Loader, Text, Title, type TitleProps } from "@mantine/core";
import { errorMessage } from "../api/client";
import { Icon, type IconName } from "./icons";

/** A page heading, its one action, and the browser tab title. */
export function PageHead({ title, icon, children, action }: { title: string; icon: IconName; children?: ReactNode; action?: ReactNode }) {
  usePageTitle(title);
  return (
    <Group justify="space-between" align="flex-end" mb="xl" gap="md">
      <div>
        <Title order={1} fz={{ base: 28, sm: 34 }} lh={1.1} className="with-icon"><Icon name={icon} size={32} />{title}</Title>
        {children && <Text c="dimmed" mt={6} maw="65ch">{children}</Text>}
      </div>
      {action}
    </Group>
  );
}

/** A section heading with its icon. */
export function SectionTitle({ icon, children, ...rest }: { icon: IconName; children: ReactNode } & Omit<TitleProps, "order">) {
  return <Title order={2} fz="xl" mb="xs" {...rest} className="with-icon"><Icon name={icon} size={22} />{children}</Title>;
}

export function usePageTitle(title: string) {
  useEffect(() => { document.title = `${title} | My Lifts Mall`; }, [title]);
}

export const Loading = () => <Center py={80} role="status" aria-label="Loading"><Loader /></Center>;

export function LoadError({ what, error, retry }: { what: string; error: unknown; retry: () => void }) {
  return (
    <Alert color="red" title={`${what} didn't load`}>
      <Text size="sm" mb="sm">{errorMessage(error)}</Text>
      <Button size="xs" variant="default" leftSection={<Icon name="retry" size={15} />} onClick={retry}>Try again</Button>
    </Alert>
  );
}
