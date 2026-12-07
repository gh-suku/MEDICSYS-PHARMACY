import React from 'react';
import {
  Activity,
  Baby,
  Droplet,
  HeartHandshake,
  HeartPulse,
  Headset,
  Leaf,
  Lock,
  PackageCheck,
  Pill,
  RefreshCw,
  ShieldCheck,
  Smile,
  Sparkles,
  Tag,
  Truck,
} from 'lucide-react';

const ICON_MAP = {
  shield: ShieldCheck,
  truck: Truck,
  headset: Headset,
  heart: HeartPulse,
  care: HeartHandshake,
  tag: Tag,
  pill: Pill,
  package: PackageCheck,
  leaf: Leaf,
  baby: Baby,
  sparkles: Sparkles,
  activity: Activity,
  droplet: Droplet,
  smile: Smile,
  refresh: RefreshCw,
  lock: Lock,
};

/**
 * Shared Lucide icon lookup so sections never duplicate icon selection switches.
 */
export function IconGlyph({ name, size = 24, strokeWidth = 2 }) {
  const IconComponent = ICON_MAP[name] || ShieldCheck;
  return <IconComponent size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
}
