import React from "react";
import type { CadToolDefinition } from "@/lib/cad/tools-catalog";

export function CadToolIcon({
  tool,
  className = "h-4 w-4 shrink-0",
}: {
  tool: CadToolDefinition["id"];
  className?: string;
}) {
  const common = {
    viewBox: "0 0 20 20",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className,
    "aria-hidden": true,
  };

  switch (tool) {
    case "select":
      return (
        <svg {...common}>
          <path d="M5 3.2L15.2 10.6L10.4 11.4L12.6 16.4L10.3 17.3L8.1 12.3L5 15.2V3.2Z" />
        </svg>
      );

    case "line":
      return (
        <svg {...common}>
          <line x1="4.2" y1="15.8" x2="15.8" y2="4.2" />
          <circle cx="4.2" cy="15.8" r="1.7" fill="currentColor" stroke="none" />
          <circle cx="15.8" cy="4.2" r="1.7" fill="currentColor" stroke="none" />
        </svg>
      );

    case "polyline":
      return (
        <svg {...common}>
          <polyline points="3,15.5 7.6,6.2 12.4,13.2 17,4.5" />
          <circle cx="3" cy="15.5" r="1.4" fill="currentColor" stroke="none" />
          <circle cx="7.6" cy="6.2" r="1.4" fill="currentColor" stroke="none" />
          <circle cx="12.4" cy="13.2" r="1.4" fill="currentColor" stroke="none" />
          <circle cx="17" cy="4.5" r="1.4" fill="currentColor" stroke="none" />
        </svg>
      );

    case "rect":
      return (
        <svg {...common}>
          <rect x="3.5" y="4.5" width="13" height="11" rx="0.8" />
          <circle cx="3.5" cy="4.5" r="1.4" fill="currentColor" stroke="none" />
          <circle cx="16.5" cy="15.5" r="1.4" fill="currentColor" stroke="none" />
        </svg>
      );

    case "circle":
      return (
        <svg {...common}>
          <circle cx="10" cy="10" r="6.5" />
          <line x1="8.4" y1="10" x2="11.6" y2="10" strokeWidth={1.4} />
          <line x1="10" y1="8.4" x2="10" y2="11.6" strokeWidth={1.4} />
        </svg>
      );

    case "arc":
      return (
        <svg {...common}>
          <path d="M4.2 15.2A7.5 7.5 0 0 1 15.8 5.4" />
          <circle cx="4.2" cy="15.2" r="1.4" fill="currentColor" stroke="none" />
          <circle cx="15.8" cy="5.4" r="1.4" fill="currentColor" stroke="none" />
          <circle cx="14.2" cy="14.5" r="1.2" fill="currentColor" stroke="none" />
        </svg>
      );

    case "polygon":
      return (
        <svg {...common}>
          <polygon points="10,3 16.2,6.6 16.2,13.4 10,17 3.8,13.4 3.8,6.6" />
        </svg>
      );

    case "gridAxis":
      return (
        <svg {...common}>
          <circle cx="6.2" cy="6.2" r="3.4" />
          <line x1="8.8" y1="8.8" x2="12.2" y2="12.2" />
          <line x1="13.7" y1="13.7" x2="14.3" y2="14.3" />
          <line x1="15.7" y1="15.7" x2="17.5" y2="17.5" />
        </svg>
      );

    case "move":
      return (
        <svg {...common}>
          <path d="M10 2.8V17.2M2.8 10H17.2" />
          <path d="M7.6 5.2L10 2.8L12.4 5.2M7.6 14.8L10 17.2L12.4 14.8M5.2 7.6L2.8 10L5.2 12.4M14.8 7.6L17.2 10L14.8 12.4" />
        </svg>
      );

    case "copy":
      return (
        <svg {...common}>
          <rect x="3.2" y="6.2" width="9.2" height="9.6" rx="1" />
          <path d="M7.6 6.2V4.2C7.6 3.6 8 3.2 8.6 3.2H15.8C16.4 3.2 16.8 3.6 16.8 4.2V12.8C16.8 13.4 16.4 13.8 15.8 13.8H12.4" />
        </svg>
      );

    case "offset":
      return (
        <svg {...common}>
          <line x1="4" y1="3.5" x2="4" y2="16.5" />
          <line x1="12.5" y1="3.5" x2="12.5" y2="16.5" strokeDasharray="2.4 2" />
          <path d="M6.5 10H10.5M9 8.2L10.8 10L9 11.8" strokeWidth={1.5} />
        </svg>
      );

    case "trim":
      return (
        <svg {...common}>
          <line x1="3.2" y1="10" x2="16.8" y2="10" />
          <line x1="10" y1="3.2" x2="10" y2="10" />
          <line
            x1="10"
            y1="12.4"
            x2="10"
            y2="16.8"
            strokeDasharray="1.8 2"
            opacity={0.55}
          />
          <line x1="7.5" y1="13.2" x2="12.5" y2="15.8" strokeWidth={1.4} />
        </svg>
      );

    case "extend":
      return (
        <svg {...common}>
          <line x1="15.8" y1="3.5" x2="15.8" y2="16.5" />
          <line x1="3.2" y1="10" x2="10.2" y2="10" />
          <line
            x1="10.8"
            y1="10"
            x2="15.4"
            y2="10"
            strokeDasharray="1.8 1.8"
          />
          <path d="M12.8 7.8L15.2 10L12.8 12.2" strokeWidth={1.5} />
        </svg>
      );

    case "fillet":
      return (
        <svg {...common}>
          <path d="M4 16V10A6 6 0 0 1 10 4H16" />
          <path
            d="M4 7V4H7"
            strokeDasharray="1.6 1.8"
            strokeWidth={1.3}
            opacity={0.55}
          />
        </svg>
      );

    case "chamfer":
      return (
        <svg {...common}>
          <path d="M4 16V9.5L9.5 4H16" />
          <path
            d="M4 7V4H7"
            strokeDasharray="1.6 1.8"
            strokeWidth={1.3}
            opacity={0.55}
          />
        </svg>
      );

    case "mirror":
      return (
        <svg {...common}>
          <line
            x1="10"
            y1="2.8"
            x2="10"
            y2="17.2"
            strokeDasharray="2 1.8"
            strokeWidth={1.4}
          />
          <polygon points="3.2,14.8 7.6,5.2 7.6,14.8" />
          <polygon points="16.8,14.8 12.4,5.2 12.4,14.8" opacity={0.65} />
        </svg>
      );

    case "array":
      return (
        <svg {...common}>
          <rect x="3.2" y="3.5" width="4.8" height="4.8" rx="0.7" />
          <rect x="12" y="3.5" width="4.8" height="4.8" rx="0.7" />
          <rect x="3.2" y="11.7" width="4.8" height="4.8" rx="0.7" />
          <rect x="12" y="11.7" width="4.8" height="4.8" rx="0.7" />
        </svg>
      );

    case "explode":
      return (
        <svg {...common}>
          <line x1="5.5" y1="4" x2="14.5" y2="4" />
          <line x1="16" y1="6" x2="16" y2="14" />
          <line x1="5.5" y1="16" x2="14.5" y2="16" />
          <line x1="4" y1="6" x2="4" y2="14" />
        </svg>
      );

    case "join":
      return (
        <svg {...common}>
          <line x1="2.8" y1="10" x2="8.2" y2="10" />
          <line x1="11.8" y1="10" x2="17.2" y2="10" />
          <circle cx="10" cy="10" r="2.1" />
        </svg>
      );

    case "envelope":
      return (
        <svg {...common}>
          <path d="M3 7.5H7.5V3M12.5 3V7.5H17M3 12.5H7.5V17M12.5 17V12.5H17" />
        </svg>
      );

    case "dimension":
      return (
        <svg {...common}>
          <line x1="3.5" y1="5.5" x2="3.5" y2="15.5" strokeWidth={1.4} />
          <line x1="16.5" y1="5.5" x2="16.5" y2="15.5" strokeWidth={1.4} />
          <path d="M4 9.5H16M6.2 7.8L4 9.5L6.2 11.2M13.8 7.8L16 9.5L13.8 11.2" />
        </svg>
      );

    case "leader":
      return (
        <svg {...common}>
          <path d="M4 15.5L9.5 7.5H16.8" />
          <path d="M4 12.2V15.5H7.3" />
        </svg>
      );

    case "cloud":
      return (
        <svg {...common}>
          <path d="M5.5 14.8C3.7 14.8 2.6 13.4 3 11.8C2.2 10.4 3 8.5 4.7 8.2C5.2 6.2 7.5 5.3 9.3 6.3C10.9 5 13.5 5.5 14.3 7.4C16.2 7.6 17.4 9.5 16.6 11.2C17.4 12.9 16.1 14.8 14.2 14.8H5.5Z" />
        </svg>
      );

    case "hatch":
      return (
        <svg {...common}>
          <rect x="3.5" y="3.5" width="13" height="13" rx="0.8" />
          <line x1="3.8" y1="9.5" x2="9.5" y2="3.8" strokeWidth={1.35} />
          <line x1="4.2" y1="14.8" x2="14.8" y2="4.2" strokeWidth={1.35} />
          <line x1="9.5" y1="16.2" x2="16.2" y2="9.5" strokeWidth={1.35} />
        </svg>
      );

    case "text":
      return (
        <svg {...common}>
          <path d="M5.2 15.8L10 4.2L14.8 15.8" />
          <line x1="6.8" y1="12" x2="13.2" y2="12" />
        </svg>
      );

    case "measure":
      return (
        <svg {...common}>
          <rect
            x="2.8"
            y="6.8"
            width="14.4"
            height="6.4"
            rx="1"
            transform="rotate(-25 10 10)"
          />
          <line x1="6.6" y1="8.7" x2="7.6" y2="10.8" strokeWidth={1.4} />
          <line x1="9.7" y1="7.2" x2="11" y2="10" strokeWidth={1.4} />
          <line x1="12.8" y1="5.8" x2="13.8" y2="7.9" strokeWidth={1.4} />
        </svg>
      );
  }
}
