import React from "react";

interface SprigProps {
  className?: string;
  blurred?: boolean;
  midribOpacity?: number;
}

/**
 * Hand-drawn-style "two leaves and a bud" tea sprig:
 * one pointed apical bud + two serrated lanceolate leaves with midribs.
 */
export function TeaSprig({ className, blurred = false, midribOpacity = 0.25 }: SprigProps) {
  const veinOpacity = Math.max(0.2, midribOpacity - 0.05);
  return (
    <svg
      viewBox="0 0 260 320"
      fill="none"
      aria-hidden="true"
      style={blurred ? { filter: "blur(0.5px)" } : undefined}
      className={className}
    >
      {/* Stem */}
      <path
        d="M126 306 C126 248, 128 190, 126 112"
        stroke="currentColor"
        strokeWidth="3.5"
        strokeLinecap="round"
        opacity="0.85"
      />

      {/* Pointed apical bud on top */}
      <path
        d="M126 114 C117 86, 118 50, 127 22 C137 50, 137 86, 126 114 Z"
        fill="currentColor"
      />
      <path
        d="M126.5 110 C126.5 82, 127 54, 127 28"
        stroke="var(--bg)"
        strokeOpacity={midribOpacity}
        strokeWidth="1.3"
        strokeLinecap="round"
      />

      {/* Upper-left lanceolate serrated leaf */}
      <path
        d="M125 148
           C104 134, 86 122, 68 106 L62 103 L58 95 L50 92 L46 84 L38 80 L34 72 L24 64
           C36 62, 48 64, 56 68 L62 67 L70 72 L78 72 L86 78 L94 80 L102 88 L112 96
           C120 112, 124 130, 125 148 Z"
        fill="currentColor"
      />
      <path
        d="M123 145 C98 122, 68 96, 30 68"
        stroke="var(--bg)"
        strokeOpacity={midribOpacity}
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M95 120 L80 116 M80 106 L64 102 M66 94 L50 90 M98 122 L101 106 M82 108 L86 92"
        stroke="var(--bg)"
        strokeOpacity={veinOpacity}
        strokeWidth="1.1"
        strokeLinecap="round"
      />

      {/* Lower-right lanceolate serrated leaf */}
      <path
        d="M127 196
           C148 180, 170 166, 192 150 L200 148 L206 140 L216 138 L222 130 L232 128 L242 118
           C232 138, 222 154, 210 166 L204 172 L194 176 L188 184 L176 188 L168 194 L154 198
           C142 200, 134 199, 127 196 Z"
        fill="currentColor"
      />
      <path
        d="M130 194 C162 174, 196 150, 236 123"
        stroke="var(--bg)"
        strokeOpacity={midribOpacity}
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M162 174 L174 182 M180 162 L192 170 M198 150 L210 156 M166 171 L166 156 M186 158 L186 144"
        stroke="var(--bg)"
        strokeOpacity={veinOpacity}
        strokeWidth="1.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

function SingleTeaLeaf({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 160" fill="none" aria-hidden="true" className={className}>
      <path
        d="M58 148
           C40 128, 28 106, 24 84 L20 76 L22 66 L19 56 L24 46 L25 36 L34 26 L44 14
           C56 26, 68 38, 76 52 L82 60 L82 70 L86 80 L82 92 L82 104 L74 116 L68 130
           C64 138, 61 144, 58 148 Z"
        fill="currentColor"
      />
      <path
        d="M58 144 C54 108, 49 68, 44 20"
        stroke="var(--bg)"
        strokeOpacity="0.25"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M53 108 L38 96 M50 84 L34 72 M48 60 L34 48 M54 102 L68 90 M51 78 L68 68"
        stroke="var(--bg)"
        strokeOpacity="0.2"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function TeaBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      {/* Dark theme backdrop: 3 drifting sprigs + 3 single leaves */}
      <TeaSprig
        blurred
        className="tea-dark-only tea-drift fixed -top-10 -right-8 w-[340px] h-[410px] rotate-[-148deg] text-[var(--accent)] opacity-[var(--tea-leaf-opacity)]"
      />
      <TeaSprig
        className="tea-dark-only tea-drift-alt fixed -bottom-10 -left-10 w-[260px] h-[320px] rotate-[24deg] text-[var(--accent)] opacity-[var(--tea-leaf-opacity)]"
      />
      <TeaSprig
        className="tea-dark-only tea-drift fixed -bottom-8 right-6 w-[195px] h-[240px] rotate-[-32deg] text-[var(--accent)] opacity-[var(--tea-leaf-opacity)]"
      />
      <SingleTeaLeaf className="tea-dark-only tea-drift-alt fixed top-28 right-44 w-[76px] h-[102px] rotate-[128deg] text-[var(--accent)] opacity-[var(--tea-leaf-opacity)]" />
      <SingleTeaLeaf className="tea-dark-only tea-drift fixed bottom-36 left-28 w-[64px] h-[86px] rotate-[46deg] text-[var(--accent)] opacity-[var(--tea-leaf-opacity)]" />
      <SingleTeaLeaf className="tea-dark-only tea-drift-alt fixed bottom-24 right-48 w-[58px] h-[78px] rotate-[-64deg] text-[var(--accent)] opacity-[var(--tea-leaf-opacity)]" />

      {/* Light theme backdrop: visible static sprigs at top-right and bottom-left of viewport */}
      <TeaSprig
        midribOpacity={0.35}
        className="tea-light-only fixed -top-6 -right-4 w-[340px] h-[410px] rotate-[-146deg] text-[var(--accent)] opacity-[var(--tea-leaf-opacity)]"
      />
      <TeaSprig
        midribOpacity={0.35}
        className="tea-light-only fixed -bottom-10 left-[210px] w-[300px] h-[365px] rotate-[24deg] text-[var(--accent)] opacity-[var(--tea-leaf-opacity)]"
      />
    </div>
  );
}
