import { Avatar, Button, Container, Group, Menu, Text, UnstyledButton, useMantineColorScheme } from "@mantine/core";
import {
  IconBuildingStore, IconClipboardCheck, IconFileText, IconLogout, IconMap2, IconMessage2, IconMoon, IconSettings, IconSun, IconUsers,
} from "@tabler/icons-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { getReviewQueue, logout, type MeResponse } from "../api/client";
import { useDebugRole } from "../api/mutations";
import { Icon } from "./icons";

const ROLE = { game_owner: "Game owner", store_owner: "Store owner", member: "Member" };

export function Layout({ me, children }: { me: MeResponse; children: ReactNode }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  const stopPreview = useDebugRole();
  const isAdmin = me.role === "game_owner";
  const review = useQuery({ queryKey: ["review"], queryFn: getReviewQueue, enabled: isAdmin, refetchInterval: 60_000 });
  const waiting = review.data ? review.data.versions.length + review.data.names.length : 0;
  const name = me.user?.globalName || me.user?.username || "Account";
  const ownStores = isAdmin ? [] : me.storeCodes ?? [];

  async function handleLogout() {
    await logout();
    queryClient.clear();
    navigate("/", { replace: true });
    await queryClient.invalidateQueries({ queryKey: ["me"] });
  }

  return (
    <>
      <a className="skip-link" href="#content">Skip to content</a>
      <header className="topbar">
        <Container size="xl" className="topbar__inner">
          <Link to="/" className="brand"><Icon name="lift" size={26} /><span className="lettering">My Lifts Mall</span></Link>
          <nav className="nav" aria-label="Main">
            <NavLink to="/" end><IconMap2 size={20} aria-hidden />Map</NavLink>
            {ownStores.map((code) => (
              <NavLink key={code} to={`/stores/${code}`}>
                <IconBuildingStore size={20} aria-hidden />{ownStores.length === 1 ? "My store" : code}
              </NavLink>
            ))}
            {isAdmin && (
              <>
                <NavLink to="/admin/review">
                  <IconClipboardCheck size={20} aria-hidden />Review
                  {waiting > 0 && <span className="nav__count" aria-label={`${waiting} waiting`}>{waiting}</span>}
                </NavLink>
                <NavLink to="/admin/stores"><IconBuildingStore size={20} aria-hidden />Stores</NavLink>
                <NavLink to="/admin/people"><IconUsers size={20} aria-hidden />People</NavLink>
                <NavLink to="/admin/templates"><IconFileText size={20} aria-hidden />Templates</NavLink>
                <NavLink to="/admin/messages"><IconMessage2 size={20} aria-hidden />Messages</NavLink>
              </>
            )}
            {!isAdmin && <NavLink to="/settings"><IconSettings size={20} aria-hidden />Settings</NavLink>}
          </nav>
          <Menu position="bottom-end" width={220}>
            <Menu.Target>
              <UnstyledButton className="account" aria-label={`Account menu for ${name}`}>
                <Text visibleFrom="lg" size="sm" ta="right" lh={1.2}>
                  <Text span fw={700} inherit display="block">{name}</Text>
                  <Text span c="var(--sign-dim)" inherit>{ROLE[me.role ?? "member"]}</Text>
                </Text>
                <Avatar src={me.user?.avatarUrl} size={34} alt="" variant="filled" color="orange">{name.slice(0, 2).toUpperCase()}</Avatar>
              </UnstyledButton>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Label hiddenFrom="lg">{name}, {ROLE[me.role ?? "member"].toLowerCase()}</Menu.Label>
              <Menu.Item component={Link} to="/settings" leftSection={<IconSettings size={18} />}>Settings</Menu.Item>
              <Menu.Item
                leftSection={colorScheme === "dark" ? <IconSun size={18} /> : <IconMoon size={18} />}
                onClick={() => setColorScheme(colorScheme === "dark" ? "light" : "dark")}
              >
                {colorScheme === "dark" ? "Light mode" : "Dark mode"}
              </Menu.Item>
              <Menu.Item leftSection={<IconLogout size={18} />} onClick={() => void handleLogout()}>Log out</Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </Container>
        {me.debugMode && (
          <div className="preview-bar">
            <Container size="xl" py={6}>
              <Group justify="space-between" gap="xs">
                <Text size="sm" fw={600}>
                  You are previewing the portal as a {ROLE[me.debugMode.role].toLowerCase()}
                  {me.debugMode.storeCode ? ` of ${me.debugMode.storeCode}` : ""}.
                </Text>
                <Button size="compact-sm" color="dark" loading={stopPreview.isPending} onClick={() => stopPreview.mutate(null)}>
                  Stop preview
                </Button>
              </Group>
            </Container>
          </div>
        )}
      </header>
      <Container component="main" id="content" size="xl" className="main" tabIndex={-1}>{children}</Container>
    </>
  );
}
