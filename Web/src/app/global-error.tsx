"use client";
import React from "react";

export default function GlobalError({
    error,
    reset,
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    return (
        <html lang="en" className="dark">
            <body className="bg-[#09090b] text-white min-h-screen flex flex-col items-center justify-center p-6 text-center">
                <h1 className="text-xl font-bold mb-2">Application Error</h1>
                <p className="text-sm text-zinc-400 mb-5 max-w-md">
                    {error.message || "A critical error occurred. Please reload."}
                </p>
                <button
                    onClick={reset}
                    className="px-4 py-2 rounded-lg bg-white text-zinc-950 text-xs font-semibold"
                >
                    Reload Application
                </button>
            </body>
        </html>
    );
}
