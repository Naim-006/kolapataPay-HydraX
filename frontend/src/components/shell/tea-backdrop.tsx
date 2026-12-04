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

function SoftLeafCluster({
  className,
  blurred = false,
}: {
  className?: string;
  blurred?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 280 260"
      fill="none"
      aria-hidden="true"
      style={blurred ? { filter: "blur(0.4px)" } : undefined}
      className={className}
    >
      {/* Overlapping soft botanical tea leaves (flat fill, curved short stems) */}
      <path
        d="M150 230 C142 184, 152 134, 182 88 C196 122, 198 168, 174 214 C166 226, 158 232, 150 230 Z"
        fill="currentColor"
      />
      <path
        d="M156 224 C156 178, 165 138, 181 98"
        stroke="var(--bg)"
        strokeOpacity="0.28"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path
        d="M148 228 C110 206, 78 170, 56 126 C98 130, 134 154, 156 198 C160 210, 156 222, 148 228 Z"
        fill="currentColor"
        opacity="0.88"
      />
      <path
        d="M146 222 C118 192, 90 162, 66 134"
        stroke="var(--bg)"
        strokeOpacity="0.28"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path
        d="M168 232 C196 206, 228 182, 260 172 C242 204, 214 226, 178 234 Z"
        fill="currentColor"
        opacity="0.82"
      />
      <path
        d="M174 230 C202 212, 228 194, 250 178"
        stroke="var(--bg)"
        strokeOpacity="0.25"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
      <path
        d="M132 182 C112 138, 108 94, 122 52 C142 86, 150 128, 142 174 Z"
        fill="currentColor"
        opacity="0.72"
      />
    </svg>
  );
}

export function SoftSidebarSprig({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 180 180"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* Curved delicate stem */}
      <path
        d="M66 168 C70 132, 82 98, 100 66"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        opacity="0.75"
      />
      {/* Apical bud */}
      <path
        d="M99 68 C94 48, 99 28, 110 14 C116 32, 114 52, 99 68 Z"
        fill="currentColor"
      />
      {/* Left leaf */}
      <path
        d="M84 106 C58 92, 36 70, 22 46 C48 48, 72 64, 88 92 Z"
        fill="currentColor"
      />
      <path
        d="M82 102 C62 84, 44 66, 28 50"
        stroke="var(--bg)"
        strokeOpacity="0.3"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      {/* Right leaf */}
      <path
        d="M78 124 C104 114, 134 98, 158 76 C144 104, 118 124, 82 128 Z"
        fill="currentColor"
      />
      <path
        d="M82 124 C108 112, 130 98, 150 82"
        stroke="var(--bg)"
        strokeOpacity="0.3"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function TinyTeaSprig({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M11 24 C12 18, 14 12, 17 6"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M12 16 C7 14, 4 10, 3 6 C7 6, 11 9, 13 14 Z"
        fill="currentColor"
      />
      <path
        d="M14 14 C18 11, 22 9, 25 8 C23 12, 19 15, 14 16 Z"
        fill="currentColor"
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

      {/* Light theme backdrop: watercolor-soft corner leaf clusters only (no long stems across tables) */}
      <SoftLeafCluster
        blurred
        className="tea-light-only fixed -bottom-10 -right-8 w-[300px] h-[280px] text-[#5F8F58] opacity-[0.14]"
      />
      <SoftLeafCluster
        blurred
        className="tea-light-only fixed -top-8 -right-8 w-[190px] h-[176px] rotate-[165deg] text-[#5F8F58] opacity-[0.10]"
      />
    </div>
  );
}
