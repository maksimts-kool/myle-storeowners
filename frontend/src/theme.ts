import { createTheme, type CSSVariablesResolver, type MantineColorsTuple } from "@mantine/core";

/**
 * Colours come from the mall itself and keep the meaning they have there: the
 * in-game signs outline floors in orange, stores in blue and exits in green, on
 * navy. Pink is the ceiling's second colour, used only for "this one is yours".
 */
const orange: MantineColorsTuple = [
  "#fff1ea", "#ffdfd0", "#ffbb9b", "#ff9462", "#ff7433", "#ff6114", "#ff5500", "#c94200", "#a13500", "#752600",
];
const sky: MantineColorsTuple = [
  "#e4f8ff", "#c6eefc", "#8fdcf8", "#54caf5", "#26bbf2", "#10b3f0", "#04afec", "#0083b3", "#00678d", "#004b67",
];
const pink: MantineColorsTuple = [
  "#ffecf8", "#ffd3ee", "#ffa8de", "#ff83d3", "#ff66cc", "#fb4fc2", "#e23cab", "#b8268a", "#93196d", "#6b0f4f",
];
const amber: MantineColorsTuple = [
  "#fff6e6", "#fce8c8", "#f6d096", "#efb861", "#e8a53f", "#e29b40", "#c98228", "#935b12", "#754608", "#573302",
];

const red: MantineColorsTuple = [
  "#ffedef", "#fcd6db", "#f7aab4", "#f27b8b", "#e8566a", "#d9364f", "#c22f45", "#a3233a", "#841a2e", "#5f1020",
];
/** Mantine's own dark greys are neutral; these keep menus and inputs in the signs' navy. */
const dark: MantineColorsTuple = [
  "#eef1f2", "#c6d0d7", "#a3b2bd", "#5a7080", "#3a4f5e", "#263a48", "#1d2e3a", "#16232d", "#101a21", "#0b1319",
];

export const theme = createTheme({
  primaryColor: "orange",
  primaryShade: 6,
  colors: { orange, sky, pink, amber, red, dark },
  black: "#0b1f2e",
  autoContrast: true,
  // White on the signs' orange is too faint to read, so filled buttons get navy text.
  luminanceThreshold: 0.25,
  // Drawn from Highway Gothic, the lettering on the in-game signs.
  fontFamily: "'Overpass Variable', 'Segoe UI', system-ui, sans-serif",
  headings: { fontWeight: "800", fontFamily: "'Overpass Variable', 'Segoe UI', system-ui, sans-serif" },
  fontSizes: { xs: "0.8125rem", sm: "0.9rem", md: "1rem", lg: "1.125rem", xl: "1.375rem" },
  defaultRadius: 4,
  cursorType: "pointer",
  components: {
    Modal: { defaultProps: { centered: true, overlayProps: { backgroundOpacity: 0.6 } }, styles: { title: { fontWeight: 800, fontSize: "1.25rem" } } },
    Tooltip: { defaultProps: { withArrow: true, events: { hover: true, focus: true, touch: false } } },
    Loader: { defaultProps: { type: "dots" } },
  },
});

/** Text on tinted backgrounds, dark enough to read in light mode and light enough in dark. */
export const cssVariables: CSSVariablesResolver = () => ({
  variables: {},
  light: {
    "--mantine-color-body": "#ffffff",
    "--mantine-color-text": "#0b1f2e",
    "--mantine-color-dimmed": "#51626f",
    "--mantine-color-anchor": "#a13500",
    "--mantine-color-error": "#b3243b",
    "--mantine-color-placeholder": "#63737f",
    "--mantine-color-orange-light-color": "#a13500",
    "--mantine-color-orange-text": "#a13500",
    "--mantine-color-amber-light-color": "#754608",
  },
  dark: {
    "--mantine-color-body": "#16232d",
    "--mantine-color-text": "#eef1f2",
    "--mantine-color-dimmed": "#a3b2bd",
    "--mantine-color-anchor": "#ff9462",
    "--mantine-color-error": "#ff8a9b",
    "--mantine-color-orange-light-color": "#ffbb9b",
    "--mantine-color-orange-text": "#ff9462",
    "--mantine-color-amber-light-color": "#f6d096",
    "--mantine-color-default": "#1d2e3a",
    "--mantine-color-default-hover": "#263a48",
    "--mantine-color-default-border": "#3a4f5e",
    "--mantine-color-placeholder": "#8496a3",
  },
});
