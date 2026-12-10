"use client";

import { useEffect, useState } from "react";
import { hasRealPhoto } from "@/app/lms/pages/profile/features/profileUi";

// People-cell avatar. Shows the person's own profile photo when they have
// uploaded one; everyone else (and any photo that fails to load) gets the
// initials tile — brand-wash tile, brand-strong letter, per the table anatomy
// in the design brief. The shared default avatar is deliberately NOT shown:
// it would make every row look the same and hide who has a real photo.
export function UserAvatar({
  name,
  src,
  size = "sm",
}: {
  name?: string;
  src?: string | null;
  size?: "xs" | "sm" | "md" | "lg";
}) {
  const [failed, setFailed] = useState(false);
  // A new URL (another row reusing this cell, or a fresh upload) gets a new try.
  useEffect(() => setFailed(false), [src]);

  const sizeCls = {
    // xs is the table-row size — 24px, sized against the grid's 44px row.
    xs: "w-6 h-6 text-2xs",
    sm: "w-8 h-8 text-xs",
    md: "w-9 h-9 text-sm",
    lg: "w-11 h-11 text-md",
  }[size];

  if (src && hasRealPhoto(src) && !failed) {
    // User uploads live on the storage host; a plain <img> avoids next/image's
    // remote-domain config.
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=""
        aria-hidden="true"
        loading="lazy"
        onError={() => setFailed(true)}
        className={`${sizeCls} rounded-full object-cover flex-shrink-0 bg-brand-wash`}
      />
    );
  }

  return (
    <div
      className={`${sizeCls} rounded-full bg-brand-wash flex items-center justify-center flex-shrink-0`}
      aria-hidden="true"
    >
      <span className="font-semibold text-brand-strong leading-none">
        {name?.charAt(0)?.toUpperCase() || "?"}
      </span>
    </div>
  );
}
