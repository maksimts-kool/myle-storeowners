import {
  IconArrowBackUp, IconBrandDiscord, IconBuildingStore, IconCheck, IconClipboardCheck, IconClock, IconCloudUpload, IconCrown,
  IconDeviceFloppy, IconDeviceGamepad2, IconDoorEnter, IconDownload, IconEye, IconFileCheck, IconFileSearch, IconFileText, IconFileUpload,
  IconBellOff, IconElevator, IconFileX, IconFilterOff, IconHammer, IconHistory, IconKey, IconLock, IconMap2, IconMessage2, IconPalette, IconPencil, IconPlus,
  IconRefresh, IconRuler2, IconSend, IconSettings, IconShoppingBag, IconStack2, IconStairs, IconTag, IconTagOff, IconTrash,
  IconTruckDelivery, IconShieldCheck, IconUser, IconUserMinus, IconUsers, IconX, type TablerIcon,
} from "@tabler/icons-react";

/** One icon per meaning, everywhere in the portal. "In the game" is always the gamepad. */
export const ICONS = {
  add: IconPlus,
  appearance: IconPalette,
  approve: IconCheck,
  back: IconArrowBackUp,
  build: IconHammer,
  cancel: IconX,
  cargo: IconTruckDelivery,
  clearFilters: IconFilterOff,
  closed: IconLock,
  decline: IconX,
  delete: IconTrash,
  discord: IconBrandDiscord,
  download: IconDownload,
  entrance: IconDoorEnter,
  file: IconFileText,
  fileApproved: IconFileCheck,
  fileCheck: IconFileSearch,
  fileDeclined: IconFileX,
  fileReceived: IconFileUpload,
  floor: IconStack2,
  gameOwner: IconCrown,
  history: IconHistory,
  inGame: IconDeviceGamepad2,
  lift: IconElevator,
  map: IconMap2,
  message: IconMessage2,
  muted: IconBellOff,
  name: IconTag,
  nameDeclined: IconTagOff,
  people: IconUsers,
  permissions: IconShieldCheck,
  person: IconUser,
  preview: IconEye,
  rename: IconPencil,
  retry: IconRefresh,
  review: IconClipboardCheck,
  save: IconDeviceFloppy,
  send: IconSend,
  settings: IconSettings,
  shop: IconShoppingBag,
  size: IconRuler2,
  stairs: IconStairs,
  store: IconBuildingStore,
  storeLost: IconUserMinus,
  upload: IconCloudUpload,
  vacant: IconKey,
  waiting: IconClock,
} satisfies Record<string, TablerIcon>;

export type IconName = keyof typeof ICONS;

/** Always decorative: the words next to it carry the meaning. */
export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  const Glyph = ICONS[name];
  return <Glyph size={size} aria-hidden className={className} style={{ flex: "none" }} />;
}
