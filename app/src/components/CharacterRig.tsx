import { AnimatePresence, motion } from 'framer-motion';

export type RigVariant = 'protagonist' | 'senior' | 'mlops' | 'boss';
export type RigMood = 'IDLE' | 'PANIC' | 'HAPPY';
export type RigProp = 'laptop' | 'rtx4090' | 'terminal' | 'none';

interface CharacterRigProps {
  variant?: RigVariant;
  mood?: RigMood;
  prop?: RigProp;
  badge?: string;
  size?: 'sm' | 'md' | 'lg';
  /** 2 = full beggar (flies + ramen + sweat), 1 = mild (1 fly), 0 = upgraded/clean */
  beggarLevel?: 0 | 1 | 2;
  speechBubble?: string | null;
  onTapCharacter?: (e: React.MouseEvent<HTMLDivElement>) => void;
  className?: string;
}

const VARIANT_PALETTE: Record<
  RigVariant,
  { accent: string; body: string; glow: string; label: string }
> = {
  protagonist: {
    accent: '#00F0FF',
    body: '#1E2D52',
    glow: 'rgba(0, 240, 255, 0.35)',
    label: 'AI 취준생',
  },
  senior: {
    accent: '#FFB800',
    body: '#2C2618',
    glow: 'rgba(255, 184, 0, 0.35)',
    label: 'SENIOR',
  },
  mlops: {
    accent: '#00E676',
    body: '#152E24',
    glow: 'rgba(0, 230, 118, 0.35)',
    label: 'MLOPS',
  },
  boss: {
    accent: '#FF2E54',
    body: '#331422',
    glow: 'rgba(255, 46, 84, 0.4)',
    label: 'BOSS CTO',
  },
};

const SIZE_MAP = {
  sm: { width: 82, height: 96 },
  md: { width: 112, height: 128 },
  lg: { width: 142, height: 156 },
};

/**
 * Modular articulated SVG Mannequin/Skeleton Rig.
 * Supports Beggar-mode buzzing flies, sweat drops, cup ramen, RGB GPU glow, and speech bubbles.
 */
export function CharacterRig({
  variant = 'protagonist',
  mood = 'IDLE',
  prop = 'laptop',
  badge,
  size = 'md',
  beggarLevel = 0,
  speechBubble = null,
  onTapCharacter,
  className = '',
}: CharacterRigProps) {
  const basePalette = VARIANT_PALETTE[variant];
  // Beggar mode gives protagonist a faded, exhausted colorway until upgraded!
  const isBeggar = variant === 'protagonist' && beggarLevel === 2;
  const palette = isBeggar
    ? {
        accent: '#94A3B8',
        body: '#1E2430',
        glow: 'rgba(148, 163, 184, 0.28)',
        label: '취준생(무직)',
      }
    : basePalette;

  const dims = SIZE_MAP[size];
  const displayBadge = badge ?? palette.label;

  const torsoAnim =
    mood === 'PANIC'
      ? { x: [-2.5, 2.5, -2.5, 2.5, 0], y: [0, -1, 0] }
      : mood === 'HAPPY'
        ? { y: [0, -9, 0] }
        : isBeggar
          ? { y: [2, 4, 2] } // hunched tired breathing
          : { y: [0, -2.5, 0] };

  const torsoTransition =
    mood === 'PANIC'
      ? { duration: 0.22, repeat: Infinity }
      : mood === 'HAPPY'
        ? { duration: 0.42, repeat: Infinity, ease: 'easeInOut' as const }
        : { duration: isBeggar ? 2.4 : 1.7, repeat: Infinity, ease: 'easeInOut' as const };

  const leftArmAnim =
    mood === 'PANIC'
      ? { rotate: [-58, -78, -58] }
      : mood === 'HAPPY'
        ? { rotate: [-68, -46, -68] }
        : { rotate: [4, -10, 4] };

  const rightArmAnim =
    mood === 'PANIC'
      ? { rotate: [58, 78, 58] }
      : mood === 'HAPPY'
        ? { rotate: [68, 46, 68] }
        : { rotate: [-10, 4, -10] };

  const armDuration = mood === 'PANIC' ? 0.19 : mood === 'HAPPY' ? 0.38 : isBeggar ? 0.72 : 0.4;

  return (
    <div
      onClick={onTapCharacter}
      className={`relative inline-flex flex-col items-center select-none ${
        onTapCharacter ? 'cursor-pointer' : ''
      } ${className}`}
    >
      {/* Interactive Speech Bubble */}
      <AnimatePresence>
        {speechBubble && (
          <motion.div
            key={speechBubble}
            initial={{ opacity: 0, y: 6, scale: 0.88 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.9 }}
            transition={{ duration: 0.2 }}
            className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 z-30 whitespace-nowrap px-2.5 py-1 rounded-xl bg-[#0B1020]/95 border border-slate-600/80 text-[10px] font-mono text-slate-100 shadow-lg"
          >
            {speechBubble}
          </motion.div>
        )}
      </AnimatePresence>

      <svg
        width={dims.width}
        height={dims.height}
        viewBox="0 0 120 136"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="overflow-visible"
      >
        {/* Floor / Desk Shadow */}
        <ellipse cx="60" cy="126" rx="46" ry="7" fill="rgba(0,0,0,0.48)" />

        {/* Buzzing Flies for Beggar Mode (Lv.1~2) */}
        {beggarLevel >= 1 && (
          <g>
            {/* Fly 1 */}
            <motion.g
              animate={{
                x: [0, 14, 6, -12, 0],
                y: [0, -10, -4, -14, 0],
              }}
              transition={{ duration: 2.3, repeat: Infinity, ease: 'easeInOut' }}
            >
              <circle cx="24" cy="24" r="2.2" fill="#CBD5E1" />
              <ellipse cx="22.5" cy="22" rx="2.5" ry="1.1" fill="#E2E8F0" opacity="0.65" />
              <ellipse cx="25.5" cy="22" rx="2.5" ry="1.1" fill="#E2E8F0" opacity="0.65" />
            </motion.g>

            {beggarLevel === 2 && (
              <>
                {/* Fly 2 */}
                <motion.g
                  animate={{
                    x: [0, -15, -5, 13, 0],
                    y: [0, -8, -16, -5, 0],
                  }}
                  transition={{ duration: 1.9, repeat: Infinity, ease: 'easeInOut', delay: 0.4 }}
                >
                  <circle cx="96" cy="28" r="2.1" fill="#CBD5E1" />
                  <ellipse cx="94.5" cy="26" rx="2.4" ry="1" fill="#E2E8F0" opacity="0.65" />
                  <ellipse cx="97.5" cy="26" rx="2.4" ry="1" fill="#E2E8F0" opacity="0.65" />
                </motion.g>

                {/* Fly 3 (circling head) */}
                <motion.g
                  animate={{
                    x: [0, 18, 0, -18, 0],
                    y: [0, -6, -12, -6, 0],
                  }}
                  transition={{ duration: 2.7, repeat: Infinity, ease: 'linear' }}
                >
                  <circle cx="60" cy="10" r="1.8" fill="#94A3B8" />
                </motion.g>
              </>
            )}
          </g>
        )}

        {/* Articulated Body Group */}
        <motion.g animate={torsoAnim} transition={torsoTransition}>
          {/* Head */}
          <g>
            <circle
              cx="60"
              cy="32"
              r="16"
              fill={palette.body}
              stroke={palette.accent}
              strokeWidth="2.5"
            />

            {/* Beggar messy hair / dark circles under eyes */}
            {isBeggar && (
              <>
                <path
                  d="M49 18 L52 12 L56 17 L61 11 L65 17 L71 13 L70 19"
                  stroke="#64748B"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {/* Sweat drop */}
                <motion.path
                  d="M79 25 Q82 29 79 32 Q76 29 79 25 Z"
                  fill="#38BDF8"
                  animate={{ y: [0, 5, 0], opacity: [0.2, 1, 0.2] }}
                  transition={{ duration: 1.6, repeat: Infinity }}
                />
              </>
            )}

            {/* Visor / Eyes */}
            {mood === 'PANIC' ? (
              <>
                <path d="M51 29 L56 34 M56 29 L51 34" stroke="#FF2E54" strokeWidth="2.2" strokeLinecap="round" />
                <path d="M64 29 L69 34 M69 29 L64 34" stroke="#FF2E54" strokeWidth="2.2" strokeLinecap="round" />
                <circle cx="60" cy="39" r="3" fill="#FF2E54" />
              </>
            ) : mood === 'HAPPY' ? (
              <>
                <path d="M50 32 Q53.5 27 57 32" stroke={palette.accent} strokeWidth="2.4" strokeLinecap="round" />
                <path d="M63 32 Q66.5 27 70 32" stroke={palette.accent} strokeWidth="2.4" strokeLinecap="round" />
                <path d="M54 38 Q60 43 66 38" stroke={palette.accent} strokeWidth="2" strokeLinecap="round" />
              </>
            ) : isBeggar ? (
              <>
                {/* Tired half-closed eyes + dark circles */}
                <line x1="50" y1="31" x2="57" y2="32" stroke="#CBD5E1" strokeWidth="2" strokeLinecap="round" />
                <line x1="63" y1="32" x2="70" y2="31" stroke="#CBD5E1" strokeWidth="2" strokeLinecap="round" />
                <path d="M51 34 Q53.5 35.5 56 34" stroke="#64748B" strokeWidth="1.2" />
                <path d="M64 34 Q66.5 35.5 69 34" stroke="#64748B" strokeWidth="1.2" />
                <line x1="56" y1="39" x2="64" y2="39" stroke="#94A3B8" strokeWidth="1.6" strokeLinecap="round" />
              </>
            ) : (
              <>
                <rect
                  x="49"
                  y="28"
                  width="22"
                  height="7"
                  rx="3.5"
                  fill="#0B1020"
                  stroke={palette.accent}
                  strokeWidth="1.5"
                />
                <circle cx="55" cy="31.5" r="2" fill={palette.accent} />
                <circle cx="65" cy="31.5" r="2" fill={palette.accent} />
              </>
            )}

            {/* Boss Crown / MLOps Headset */}
            {variant === 'boss' && (
              <path
                d="M48 18 L53 11 L60 16 L67 11 L72 18 Z"
                fill="#FF2E54"
                stroke="#FFB800"
                strokeWidth="1.2"
              />
            )}
            {variant === 'mlops' && (
              <path
                d="M44 30 C44 18 76 18 76 30"
                stroke="#00E676"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            )}
          </g>

          {/* Neck Joint */}
          <line x1="60" y1="48" x2="60" y2="54" stroke={palette.accent} strokeWidth="3" />

          {/* Torso */}
          <rect
            x="44"
            y="54"
            width="32"
            height="36"
            rx="10"
            fill={palette.body}
            stroke={palette.accent}
            strokeWidth="2.2"
          />
          {/* Patch stitch on beggar hoodie vs glowing core */}
          {isBeggar ? (
            <path d="M53 66 L59 66 M56 63 L56 69" stroke="#64748B" strokeWidth="1.5" strokeLinecap="round" />
          ) : (
            <circle cx="60" cy="70" r="4" fill={palette.accent} opacity="0.85" />
          )}

          {/* Left Arm */}
          <motion.g
            style={{ originX: '44px', originY: '60px' }}
            animate={leftArmAnim}
            transition={{ duration: armDuration, repeat: Infinity, ease: 'easeInOut' }}
          >
            <line
              x1="44"
              y1="60"
              x2="28"
              y2="84"
              stroke={palette.accent}
              strokeWidth="4.5"
              strokeLinecap="round"
            />
            <circle cx="44" cy="60" r="3" fill="#0B1020" stroke={palette.accent} strokeWidth="1.8" />
            <circle cx="28" cy="84" r="3.5" fill={palette.accent} />
          </motion.g>

          {/* Right Arm */}
          <motion.g
            style={{ originX: '76px', originY: '60px' }}
            animate={rightArmAnim}
            transition={{ duration: armDuration, repeat: Infinity, ease: 'easeInOut' }}
          >
            <line
              x1="76"
              y1="60"
              x2="92"
              y2="84"
              stroke={palette.accent}
              strokeWidth="4.5"
              strokeLinecap="round"
            />
            <circle cx="76" cy="60" r="3" fill="#0B1020" stroke={palette.accent} strokeWidth="1.8" />
            <circle cx="92" cy="84" r="3.5" fill={palette.accent} />
          </motion.g>

          {mood === 'PANIC' && (
            <text x="82" y="22" fill="#FF2E54" fontSize="14" fontWeight="bold">
              !
            </text>
          )}
          {mood === 'HAPPY' && (
            <text x="82" y="22" fill="#FFB800" fontSize="14" fontWeight="bold">
              ★
            </text>
          )}
        </motion.g>

        {/* Swappable Desk & Gear Prop */}
        {prop !== 'none' && (
          <g>
            {/* Desk Surface */}
            <rect
              x="12"
              y="92"
              width="96"
              height="9"
              rx="4"
              fill={isBeggar ? '#1F1B18' : '#17223F'}
              stroke={isBeggar ? '#475569' : '#334155'}
              strokeWidth="1.5"
            />
            <rect x="20" y="101" width="5" height="22" rx="2" fill="#1E293B" />
            <rect x="95" y="101" width="5" height="22" rx="2" fill="#1E293B" />

            {/* Cup Ramen on desk in Beggar mode */}
            {isBeggar && (
              <g>
                <path d="M18 82 L28 82 L26.5 92 L19.5 92 Z" fill="#EF4444" stroke="#FCA5A5" strokeWidth="1" />
                <line x1="17" y1="84" x2="29" y2="84" stroke="#FDE047" strokeWidth="1.4" />
                <motion.path
                  d="M21 79 Q23 76 21 73 M25 79 Q27 76 25 73"
                  stroke="#94A3B8"
                  strokeWidth="1"
                  animate={{ opacity: [0.2, 0.8, 0.2], y: [0, -2, 0] }}
                  transition={{ duration: 1.8, repeat: Infinity }}
                />
              </g>
            )}

            {prop === 'laptop' && (
              <g>
                <rect
                  x="43"
                  y="76"
                  width="34"
                  height="16"
                  rx="2.5"
                  fill="#0B1020"
                  stroke={palette.accent}
                  strokeWidth="1.8"
                />
                <line x1="48" y1="82" x2="66" y2="82" stroke={palette.accent} strokeWidth="1.5" opacity="0.8" />
                <line x1="48" y1="86" x2="60" y2="86" stroke="#94A3B8" strokeWidth="1.3" opacity="0.7" />
              </g>
            )}

            {prop === 'rtx4090' && (
              <g>
                {/* Wide Dual Monitor with glowing code */}
                <rect
                  x="28"
                  y="69"
                  width="48"
                  height="23"
                  rx="3"
                  fill="#070B16"
                  stroke="#00F0FF"
                  strokeWidth="2"
                />
                <line x1="34" y1="76" x2="68" y2="76" stroke="#00F0FF" strokeWidth="1.6" />
                <line x1="34" y1="81" x2="58" y2="81" stroke="#00E676" strokeWidth="1.6" />
                <line x1="34" y1="86" x2="64" y2="86" stroke="#FFB800" strokeWidth="1.4" />
                {/* RTX 4090 RGB Tower with pulsing fans */}
                <rect
                  x="81"
                  y="66"
                  width="20"
                  height="26"
                  rx="3"
                  fill="#0F172A"
                  stroke="#00E676"
                  strokeWidth="2"
                />
                <motion.circle
                  cx="91"
                  cy="74"
                  r="3.5"
                  stroke="#00F0FF"
                  strokeWidth="1.6"
                  animate={{ opacity: [0.5, 1, 0.5] }}
                  transition={{ duration: 0.9, repeat: Infinity }}
                />
                <motion.circle
                  cx="91"
                  cy="84"
                  r="3.5"
                  stroke="#FF2E54"
                  strokeWidth="1.6"
                  animate={{ opacity: [1, 0.4, 1] }}
                  transition={{ duration: 0.9, repeat: Infinity }}
                />
              </g>
            )}

            {prop === 'terminal' && (
              <g>
                <rect
                  x="38"
                  y="74"
                  width="44"
                  height="18"
                  rx="2.5"
                  fill="#070B16"
                  stroke={palette.accent}
                  strokeWidth="1.8"
                />
                <path d="M44 82 L48 85 L44 88" stroke={palette.accent} strokeWidth="1.6" strokeLinecap="round" />
                <line x1="51" y1="88" x2="64" y2="88" stroke={palette.accent} strokeWidth="1.6" />
              </g>
            )}
          </g>
        )}
      </svg>

      {displayBadge && (
        <span
          className="mt-0.5 px-2 py-0.5 rounded-full text-[9px] font-mono font-bold tracking-wider border"
          style={{
            color: palette.accent,
            borderColor: palette.glow,
            backgroundColor: 'rgba(11, 16, 32, 0.88)',
          }}
        >
          {displayBadge}
        </span>
      )}
    </div>
  );
}
