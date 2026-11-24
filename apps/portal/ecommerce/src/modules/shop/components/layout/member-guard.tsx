"use client";

/**
 * Guard area member (client) — hydrate auth; belum login → redirect /masuk
 * dengan `lanjut` path asal (kembali setelah login). TANPA UI.
 */

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

import { useMember } from "@/modules/shop/hooks/member-hooks";

export function MemberGuard() {
  const router = useRouter();
  const pathname = usePathname();
  const { member, status } = useMember();

  useEffect(() => {
    if (status === "siap" && !member) {
      router.replace(`/masuk?lanjut=${encodeURIComponent(pathname)}`);
    }
  }, [status, member, router, pathname]);

  return null;
}
