import type { ReactNode, SVGProps } from "react";

/** Ícones lineares no estilo SF Symbols, com os mesmos traços do design. */
type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Icon({ size = 18, children, ...props }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

export const IconGrid = (p: IconProps) => (
  <Icon {...p} strokeWidth={1.7}>
    <rect x="3.5" y="3.5" width="7" height="7" rx="2" />
    <rect x="13.5" y="3.5" width="7" height="7" rx="2" />
    <rect x="3.5" y="13.5" width="7" height="7" rx="2" />
    <rect x="13.5" y="13.5" width="7" height="7" rx="2" />
  </Icon>
);
export const IconList = (p: IconProps) => (
  <Icon {...p} strokeWidth={1.7}>
    <path d="M9 6h11M9 12h11M9 18h11" />
    <circle cx="4.5" cy="6" r="1" />
    <circle cx="4.5" cy="12" r="1" />
    <circle cx="4.5" cy="18" r="1" />
  </Icon>
);
export const IconTraces = (p: IconProps) => (
  <Icon {...p} strokeWidth={1.7}>
    <path d="M3.5 5h12M7.5 10h9M10.5 15h7M10.5 20h10" />
  </Icon>
);
export const IconMap = (p: IconProps) => (
  <Icon {...p} strokeWidth={1.7}>
    <circle cx="5.5" cy="12" r="2.5" />
    <circle cx="18.5" cy="5.5" r="2.5" />
    <circle cx="18.5" cy="18.5" r="2.5" />
    <path d="M8 12h3.5M11.5 12 16 6.8M11.5 12l4.5 5.2" />
  </Icon>
);
export const IconBars = (p: IconProps) => (
  <Icon {...p} strokeWidth={1.7}>
    <rect x="4" y="12" width="4" height="8" rx="1.2" />
    <rect x="10" y="7" width="4" height="13" rx="1.2" />
    <rect x="16" y="3.5" width="4" height="16.5" rx="1.2" />
  </Icon>
);
export const IconGear = (p: IconProps) => (
  <Icon {...p} strokeWidth={1.7}>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" />
    <circle cx="12" cy="12" r="6.2" />
  </Icon>
);
export const IconUpDown = (p: IconProps) => (
  <Icon {...p} strokeWidth={2}>
    <path d="m7 9 5-5 5 5M7 15l5 5 5-5" />
  </Icon>
);
export const IconCheck = (p: IconProps) => (
  <Icon {...p} strokeWidth={2.4}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Icon>
);
export const IconPlus = (p: IconProps) => (
  <Icon {...p} strokeWidth={2.2}>
    <path d="M12 5v14M5 12h14" />
  </Icon>
);
export const IconChevronRight = (p: IconProps) => (
  <Icon {...p} strokeWidth={2}>
    <path d="m9 5 7 7-7 7" />
  </Icon>
);
export const IconChevronLeft = (p: IconProps) => (
  <Icon {...p} strokeWidth={2.2}>
    <path d="m15 5-7 7 7 7" />
  </Icon>
);
export const IconSearch = (p: IconProps) => (
  <Icon {...p} strokeWidth={2}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m20 20-4.2-4.2" />
  </Icon>
);
export const IconClose = (p: IconProps) => (
  <Icon {...p} strokeWidth={2}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Icon>
);
export const IconCopy = (p: IconProps) => (
  <Icon {...p} strokeWidth={2}>
    <rect x="8" y="8" width="12" height="12" rx="3" />
    <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
  </Icon>
);
export const IconLink = (p: IconProps) => (
  <Icon {...p} strokeWidth={2}>
    <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
    <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
  </Icon>
);
export const IconWarning = (p: IconProps) => (
  <Icon {...p} strokeWidth={2}>
    <path d="M12 3 2.5 20h19L12 3z" />
    <path d="M12 10v4M12 17.5h.01" />
  </Icon>
);
export const IconAlertCircle = (p: IconProps) => (
  <Icon {...p} strokeWidth={2}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7.5v5.5M12 16.5h.01" />
  </Icon>
);
export const IconEye = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 12c0-1.5 3.5-7 9-7s9 5.5 9 7-3.5 7-9 7-9-5.5-9-7z" />
    <circle cx="12" cy="12" r="3" />
  </Icon>
);
export const IconEyeOff = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 3l18 18" />
    <path d="M10.6 5.1A10 10 0 0 1 12 5c5.5 0 9 5.5 9 7 0 .7-.8 2.2-2.2 3.6" />
    <path d="M6.4 6.5C4.3 8 3 10.9 3 12c0 1.5 3.5 7 9 7 1.8 0 3.3-.6 4.6-1.4" />
    <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
  </Icon>
);
export const IconKey = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="8" cy="15" r="4" />
    <path d="m10.8 12.2 8.7-8.7M16.5 6.5 19 9M14 9l2 2" />
  </Icon>
);
export const IconArrowRight = (p: IconProps) => (
  <Icon {...p} strokeWidth={2}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </Icon>
);
export const IconCaret = (p: IconProps) => (
  <svg
    width={p.size ?? 10}
    height={p.size ?? 10}
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
  >
    <path d="M5 8h14l-7 9z" />
  </svg>
);
export const IconSun = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
  </Icon>
);
export const IconMoon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />
  </Icon>
);
export const IconSearchMinus = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m20 20-4.2-4.2M8.5 11h5" />
  </Icon>
);
