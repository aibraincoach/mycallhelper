"use client";

import { useEffect, useState } from "react";
import { PHONE_QUERY } from "./use-live-fit";

/** Phones (under 500px) at 175% or 200% text: the packet's "phones at 175% and above" rules. */
export function usePhoneBigText(): boolean {
  const [value, setValue] = useState(false);
  useEffect(() => {
    const phone = window.matchMedia(PHONE_QUERY);
    const read = () => {
      const step = Number(document.documentElement.getAttribute("data-text-step") ?? "0");
      setValue(phone.matches && step >= 3);
    };
    read();
    phone.addEventListener("change", read);
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-text-step"] });
    return () => {
      phone.removeEventListener("change", read);
      mo.disconnect();
    };
  }, []);
  return value;
}
