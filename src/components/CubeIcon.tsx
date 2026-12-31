import { useState } from 'react';
import { normalizeItemId } from '../data/recipes';
import { useBlockIcon } from '../lib/iconStore';

interface CubePalette {
  top: string;
  left: string;
  right: string;
  edge?: string;
}

const PALETTE_RULES: Array<[RegExp, CubePalette]> = [
  [/redstone_torch/, { top: '#ff5a36', left: '#9e2c1c', right: '#6b1c12' }],
  [/redstone|comparator|repeater/, { top: '#e23b26', left: '#a92818', right: '#7b1d12' }],
  [/copper_bulb/, { top: '#f0b25c', left: '#c96f3a', right: '#8c4923' }],
  [/copper|waxed_/, { top: '#df8857', left: '#b9643a', right: '#8a4526' }],
  [/iron_block|iron_ingot|iron_trapdoor|iron_nugget|hopper|cauldron|minecart|rail|bucket|blast_furnace/, { top: '#e4e6eb', left: '#aeb4bf', right: '#7f8694' }],
  [/gold|powered_rail/, { top: '#f8d85c', left: '#cfa12c', right: '#9b7419' }],
  [/emerald/, { top: '#52e088', left: '#26a95b', right: '#19793f' }],
  [/diamond/, { top: '#79f0ec', left: '#34b8be', right: '#228389' }],
  [/slime/, { top: '#8ee06e', left: '#60b648', right: '#428730' }],
  [/honey/, { top: '#f8bd45', left: '#d49022', right: '#9e6412' }],
  [/chest|barrel|crafting_table/, { top: '#c48f4d', left: '#9a6830', right: '#6f481d' }],
  [/observer|dispenser|dropper|piston|furnace|stonecutter/, { top: '#a6a8ad', left: '#787b82', right: '#55585f' }],
  [/deepslate/, { top: '#6d7078', left: '#4b4e57', right: '#32353d' }],
  [/obsidian/, { top: '#3c2c57', left: '#25193a', right: '#170f26' }],
  [/quartz/, { top: '#f5f0e8', left: '#d9d0c1', right: '#b8ae9d' }],
  [/glowstone|lantern|torch|sea_lantern/, { top: '#ffe49e', left: '#d9ad54', right: '#a67d32' }],
  [/tinted_glass/, { top: '#6f5f7d', left: '#4c3e59', right: '#342a3d' }],
  [/glass/, { top: '#ccebf7', left: '#8dc2d6', right: '#629ab0' }],
  [/blue_ice|packed_ice|ice/, { top: '#b0d9ff', left: '#74a9e6', right: '#4b7ec2' }],
  [/sand|soul_sand/, { top: '#e4d4a1', left: '#c4b178', right: '#998755' }],
  [/oak|spruce|log|plank|stick|sign|trapdoor|fence|composter|bed|item_frame/, { top: '#c9a063', left: '#a17a43', right: '#75562c' }],
  [/cobblestone|stone|gravel|smooth_stone/, { top: '#9e9f9d', left: '#7a7b79', right: '#5a5b59' }],
  [/shulker/, { top: '#a97bc4', left: '#82579e', right: '#5d3975' }],
];

function hashColor(id: string): CubePalette {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) % 360;
  }
  const h = hash;
  return {
    top: `hsl(${h} 32% 62%)`,
    left: `hsl(${h} 28% 45%)`,
    right: `hsl(${h} 26% 32%)`,
  };
}

export function getCubePalette(itemId: string): CubePalette {
  const id = normalizeItemId(itemId);
  for (const [regex, pal] of PALETTE_RULES) {
    if (regex.test(id)) return pal;
  }
  return hashColor(id);
}

interface CubeIconProps {
  itemId: string;
  className?: string;
}

/** Renders an imported Minecraft PNG icon if available, otherwise falls back to a crisp isometric SVG block. */
export function CubeIcon({ itemId, className = 'w-10 h-10' }: CubeIconProps) {
  const iconUrl = useBlockIcon(itemId);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  if (iconUrl && failedUrl !== iconUrl) {
    return (
      <img
        src={iconUrl}
        alt=""
        aria-hidden="true"
        decoding="async"
        draggable={false}
        onError={() => setFailedUrl(iconUrl)}
        className={`shrink-0 select-none object-contain [image-rendering:pixelated] ${className}`}
      />
    );
  }

  const pal = getCubePalette(itemId);
  return (
    <svg
      viewBox="0 0 40 44"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {/* Top face */}
      <polygon points="20,3 36,12 20,21 4,12" fill={pal.top} />
      {/* Left face */}
      <polygon points="4,12 20,21 20,40 4,31" fill={pal.left} />
      {/* Right face */}
      <polygon points="36,12 20,21 20,40 36,31" fill={pal.right} />
      {/* Subtle crisp bevel highlight */}
      <polyline
        points="4,12 20,21 36,12"
        stroke="rgba(255,255,255,0.22)"
        strokeWidth="1"
        fill="none"
      />
      <line
        x1="20"
        y1="21"
        x2="20"
        y2="40"
        stroke="rgba(0,0,0,0.22)"
        strokeWidth="1"
      />
    </svg>
  );
}
