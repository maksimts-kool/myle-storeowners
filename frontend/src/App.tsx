import { useEffect } from "react";
import { Center, Loader } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { getMe } from "./api/client";
import { Layout } from "./components/Layout";
import { LoadError } from "./components/Page";
import { LandingPage } from "./pages/LandingPage";
import { MapPage } from "./pages/MapPage";
import { MessagesPage } from "./pages/MessagesPage";
import { PeoplePage } from "./pages/PeoplePage";
import { PermissionsPage } from "./pages/PermissionsPage";
import { ReviewPage } from "./pages/ReviewPage";
import { SettingsPage } from "./pages/SettingsPage";
import { StorePage } from "./pages/StorePage";
import { StoresAdminPage } from "./pages/StoresAdminPage";
import { TemplatesPage } from "./pages/TemplatesPage";

export function App() {
  const { data: me, isPending, error, refetch } = useQuery({ queryKey: ["me"], queryFn: getMe, staleTime: 60_000 });
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);

  if (isPending) return <Center h="100dvh"><Loader /></Center>;
  // Being unreachable is not the same as being logged out.
  if (!me) return <Center h="100dvh" p="md"><LoadError what="The portal" error={error} retry={() => void refetch()} /></Center>;
  if (!me.authenticated) return <LandingPage />;

  return (
    <Layout me={me}>
      <Routes>
        <Route path="/" element={<MapPage me={me} />} />
        <Route path="/stores/:code" element={<StorePage key={pathname} />} />
        <Route path="/settings" element={<SettingsPage me={me} />} />
        {me.role === "game_owner" && (
          <Route path="/admin">
            <Route index element={<Navigate to="review" replace />} />
            <Route path="review" element={<ReviewPage />} />
            <Route path="stores" element={<StoresAdminPage />} />
            <Route path="people" element={<PeoplePage me={me} />} />
            <Route path="people/permissions" element={<PermissionsPage />} />
            <Route path="templates" element={<TemplatesPage />} />
            <Route path="messages" element={<MessagesPage />} />
          </Route>
        )}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}
