import { motion } from 'framer-motion';

interface AmbientBackdropProps {
  primaryColor: string;
  secondaryColor: string;
  activeImageUrl?: string;
  pulseKey: number;
}

/**
 * GPU-friendly ambient aurora backdrop:
 * uses hardware-composited opacity & background-color transitions (zero per-frame JS gradient repaints).
 */
export function AmbientBackdrop({
  primaryColor,
  secondaryColor,
  activeImageUrl,
  pulseKey,
}: AmbientBackdropProps) {
  return (
    <div className="ambient-backdrop" aria-hidden="true">
      {/* Lightweight single-layer blurred artwork reflection (no overlapping dual-blur crossfade spikes) */}
      {activeImageUrl && (
        <div
          className="ambient-artwork-wash"
          style={{ backgroundImage: `url(${activeImageUrl})` }}
        />
      )}

      {/* GPU-accelerated primary & secondary glow orbs using pure CSS background-color transitions */}
      <div
        className="ambient-orb ambient-orb-primary"
        style={{ backgroundColor: primaryColor }}
      />
      <div
        className="ambient-orb ambient-orb-secondary"
        style={{ backgroundColor: secondaryColor }}
      />

      {/* Shuffle starburst ripple (pure transform + opacity) */}
      {pulseKey > 1 && (
        <motion.div
          key={pulseKey}
          className="ambient-shuffle-pulse"
          initial={{ opacity: 0.42, scale: 0.68 }}
          animate={{ opacity: 0, scale: 1.45 }}
          transition={{ duration: 0.78, ease: [0.16, 1, 0.3, 1] }}
          style={{ backgroundColor: primaryColor }}
        />
      )}

      {/* Deep cinema vignette */}
      <div className="ambient-vignette" />
    </div>
  );
}
