"use client";

import { useLayoutEffect, useState } from "react";
import { PHONE_QUERY } from "../phone-query";

/** Phones (under 500px) at 175% or 200% text: the packet's "phones at 175% and above" rules. */
export function usePhoneBigText(query = PHONE_QUERY): boolean {
  const [value, setValue] = useState(false);
  useLayoutEffect(() => {
    const phone = window.matchMedia(query);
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
  }, [query]);
  return value;
}
