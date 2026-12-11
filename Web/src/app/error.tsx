"use client";
import React, { useEffect } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

export default function RouteError({
    error,
    reset,
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    useEffect(() => {
        console.error("Route error boundary caught:", error);
    }, [error]);

    return (
        <div className="min-h-[60vh] flex flex-col items-center justify-center px-4 text-center">
            <AlertTriangle className="w-10 h-10 text-amber-400 mb-3" />
            <h2 className="text-lg font-semibold text-white">Something went wrong</h2>
            <p className="text-xs text-zinc-400 mt-1 mb-5 max-w-md">
                {error.message || "An unexpected error occurred while rendering this view."}
            </p>
            <button
                onClick={reset}
                className="btn-primary text-xs px-4 py-2 flex items-center gap-1.5"
            >
                <RotateCcw className="w-3.5 h-3.5" /> Try again
            </button>
        </div>
    );
}
