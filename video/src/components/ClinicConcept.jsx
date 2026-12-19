import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { BRAND_FACTS } from '../assets/brandAssets.js';
import { videoTheme } from '../theme/videoTheme.js';

/**
 * Architectural Conceptual Visualization — Medicsys Pharmacy & Clinic
 *
 * Minimalist white-and-emerald modern architectural storefront pavilion illustrating
 * the integrated Pharmacy + Clinic opening in Satanpur, Samastipur.
 * Clearly marked as a conceptual architectural visualization rather than a literal photo.
 */
export const ClinicConcept = ({ startFrame = 0, durationInFrames = 98 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enterSpring = spring({
    frame: Math.max(0, frame - startFrame),
    fps,
    config: videoTheme.motion.springs.crisp,
  });

  const cameraZoom = interpolate(frame, [0, durationInFrames], [0.96, 1.035], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: videoTheme.motion.cinematicEase,
  });

  const cameraPan = interpolate(frame, [0, durationInFrames], [18, -14], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: videoTheme.motion.cinematicEase,
  });

  const lightSweep = interpolate(frame, [8, durationInFrames - 8], [-220, 1280], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: videoTheme.motion.appleInOut,
  });

  const signGlow = interpolate(frame, [12, 30], [0.4, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: videoTheme.motion.appleOut,
  });

  const buildingY = interpolate(enterSpring, [0, 1], [34, 0]);
  const buildingOpacity = interpolate(frame, [0, 14], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <div
      style={{
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        opacity: buildingOpacity,
        transform: `translate3d(${cameraPan}px, ${buildingY}px, 0) scale(${cameraZoom})`,
        transformOrigin: 'center 65%',
        willChange: 'transform, opacity',
      }}
    >
      <svg
        viewBox="0 0 1240 500"
        fill="none"
        style={{
          width: 1180,
          maxWidth: '100%',
          height: 'auto',
          overflow: 'visible',
        }}
      >
        <defs>
          <linearGradient id="clinicFacade" x1="120" y1="60" x2="1120" y2="410" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={videoTheme.colors.background} />
            <stop offset="65%" stopColor={videoTheme.colors.backgroundSoft} />
            <stop offset="100%" stopColor={videoTheme.colors.lightMint} />
          </linearGradient>
          <linearGradient id="canopyTop" x1="100" y1="44" x2="1140" y2="96" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="50%" stopColor="#EEF7F0" />
            <stop offset="100%" stopColor="#DCECE0" />
          </linearGradient>
          <linearGradient id="fasciaGreen" x1="140" y1="90" x2="1100" y2="165" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={videoTheme.colors.darkGreen} />
            <stop offset="52%" stopColor={videoTheme.colors.emerald} />
            <stop offset="100%" stopColor={videoTheme.colors.darkGreen} />
          </linearGradient>
          <linearGradient id="glassBay" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F8FCFA" />
            <stop offset="55%" stopColor="#E7F6EB" />
            <stop offset="100%" stopColor="#D6EEDD" />
          </linearGradient>
          <linearGradient id="doorGlass" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#EBF8EF" />
            <stop offset="100%" stopColor="#CBEAD4" />
          </linearGradient>
          <linearGradient id="specularBeam" x1="0" y1="0" x2="1" y2="0.3">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
            <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
          <clipPath id="glassClipLeft">
            <rect x="166" y="196" width="356" height="202" rx="10" />
          </clipPath>
          <clipPath id="glassClipRight">
            <rect x="718" y="196" width="356" height="202" rx="10" />
          </clipPath>
          <filter id="pavilionShadow" x="40" y="20" width="1160" height="460" filterUnits="userSpaceOnUse">
            <feDropShadow dx="0" dy="26" stdDeviation="24" floodColor="#064B32" floodOpacity="0.13" />
          </filter>
        </defs>

        {/* Wide Architectural Horizon & Ambient Ground Shadow */}
        <line x1="20" y1="428" x2="1220" y2="428" stroke="#DCECE0" strokeWidth="2" />
        <ellipse cx="620" cy="436" rx="520" ry="24" fill="#075C35" fillOpacity="0.09" />

        {/* Architectural Pavilion Body */}
        <g filter="url(#pavilionShadow)">
          {/* Overhanging Cantilevered Roof Canopy */}
          <path
            d="M96 58C96 49.163 103.163 42 112 42H1128C1136.84 42 1144 49.163 1144 58V78H96V58Z"
            fill="url(#canopyTop)"
            stroke={videoTheme.colors.border}
            strokeWidth="1.5"
          />
          <rect x="118" y="78" width="1004" height="10" fill="#CEE5D4" />

          {/* Main Stone/Composite Architectural Facade */}
          <rect
            x="124"
            y="84"
            width="992"
            height="344"
            rx="4"
            fill="url(#clinicFacade)"
            stroke={videoTheme.colors.border}
            strokeWidth="2"
          />
          {/* Minimalist stone cladding joints */}
          <line x1="124" y1="184" x2="1116" y2="184" stroke="#E4F0E7" strokeWidth="1.5" />
          <line x1="538" y1="184" x2="538" y2="428" stroke="#E4F0E7" strokeWidth="1.5" />
          <line x1="702" y1="184" x2="702" y2="428" stroke="#E4F0E7" strokeWidth="1.5" />

          {/* Emerald Brand Fascia Band */}
          <rect
            x="150"
            y="102"
            width="940"
            height="68"
            rx="14"
            fill="url(#fasciaGreen)"
            opacity={signGlow}
          />

          {/* Illuminated Logo Emblem on Fascia */}
          <g transform="translate(178, 113)">
            <rect x="0" y="0" width="46" height="46" rx="11" fill={videoTheme.colors.background} />
            <path d="M18 8H28V18H38V28H28V38H18V28H8V18H18V8Z" fill={videoTheme.colors.emerald} />
            <path d="M16.5 28.5C16.5 21 22 15.5 29.5 15.5C29.5 23 24 28.5 16.5 28.5Z" fill={videoTheme.colors.background} />
            <circle cx="34.5" cy="11.5" r="3.8" fill={videoTheme.colors.tomatoRed} />
          </g>

          {/* Fascia Title */}
          <text
            x="244"
            y="145"
            fill={videoTheme.colors.background}
            fontFamily={videoTheme.typography.fontFamily}
            fontSize="26"
            fontWeight="800"
            letterSpacing="0.06em"
          >
            {BRAND_FACTS.clinicUpper}
          </text>

          {/* Right Fascia Location Badge */}
          <rect
            x="892"
            y="118"
            width="174"
            height="36"
            rx="18"
            fill="rgba(255,255,255,0.16)"
            stroke="rgba(255,255,255,0.28)"
            strokeWidth="1"
          />
          <circle cx="914" cy="136" r="5" fill={videoTheme.colors.tomatoRed} />
          <text
            x="928"
            y="141"
            fill={videoTheme.colors.background}
            fontFamily={videoTheme.typography.fontFamily}
            fontSize="13"
            fontWeight="700"
            letterSpacing="0.1em"
          >
            SATANPUR
          </text>

          {/* Left Glass Wing — PHARMACY */}
          <rect
            x="166"
            y="196"
            width="356"
            height="202"
            rx="10"
            fill="url(#glassBay)"
            stroke={videoTheme.colors.border}
            strokeWidth="2"
          />
          <g clipPath="url(#glassClipLeft)">
            <rect x="190" y="252" width="166" height="7" rx="3.5" fill="#FFFFFF" fillOpacity="0.94" />
            <rect x="200" y="232" width="22" height="20" rx="4" fill={videoTheme.colors.emerald} fillOpacity="0.34" />
            <rect x="228" y="228" width="18" height="24" rx="4" fill={videoTheme.colors.emerald} fillOpacity="0.22" />
            <rect x="252" y="234" width="26" height="18" rx="4" fill={videoTheme.colors.tomatoRed} fillOpacity="0.34" />
            <rect x="284" y="230" width="20" height="22" rx="4" fill={videoTheme.colors.emerald} fillOpacity="0.28" />

            <rect x="190" y="294" width="166" height="7" rx="3.5" fill="#FFFFFF" fillOpacity="0.94" />
            <rect x="202" y="274" width="28" height="20" rx="4" fill={videoTheme.colors.emerald} fillOpacity="0.25" />
            <rect x="236" y="270" width="20" height="24" rx="4" fill={videoTheme.colors.emerald} fillOpacity="0.38" />
            <rect x="262" y="276" width="24" height="18" rx="4" fill={videoTheme.colors.emerald} fillOpacity="0.22" />

            {/* Dispensing counter */}
            <rect x="190" y="336" width="308" height="62" rx="10" fill="#FFFFFF" />
            <rect x="210" y="352" width="110" height="8" rx="4" fill={videoTheme.colors.emerald} />
            <rect x="210" y="368" width="76" height="6" rx="3" fill={videoTheme.colors.softMint} />

            {/* Pharmacy cross medallion */}
            <circle cx="456" cy="276" r="32" fill="#FFFFFF" fillOpacity="0.94" />
            <path d="M450 258H462V270H474V282H462V294H450V282H438V270H450V258Z" fill={videoTheme.colors.emerald} />

            {/* Mullion lines */}
            <line x1="344" y1="196" x2="344" y2="398" stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="1.5" />
            <rect x={lightSweep} y="180" width="160" height="230" fill="url(#specularBeam)" />
          </g>

          {/* Left Glass Tag: PHARMACY */}
          <rect x="184" y="208" width="102" height="24" rx="12" fill={videoTheme.colors.emerald} />
          <text
            x="235"
            y="224"
            textAnchor="middle"
            fill={videoTheme.colors.background}
            fontFamily={videoTheme.typography.fontFamily}
            fontSize="11"
            fontWeight="700"
            letterSpacing="0.14em"
          >
            PHARMACY
          </text>

          {/* Central Double-Door Architectural Glass Entrance */}
          <rect
            x="552"
            y="214"
            width="136"
            height="214"
            rx="8"
            fill="url(#doorGlass)"
            stroke={videoTheme.colors.darkGreen}
            strokeOpacity="0.24"
            strokeWidth="2"
          />
          <line x1="620" y1="214" x2="620" y2="428" stroke={videoTheme.colors.background} strokeWidth="2.5" />
          {/* Door Handles */}
          <rect x="606" y="314" width="5" height="36" rx="2.5" fill={videoTheme.colors.darkGreen} />
          <rect x="629" y="314" width="5" height="36" rx="2.5" fill={videoTheme.colors.darkGreen} />
          {/* Entrance Awning Step */}
          <rect x="542" y="420" width="156" height="8" rx="4" fill={videoTheme.colors.emerald} fillOpacity="0.3" />

          {/* Right Glass Wing — CLINIC */}
          <rect
            x="718"
            y="196"
            width="356"
            height="202"
            rx="10"
            fill="url(#glassBay)"
            stroke={videoTheme.colors.border}
            strokeWidth="2"
          />
          <g clipPath="url(#glassClipRight)">
            {/* Consultation Desk */}
            <rect x="742" y="336" width="308" height="62" rx="10" fill="#FFFFFF" />
            <rect x="764" y="352" width="132" height="8" rx="4" fill={videoTheme.colors.darkGreen} />
            <rect x="764" y="368" width="94" height="6" rx="3" fill={videoTheme.colors.softMint} />

            {/* Minimalist Medical Pulse Monitor Display */}
            <rect x="836" y="232" width="210" height="80" rx="14" fill="#FFFFFF" fillOpacity="0.94" />
            <path
              d="M860 272H888L900 252L914 290L928 246L940 278L950 268H1024"
              stroke={videoTheme.colors.emerald}
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="1024" cy="268" r="5.5" fill={videoTheme.colors.tomatoRed} />

            {/* Mullion lines */}
            <line x1="896" y1="196" x2="896" y2="398" stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="1.5" />
            <rect x={lightSweep - 160} y="180" width="160" height="230" fill="url(#specularBeam)" />
          </g>

          {/* Right Glass Tag: CLINIC */}
          <rect x="736" y="208" width="88" height="24" rx="12" fill={videoTheme.colors.darkGreen} />
          <text
            x="780"
            y="224"
            textAnchor="middle"
            fill={videoTheme.colors.background}
            fontFamily={videoTheme.typography.fontFamily}
            fontSize="11"
            fontWeight="700"
            letterSpacing="0.14em"
          >
            CLINIC
          </text>

          {/* Architectural Botanical Planters */}
          <rect x="78" y="394" width="34" height="34" rx="8" fill={videoTheme.colors.softMint} />
          <circle cx="95" cy="382" r="16" fill={videoTheme.colors.emerald} fillOpacity="0.86" />
          <rect x="1128" y="394" width="34" height="34" rx="8" fill={videoTheme.colors.softMint} />
          <circle cx="1145" cy="382" r="16" fill={videoTheme.colors.emerald} fillOpacity="0.86" />
        </g>

        {/* Transparent Conceptual Label */}
        <text
          x="620"
          y="468"
          textAnchor="middle"
          fill={videoTheme.colors.mutedSlate}
          fillOpacity="0.68"
          fontFamily={videoTheme.typography.fontFamily}
          fontSize="12"
          fontWeight="600"
          letterSpacing="0.18em"
        >
          ARCHITECTURAL CONCEPT VISUALIZATION
        </text>
      </svg>
    </div>
  );
};
