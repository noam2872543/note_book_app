"use client";

import { useEffect, useState } from "react";
import { Toaster as Sonner } from "sonner";

/** App-wide toaster — RTL, bottom placement, follows the active theme. */
export function MVToaster() {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const el = document.documentElement;
    const update = () => setDark(el.getAttribute("data-theme") === "dark");
    update();
    const observer = new MutationObserver(update);
    observer.observe(el, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);

  return (
    <Sonner
      dir="rtl"
      position="bottom-center"
      theme={dark ? "dark" : "light"}
      closeButton
      toastOptions={{
        style: {
          fontFamily: "var(--font-sans)",
          borderRadius: "12px",
          border: "1px solid var(--border)",
          background: "var(--card)",
          color: "var(--card-foreground)",
        },
      }}
    />
  );
}
