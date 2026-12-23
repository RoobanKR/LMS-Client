"use client"

import * as React from "react"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import { XIcon } from "lucide-react"

import { blinkBox } from "@/app/lms/shared/ui/useModalBlink"
import { cn } from "@/lib/utils"

function Dialog({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 fixed inset-0 z-overlay bg-ink-900/40",
        className
      )}
      {...props}
    />
  )
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  dismissOnOutsideClick = false,
  confirmClose = true,
  onPointerDownOutside,
  onInteractOutside,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean
  /** By default a click outside blinks the dialog instead of closing it, so a
   *  stray click never throws away typing. Pass true for a search palette. */
  dismissOnOutsideClick?: boolean
  /** Ask before the X closes a dialog the user has worked in. Pass false when
   *  the caller already asks about its own unsaved changes. */
  confirmClose?: boolean
}) {
  return (
    <DialogPortal data-slot="dialog-portal">
      <DialogOverlay />
      {/* grid-cols-[minmax(0,1fr)]: a grid item defaults to min-width:auto, so
          its min-content size becomes the column's floor. One nowrap child (a
          .truncate hint, a long button row) then widens the track past the
          dialog's own max-w and everything spills out the right edge — clipped
          away entirely when the dialog sets overflow-hidden. Pinning the single
          column to a 0 minimum keeps the track at the dialog's width and lets
          truncation do its job.
          Below lg (phones/tablets only — desktop is untouched): the width
          keeps a 1rem gutter each side even when a caller's own max-w-* has
          replaced the base cap, and the dialog is capped to the visible
          (dynamic) viewport height with its own scroll, so a tall form never
          runs under the browser chrome with no way to reach its buttons. */}
      <DialogPrimitive.Content
        data-slot="dialog-content"
        onPointerDownOutside={(event) => {
          onPointerDownOutside?.(event)
          if (dismissOnOutsideClick) return
          event.preventDefault()
          const outside = event.target as HTMLElement | null
          if (outside?.dataset?.slot === "dialog-overlay") blinkBox(outside.nextElementSibling)
        }}
        onInteractOutside={(event) => {
          onInteractOutside?.(event)
          if (!dismissOnOutsideClick) event.preventDefault()
        }}
        className={cn(
          "bg-surface data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 fixed top-[50%] left-[50%] z-modal grid grid-cols-[minmax(0,1fr)] w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] gap-4 rounded-xl border border-hairline p-6 shadow-xl duration-200 max-lg:w-[calc(100%-2rem)] max-lg:max-h-[calc(100dvh-2rem)] max-lg:overflow-y-auto",
          className
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            data-modal-close={confirmClose ? "" : "own"}
            className="absolute top-4 right-4 cursor-pointer rounded-chip p-1 text-subtle transition-colors duration-150 hover:bg-row-hover hover:text-heading focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"
          >
            <XIcon />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2 text-center sm:text-left", className)}
      {...props}
    />
  )
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    />
  )
}

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("text-lg leading-none font-semibold text-heading", className)}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("text-subtle text-sm", className)}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
