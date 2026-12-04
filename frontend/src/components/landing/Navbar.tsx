"use client";

import React from "react";
import Link from "next/link";
import { BrandLeafLogo } from "./BrandLeafLogo";

interface NavbarProps {
  showSharedLogo?: boolean;
}

/**
 * Top navigation bar matching reference image #1:
 * Left = gold two-leaf logo + CHA-BAGAN OPS AI + Kolapata Pay subtitle
 * Right = section anchor links + Documentation + pill-outlined Sign In button
 */
export function Navbar({ showSharedLogo = true }: NavbarProps) {
  return (
    <header className="relative z-30 w-full">
      <div className="max-w-[1260px] mx-auto px-6 sm:px-10 h-20 flex items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-3 group focus:outline-none">
          <BrandLeafLogo
            className="w-8 h-8 transition-transform duration-300 group-hover:scale-105"
            layoutId={showSharedLogo ? "brand-leaf-logo" : undefined}
          />
          <div className="leading-tight">
            <div className="text-[14.5px] sm:text-[15px] font-bold tracking-[0.06em] text-[#f5f2eb]">
              CHA-BAGAN OPS AI
            </div>
            <div className="text-[12px] text-[#8ca398] font-normal tracking-wide">
              Kolapata Pay
            </div>
          </div>
        </Link>

        {/* Subtle anchor navigation for lower sections */}
        <nav
          aria-label="Landing sections"
          className="hidden lg:flex items-center gap-7 text-[13px] font-medium text-[#8ca398]"
        >
          <a href="#architecture" className="hover:text-[#f5f2eb] transition-colors">
            How it works
          </a>
          <a href="#pipeline" className="hover:text-[#f5f2eb] transition-colors">
            Steps
          </a>
          <a href="#capabilities" className="hover:text-[#f5f2eb] transition-colors">
            What it does
          </a>
          <a href="#roles" className="hover:text-[#f5f2eb] transition-colors">
            Who can do what
          </a>
        </nav>

        <div className="flex items-center gap-5 sm:gap-7">
          <a
            href="#architecture"
            className="text-[13.5px] font-medium text-[#b7c4bc] hover:text-[#f5f2eb] transition-colors"
          >
            Documentation
          </a>
          <Link
            href="/login"
            className="inline-flex items-center justify-center rounded-full border border-[#d4a24f]/45 bg-[#12231f]/55 px-5 py-2 text-[13.5px] font-medium text-[#f5f2eb] backdrop-blur-md transition-all duration-200 hover:border-[#d4a24f] hover:bg-[#d4a24f]/15 hover:shadow-[0_0_20px_rgba(212,162,79,0.2)]"
          >
            Sign In
          </Link>
        </div>
      </div>
    </header>
  );
}
