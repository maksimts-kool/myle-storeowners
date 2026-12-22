import { Alert, Button, Stack, Text, Title } from "@mantine/core";
import { IconBrandDiscord } from "@tabler/icons-react";
import { useSearchParams } from "react-router-dom";
import { loginUrl } from "../api/client";
import { usePageTitle } from "../components/Page";

const AUTH_ERRORS: Record<string, string> = {
  invalid_state: "The login took too long. Try again.",
  login_failed: "Discord didn't confirm the login. Try again.",
  access_denied: "You cancelled the login on Discord.",
  not_verified: "This Discord account isn't verified. Get the Verified role through Bloxlink in the Discord server, then try again.",
  bot_unavailable: "We can't check who is verified right now, because our Discord bot isn't answering. Your account is fine. Try again in a few minutes.",
};

export function LandingPage() {
  usePageTitle("Log in");
  const [params] = useSearchParams();
  const error = params.get("auth_error");
  return (
    <main className="landing">
      <Stack gap="xl" maw={460} w="100%">
        <Title order={1} className="lettering" fz={{ base: 44, xs: 64 }}>My Lifts Mall</Title>
        <Text fz="lg" lh={1.5}>
          See who runs which store. If one is yours, upload your builds here and follow them into the game.
        </Text>
        {error && <Alert color="red" variant="filled" title="You're not logged in" role="alert">{AUTH_ERRORS[error] ?? AUTH_ERRORS.login_failed}</Alert>}
        <div>
          <Button component="a" href={loginUrl} size="lg" leftSection={<IconBrandDiscord size={22} aria-hidden />}>Log in with Discord</Button>
          <Text size="sm" c="var(--sign-dim)" mt="sm">For verified members of the My Lifts Discord server.</Text>
        </div>
      </Stack>
    </main>
  );
}
