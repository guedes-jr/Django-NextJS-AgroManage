"use client";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";

/** Short address printed in the QR: the authenticated workspace resolves it (login first when needed). */
export default function Page() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  useEffect(() => { router.replace(`/home/qr/${encodeURIComponent(token)}`); }, [router, token]);
  return null;
}
