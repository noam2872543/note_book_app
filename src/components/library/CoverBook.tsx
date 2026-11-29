"use client";

import type { CSSProperties } from "react";
import type { CoverConfig } from "@/engine/types";
import { shade } from "@/lib/format";

// ============================================================================
// CoverBook — a true-3D notebook renderer (CSS preserve-3d).
// The spine sits on the notebook's binding side (right for RTL notebooks,
// left for LTR), matching the physical reading direction.
// ============================================================================

interface CoverBookProps {
  cover: CoverConfig;
  title: string;
  dir?: "rtl" | "ltr";
  depth?: number;
  angle?: number;
  className?: string;
  style?: CSSProperties;
  /** Adds the embossed MV mark on the cover. */
  showMark?: boolean;
}

function textureClass(texture: CoverConfig["texture"]): string {
  switch (texture) {
    case "linen":
      return "mv-tex-linen";
    case "leather":
      return "mv-tex-leather";
    case "dots":
      return "mv-tex-dots";
    default:
      return "mv-tex-smooth";
  }
}

function SpineRings({ color }: { color: string }) {
  const rings = Array.from({ length: 9 }, (_, i) => i);
  return (
    <div className="absolute inset-y-0 start-0 flex w-[18%] flex-col items-center justify-between py-[5%]" aria-hidden>
      {rings.map((i) => (
        <span
          key={i}
          className="block rounded-full"
          style={{
            width: "72%",
            height: "2.1%",
            minWidth: 4,
            background: `linear-gradient(90deg, #d8d8d8, #f5f5f5 45%, #9a9a9a)`,
            boxShadow: `0 1px 2px rgba(0,0,0,0.35)`,
            border: `0.5px solid ${shade(color, -30)}`,
          }}
        />
      ))}
    </div>
  );
}

export function CoverBook({
  cover,
  title,
  dir = "rtl",
  depth = 22,
  angle = -8,
  className,
  style,
  showMark = true,
}: CoverBookProps) {
  const base = cover.color;
  const light = shade(base, 14);
  const dark = shade(base, -18);
  const darker = shade(base, -32);
  const isRtl = dir === "rtl";

  return (
    <div
      className={`relative select-none ${className ?? ""}`}
      style={{ aspectRatio: "3/4", perspective: "1100px", ...style }}
      aria-hidden
    >
      {/* Floor shadow */}
      <div
        className="absolute inset-x-[8%] bottom-[-5%] h-[7%] rounded-[50%]"
        style={{ background: "radial-gradient(ellipse at center, rgba(20,25,20,0.28), transparent 68%)" }}
      />
      <div
        className="absolute inset-0"
        style={{
          transformStyle: "preserve-3d",
          transform: `rotateY(${angle}deg)`,
        }}
      >
        {/* Back cover (z=0) */}
        <div
          className="absolute inset-0"
          style={{
            borderRadius: isRtl ? "6px 10px 10px 6px" : "10px 6px 6px 10px",
            background: `linear-gradient(160deg, ${dark}, ${darker})`,
            boxShadow: "0 2px 6px rgba(0,0,0,0.22)",
          }}
        />

        {/* Binding-side face (spine) */}
        <div
          className="absolute top-0 bottom-0"
          style={{
            width: `${depth}px`,
            [isRtl ? "right" : "left"]: 0,
            [isRtl ? "left" : "right"]: "auto",
            transformOrigin: isRtl ? "right center" : "left center",
            transform: isRtl ? "rotateY(90deg)" : "rotateY(-90deg)",
            background: `linear-gradient(180deg, ${shade(base, -8)}, ${darker})`,
            borderRadius: "3px",
          }}
        >
          {cover.coverStyle === "stitched" && (
            <div
              className="absolute inset-y-2 start-[30%] w-0"
              style={{ borderInlineStart: "1.5px dashed rgba(246,243,236,0.5)" }}
            />
          )}
          {cover.coverStyle === "hardcover" && (
            <div
              className="absolute inset-y-0 start-0 w-[22%]"
              style={{ background: "rgba(0,0,0,0.28)" }}
            />
          )}
        </div>

        {/* Opening-side face (page edges) */}
        <div
          className="absolute top-[1.2%] bottom-[1.2%]"
          style={{
            width: `${depth}px`,
            [isRtl ? "left" : "right"]: 0,
            [isRtl ? "right" : "left"]: "auto",
            transformOrigin: isRtl ? "left center" : "right center",
            transform: isRtl ? "rotateY(-90deg)" : "rotateY(90deg)",
            background:
              "repeating-linear-gradient(90deg, #f7f2e6 0px, #f7f2e6 2px, #e5decd 2px, #e5decd 3px)",
            borderRadius: "2px",
            boxShadow: "inset 0 0 6px rgba(0,0,0,0.18)",
          }}
        />

        {/* Front cover (z=depth) */}
        <div
          className="absolute inset-0 overflow-hidden"
          style={{
            transform: `translateZ(${depth}px)`,
            borderRadius: isRtl ? "4px 8px 8px 4px" : "8px 4px 4px 8px",
            background: `linear-gradient(155deg, ${light} 0%, ${base} 42%, ${dark} 100%)`,
            boxShadow:
              "0 10px 26px rgba(15,22,18,0.28), inset 0 1px 0 rgba(255,255,255,0.14), inset 0 0 0 1px rgba(0,0,0,0.08)",
          }}
        >
          {/* Texture overlay */}
          <div className={`absolute inset-0 ${textureClass(cover.texture)}`} />

          {/* Binding edge shading on the front cover */}
          <div
            className="absolute inset-y-0 start-0 w-[9%]"
            style={{
              background: isRtl
                ? "linear-gradient(270deg, transparent, rgba(0,0,0,0.22))"
                : "linear-gradient(90deg, transparent, rgba(0,0,0,0.22))",
            }}
          />
          {/* Spiral binding */}
          {cover.coverStyle === "spiral" && <SpineRings color={base} />}
          {/* Stitched binding */}
          {cover.coverStyle === "stitched" && (
            <div
              className="absolute inset-y-[4%] start-[4.5%] w-0"
              style={{ borderInlineStart: "2px dashed rgba(246,243,236,0.55)" }}
            />
          )}

          {/* Emoji */}
          <div
            className="absolute inset-x-0 top-[16%] flex justify-center"
            style={{ fontSize: "clamp(18px, 24%, 56px)", lineHeight: 1 }}
          >
            <span style={{ filter: "drop-shadow(0 2px 5px rgba(0,0,0,0.35))" }}>{cover.emoji}</span>
          </div>

          {/* Title by label style */}
          {cover.labelStyle === "band" && (
            <div className="absolute inset-x-[-4%] top-[46%] -rotate-[1.6deg] bg-[#F2E9D8] py-[5.5%] text-center shadow-[0_2px_8px_rgba(0,0,0,0.25)]">
              <div
                className="mx-auto max-w-[86%] truncate px-2 text-[#2C2418]"
                style={{ fontSize: "clamp(9px, 13%, 22px)", fontWeight: 600, fontFamily: "var(--font-sans)" }}
                title={title}
              >
                {title || "מחברת חדשה"}
              </div>
            </div>
          )}
          {cover.labelStyle === "sticker" && (
            <div className="absolute inset-x-0 top-[47%] flex justify-center">
              <div
                className="max-w-[78%] rotate-[1.8deg] bg-[#FBF7EC] px-[8%] py-[4.5%] text-center shadow-[0_2px_6px_rgba(0,0,0,0.28)]"
                style={{ borderRadius: "4px" }}
              >
                <div
                  className="truncate text-[#2C2418]"
                  style={{ fontSize: "clamp(9px, 12.5%, 21px)", fontWeight: 600, fontFamily: "var(--font-sans)" }}
                  title={title}
                >
                  {title || "מחברת חדשה"}
                </div>
              </div>
            </div>
          )}
          {cover.labelStyle === "none" && (
            <div className="absolute inset-x-[8%] bottom-[7%] text-center">
              <div
                className="text-[#F6F3EC]"
                style={{
                  fontSize: "clamp(9px, 12%, 20px)",
                  fontWeight: 600,
                  fontFamily: "var(--font-sans)",
                  textShadow: "0 1px 4px rgba(0,0,0,0.45)",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
                title={title}
              >
                {title || "מחברת חדשה"}
              </div>
            </div>
          )}

          {/* Embossed MV mark */}
          {showMark && (
            <div
              className="absolute bottom-[3.5%] end-[6%] font-bold tracking-tight"
              style={{ fontSize: "clamp(7px, 7%, 13px)", color: "rgba(246,243,236,0.4)" }}
            >
              MV
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
