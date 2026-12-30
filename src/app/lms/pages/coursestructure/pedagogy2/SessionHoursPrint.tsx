"use client"

// Preview & Print of the session hours: the Reports page's own Print Preview,
// with the document of sessionPrint.ts, over the modal it is opened from. In the
// page before it opens, so that the institution's print design is there by then.

import React, { useMemo, useRef, useState } from "react"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import { PrintPreviewModal } from "@/app/lms/pages/businessreports/components/PrintPreviewModal"
import { usePrintSetup } from "@/app/lms/pages/courses/courseReport/usePrintSetup"
import { buildSessionPrint } from "./sessionPrint"

type Allocation = Parameters<typeof buildSessionPrint>[0]

export default function SessionHoursPrint({ open, onClose, ...allocation }: Allocation & { open: boolean; onClose: () => void }) {
    const setup = usePrintSetup()
    const opener = useRef<HTMLElement | null>(null)
    return (
        // A dialog of its own: the modal behind it keeps mouse and keyboard to itself.
        <DialogPrimitive.Root open={open} onOpenChange={(next) => { if (!next) onClose() }}>
            <DialogPrimitive.Portal>
                <DialogPrimitive.Overlay className="fixed inset-0 z-[1250]" />
                <DialogPrimitive.Content
                    aria-describedby={undefined}
                    onInteractOutside={(e) => e.preventDefault()}
                    onOpenAutoFocus={() => { opener.current = document.activeElement as HTMLElement | null }}
                    onCloseAutoFocus={(e) => { e.preventDefault(); opener.current?.focus() }}
                    className="fixed inset-0 z-[1250] outline-none"
                >
                    <DialogPrimitive.Title className="sr-only">Print preview of the session hours</DialogPrimitive.Title>
                    <Preview allocation={allocation} setup={setup} onClose={onClose} />
                </DialogPrimitive.Content>
            </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
    )
}

function Preview({ allocation, setup, onClose }: { allocation: Allocation; setup: ReturnType<typeof usePrintSetup>; onClose: () => void }) {
    const [print] = useState(() => ({ ...buildSessionPrint(allocation), generated: new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) }))
    const { letterhead, initialFormat } = setup
    const { title, scope, filters, generated } = print
    const meta = useMemo(() => ({ title, scope, filters, generated, ...letterhead }), [title, scope, filters, generated, letterhead])
    const snapshot = useMemo(() => ({ draft: {}, rows: [], generated }), [generated])
    return (
        <PrintPreviewModal
            open
            onClose={onClose}
            snapshot={snapshot}
            blocks={print.blocks}
            appendix={print.appendix}
            letterhead={letterhead}
            initialFormat={initialFormat}
            meta={meta}
            fields={print.fields}
            defaultEnabled={print.enabled}
            filenameBase={print.filename}
            noFillerRows
        />
    )
}
